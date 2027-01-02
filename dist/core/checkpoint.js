import { newId } from "./ids.js";
function rowToCheckpoint(row) {
    let snap = [];
    try {
        snap = JSON.parse(row.memory_snapshot_json);
    }
    catch {
        snap = [];
    }
    return {
        id: row.id,
        sessionId: row.session_id,
        projectId: row.project_id,
        branchId: row.branch_id,
        messageId: row.message_id,
        seq: row.seq,
        label: row.label,
        createdAt: row.created_at,
        memorySnapshot: snap,
    };
}
/**
 * Versioned memory checkpoints for session undo/revert/fork. Rollback restores
 * memory state to the checkpoint without deleting version history, and archives
 * branch-local records created after the checkpoint. It never touches files.
 */
export class CheckpointManager {
    db;
    store;
    now;
    constructor(db, store, options) {
        this.db = db;
        this.store = store;
        this.now = options?.now ?? (() => Date.now());
    }
    scopeRecords(projectId, sessionId, branchId, allStatuses = false) {
        const statuses = allStatuses
            ? ["active", "unresolved", "archived", "superseded", "invalidated"]
            : ["active", "unresolved"];
        const projectAndGlobal = this.store.listAll({ projectId, sessionId: null, statuses }, { limit: 5000 });
        const branchLocal = this.store.listAll({ projectId, sessionId, branchId, scope: "session", statuses }, { limit: 5000 });
        const map = new Map();
        for (const r of [...projectAndGlobal, ...branchLocal]) {
            if (r.scope === "project" || r.scope === "global" || (r.scope === "session" && r.branchId === branchId))
                map.set(r.id, r);
        }
        return [...map.values()];
    }
    create(input) {
        const branchId = input.branchId ?? input.sessionId;
        // Snapshot terminal records too: a record archived before the checkpoint could otherwise be
        // reactivated afterwards and survive rollback incorrectly.
        const records = this.scopeRecords(input.projectId, input.sessionId, branchId, true);
        const snapshot = { records };
        const id = newId("cp");
        const createdAt = this.now();
        const label = input.label ?? "";
        this.db.run("INSERT INTO checkpoints(id, session_id, project_id, branch_id, message_id, seq, label, created_at, memory_snapshot_json) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)", id, input.sessionId, input.projectId, branchId, input.messageId ?? null, input.seq ?? null, label, createdAt, JSON.stringify(snapshot));
        return this.get(id);
    }
    get(id) {
        const row = this.db.get("SELECT * FROM checkpoints WHERE id = ?", id);
        return row ? rowToCheckpoint(row) : undefined;
    }
    list(sessionId) {
        return this.db
            .all("SELECT * FROM checkpoints WHERE session_id = ? ORDER BY created_at ASC", sessionId)
            .map(rowToCheckpoint);
    }
    rollback(checkpointId) {
        return this.db.tx(() => {
            const cp = this.get(checkpointId);
            if (!cp)
                throw new Error(`checkpoint not found: ${checkpointId}`);
            const snapshot = cp.memorySnapshot;
            const snapRecords = Array.isArray(snapshot?.records) ? snapshot.records : [];
            const snapById = new Map(snapRecords.map((r) => [r.id, r]));
            let restored = 0;
            let archived = 0;
            // 1) Restore snapshot records that were changed after the checkpoint.
            for (const snap of snapRecords) {
                const cur = this.store.get(snap.id);
                if (!cur)
                    continue;
                const needsRestore = cur.status !== snap.status ||
                    cur.content !== snap.content ||
                    cur.contentHash !== snap.contentHash ||
                    cur.category !== snap.category ||
                    cur.importance !== snap.importance ||
                    cur.confidence !== snap.confidence ||
                    cur.trust !== snap.trust ||
                    cur.taskId !== snap.taskId ||
                    cur.pinned !== snap.pinned ||
                    cur.supersededBy !== snap.supersededBy ||
                    cur.invalidatedReason !== snap.invalidatedReason ||
                    cur.verification !== snap.verification ||
                    cur.sourceMessageId !== snap.sourceMessageId ||
                    cur.sourceRef !== snap.sourceRef ||
                    cur.relatedIds.join(",") !== snap.relatedIds.join(",") ||
                    cur.fileRefs.join(",") !== snap.fileRefs.join(",");
                if (needsRestore) {
                    this.store.update(snap.id, {
                        category: snap.category,
                        content: snap.content,
                        importance: snap.importance,
                        confidence: snap.confidence,
                        trust: snap.trust,
                        taskId: snap.taskId,
                        pinned: snap.pinned,
                        status: snap.status,
                        verification: snap.verification,
                        supersededBy: snap.supersededBy,
                        invalidatedReason: snap.invalidatedReason,
                        relatedIds: snap.relatedIds,
                        fileRefs: snap.fileRefs,
                        sourceMessageId: snap.sourceMessageId,
                        sourceRef: snap.sourceRef,
                    }, { changedBy: "system", reason: `rollback: restored checkpoint ${cp.id}` });
                    restored++;
                }
            }
            // 2) Archive branch-local records created after the checkpoint by this session.
            const current = this.scopeRecords(cp.projectId, cp.sessionId, cp.branchId);
            for (const rec of current) {
                if (snapById.has(rec.id))
                    continue;
                if (rec.originSessionId !== cp.sessionId)
                    continue;
                // Records that existed at checkpoint time are in the snapshot and were skipped above, so
                // same-millisecond creations are safe to treat as "after" when no origin sequence is stored.
                // originSeq equal to cp.seq means the record was written while serving that prompt, i.e. after
                // its checkpoint was taken (the checkpoint captures the state before the prompt is processed).
                const createdAfter = cp.seq !== null && rec.originSeq !== null
                    ? rec.originSeq >= cp.seq
                    : rec.createdAt >= cp.createdAt;
                if (!createdAfter)
                    continue;
                this.store.archive(rec.id, `rollback: created after checkpoint ${cp.id}`, { changedBy: "system" });
                archived++;
            }
            this.db.run("INSERT INTO metric_events(ts, kind, session_id, project_id, data_json) VALUES(?, 'checkpoint_rollback', ?, ?, ?)", this.now(), cp.sessionId, cp.projectId, JSON.stringify({ checkpointId: cp.id, restored, archived }));
            return { restored, archived, checkpoint: cp };
        });
    }
    /**
     * Creates the memory branch for a forked session and copies the old session's
     * branch-local memories into it. Project/global memory stays shared; the new
     * branch never writes back into the old branch's session-scoped records.
     */
    forkSession(input) {
        const now = input.now ?? this.now();
        return this.db.tx(() => {
            const oldBranch = this.db.get("SELECT branch_id FROM sessions WHERE session_id = ?", input.fromSessionId)?.branch_id ?? input.fromSessionId;
            this.db.run(`INSERT INTO sessions(session_id, project_id, branch_id, parent_session_id, next_seq, created_at, updated_at)
         SELECT ?, project_id, ?, ?, next_seq, ?, ? FROM sessions WHERE session_id = ? ON CONFLICT(session_id) DO NOTHING`, input.toSessionId, input.toSessionId, input.fromSessionId, now, now, input.fromSessionId);
            // If the parent session was never journaled, create the child row anyway.
            this.db.run("INSERT OR IGNORE INTO sessions(session_id, project_id, branch_id, parent_session_id, next_seq, created_at, updated_at) VALUES(?, ?, ?, ?, 0, ?, ?)", input.toSessionId, input.projectId, input.toSessionId, input.fromSessionId, now, now);
            const boundaryMessageId = typeof input.boundary?.messageID === "string" ? input.boundary.messageID : "";
            const boundaryType = String(input.boundary?.type ?? "").toLowerCase();
            let boundarySeq = null;
            let boundaryReceivedAt = null;
            let nextMessageReceivedAt = null;
            if (boundaryMessageId) {
                const jm = this.db.get("SELECT seq, session_id, received_at FROM messages WHERE message_id = ?", boundaryMessageId);
                if (jm && jm.session_id === input.fromSessionId) {
                    boundarySeq = jm.seq;
                    boundaryReceivedAt = jm.received_at;
                    const next = this.db.get("SELECT received_at FROM messages WHERE session_id = ? AND seq > ? ORDER BY seq ASC LIMIT 1", input.fromSessionId, boundarySeq);
                    if (next)
                        nextMessageReceivedAt = next.received_at;
                }
            }
            let oldRecords = null;
            let boundaryApplied = "";
            if (boundaryMessageId) {
                const checkpoints = this.list(input.fromSessionId);
                let chosen;
                if (boundaryType === "through" || boundaryType === "after") {
                    // State after the boundary prompt == snapshot taken before its immediate next prompt.
                    if (boundarySeq !== null)
                        chosen = checkpoints.find((c) => c.seq === boundarySeq + 1);
                }
                else {
                    // State before the boundary prompt == snapshot taken at that exact prompt.
                    chosen = [...checkpoints].reverse().find((c) => c.messageId === boundaryMessageId);
                    if (!chosen && boundarySeq !== null)
                        chosen = [...checkpoints].reverse().find((c) => c.seq === boundarySeq);
                }
                if (chosen) {
                    const snapshot = chosen.memorySnapshot;
                    const snapRecords = Array.isArray(snapshot?.records) ? snapshot.records : [];
                    oldRecords = snapRecords.filter((r) => r.scope === "session" && r.branchId === oldBranch && (r.status === "active" || r.status === "unresolved"));
                    boundaryApplied = `checkpoint:${chosen.id}`;
                }
            }
            if (!oldRecords) {
                oldRecords = this.store.listAll({ projectId: input.projectId, sessionId: input.fromSessionId, branchId: oldBranch, scope: "session", statuses: ["active", "unresolved"] }, { limit: 5000 });
                if (boundaryMessageId && boundarySeq !== null) {
                    const before = boundaryType !== "through" && boundaryType !== "after";
                    oldRecords = oldRecords.filter((r) => {
                        if (r.originSeq !== null)
                            return before ? r.originSeq < boundarySeq : r.originSeq <= boundarySeq;
                        // originSeq-less records (direct API/import) use message timestamps as the boundary.
                        if (before)
                            return boundaryReceivedAt !== null && r.createdAt < boundaryReceivedAt;
                        const upper = nextMessageReceivedAt ?? boundaryReceivedAt;
                        return upper === null || r.createdAt < upper;
                    });
                }
            }
            let copied = 0;
            for (const r of oldRecords) {
                this.store.insert({
                    projectId: input.projectId,
                    sessionId: input.toSessionId,
                    branchId: input.toSessionId,
                    scope: "session",
                    category: r.category,
                    content: r.content,
                    sourceMessageId: r.sourceMessageId,
                    sourceRef: r.sourceRef,
                    importance: r.importance,
                    confidence: r.confidence,
                    trust: r.trust,
                    status: r.status,
                    taskId: r.taskId,
                    relatedIds: [],
                    pinned: r.pinned,
                    verification: r.verification,
                    fileRefs: r.fileRefs,
                    dedupe: false,
                    originSeq: null,
                }, { changedBy: "system", reason: `fork: copied from session ${input.fromSessionId} (${r.id})` });
                copied++;
            }
            this.db.run("INSERT INTO metric_events(ts, kind, session_id, project_id, data_json) VALUES(?, 'session_fork', ?, ?, ?)", now, input.toSessionId, input.projectId, JSON.stringify({ from: input.fromSessionId, copied, boundary: input.boundary ?? null, boundaryApplied: boundaryApplied || null }));
            return { copied };
        });
    }
}
