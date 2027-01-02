# SuperAgent-DSH

**A 2027 gift to humanity by Gökhan Çava.**

[![npm](https://img.shields.io/npm/v/superagent-dsh.svg)](https://www.npmjs.com/package/superagent-dsh)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg)](package.json)

![SuperAgent 10-second rejected-request recovery demo](https://raw.githubusercontent.com/byjameson/SuperAgent-OpenCode/main/docs/demo-rejection-recovery.svg)

**Primary SuperAgent plugin for DeepSeek Harness** — one of the two first-class primary platforms (alongside OpenCode). Same local-first engine, same lossless archive, same 0-rejection tests.

**Listed in the [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) catalog (category: memory)** — the DSH plugin market index. Entry: [`byjameson__SuperAgent-DSH.yml`](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/data/plugins/byjameson__SuperAgent-DSH.yml).

SuperAgent for **DeepSeek Harness** (`@deepseek-ai/dsh`) as a Cordis plugin. It gives DSH agents local-first structured memory, a lossless message/tool-output archive, and deterministic keyword/file recall through three tools:

- `memory` — store and curate facts, decisions, constraints, tasks, and failed attempts with scope, trust/provenance, versions, pinning, dedupe, supersede/invalidate/archive.
- `memory_search` — full-text search (SQLite FTS5) over stored memory records.
- `history` — search and retrieve original archived messages and tool outputs losslessly.
- **Unlock your models with SuperAgent.** Keep long sessions inside your model's context window with local-first memory and a lossless archive. On OpenCode, a real-provider run recovered requests rejected as too large: baseline 1/4 aborted with `400 context_length_exceeded`; plugin 4/4 with 0 rejections ([measurement](https://github.com/byjameson/SuperAgent-OpenCode/blob/main/docs/BENCHMARK_REJECTION_RECOVERY.md)). On DSH 0.4 headless, baseline stock DSH had 2 provider rejections (3/4 checks, peak 62,269 chars); SuperAgent-DSH had 0 rejections (4/4 checks, peak 32,948 chars) and recovered `RED-9042` via `history` ([measurement](https://github.com/byjameson/SuperAgent-OpenCode/blob/main/docs/BENCHMARK_DSH_REJECTION_RECOVERY.md)).

It also injects a project-scoped memory block through `systemPrompt.context` and journals user prompts/tool results from `session/event`.

**No second LLM. No embeddings. No network calls. No telemetry. Zero runtime dependencies.** Semantic judgement stays with the main agent; retrieval is deterministic.

**Why SuperAgent?** No second LLM, deterministic compaction, and lossless recall — [read the differentiator](https://github.com/byjameson/SuperAgent-OpenCode/blob/main/docs/WHY_SUPERAGENT.md).

The full source, benchmarks, and the OpenCode plugin live in the main repository: [byjameson/SuperAgent-OpenCode](https://github.com/byjameson/SuperAgent-OpenCode). This repository is the self-contained DSH plugin package (compiled `dist/` included, no build step needed).

**Early user?** Please share a real DSH session or bug report via the [usage report template](https://github.com/byjameson/SuperAgent-OpenCode/issues/new?template=usage_report.yml) — it directly shapes the roadmap and becomes public evidence for the project.

## Requirements

- Node.js >= 24 for the compiled adapter.
- DeepSeek Harness (`@deepseek-ai/dsh`). Tested with DSH `0.4.0-rc.2` (current latest) and `0.1.1-rc.2`. Latest DSH `0.4.0-rc.2` requires Node `^24.22.3 || >=26.13.1`; earlier DSH releases work on Node >= 24.9.
- The installed DSH profile lives under `$DSH_HOME` (default `~/.dsh`).

## Install

Published on npm as [`superagent-dsh`](https://www.npmjs.com/package/superagent-dsh) and declares a `dsh.bundle` manifest (`cordis.patch.yml`), so it is installable with DSH's package manager:

```sh
npx superagent-dsh                     # one-command installer
# or:
dsh plugin --profile web add superagent-dsh@0.1.20
```

(pnpm may resolve `superagent-dsh` without an explicit version to the newest release that is at least 24 hours old; pin `@0.1.20` to install immediately.)

Validated live on DeepSeek Harness `0.4.0-rc.2` headless with a real model (`deepseek-v4.1-flash-1214` via OpenDesign Go): `memory` stored a project fact, a fresh session recalled it without tools via `systemPrompt.context`, and a 22k-char tool output was compressed to an archive note by `tools/post-execute` with the full original archived (`0` adapter errors). See [`docs/DSH_LIVE_E2E.md`](https://github.com/byjameson/SuperAgent-OpenCode/blob/main/docs/DSH_LIVE_E2E.md). Also verified `dsh plugin --profile web add superagent-dsh@0.1.11` in an isolated profile after installing `pnpm`. `0.1.12` fixed metadata/README UTF-8; `0.1.13` adds the shared loop guard and protects `history` outputs from re-compression; `0.1.14` syncs the shared core queue/pending-injection fix; `0.1.15` fixes the built plugin generator entry, projectId/session-cwd consistency and history/loop-guard event handling; `0.1.16` ships the second deep-audit fixes (history retrieval caps, redaction, loop guard, config/CLI hardening, installer argv safety); `0.1.17` honors `enabled:false`, `archiveMessages:false`, DSH 0.1.1 context sessions and turn-end failure reasons; `0.1.18` ships round-4 core/adapter fixes; `0.1.19` ships round-5 fixes (legacy project migration, 500-row snapshot limit, line_end:null, supersede visibility, OpenCode protected/fork fixes); `0.1.20` ships round-6 fixes.

**Rejected-request recovery A/B (2027-01-01):** with a simulated 42,000-char provider cap, three ~26 KB reads, then file deletion and a recovery turn — stock DSH (native overflow recovery) hit **2 provider rejections** (peak 62,269 chars), passed **3/4** checks and could not recover the deleted detail; SuperAgent-DSH had **0 rejections** (peak 32,948 chars), passed **4/4**, and recovered `RED-9042` through `history`. Details: [`BENCHMARK_DSH_REJECTION_RECOVERY.md`](https://github.com/byjameson/SuperAgent-OpenCode/blob/main/docs/BENCHMARK_DSH_REJECTION_RECOVERY.md).

The compiled core is synced with SuperAgent v0.2.20. OpenCode-specific features (proactive host compaction, the `/memory` TUI part, context compiler and deterministic compaction replacement) remain in the OpenCode plugin; the DSH adapter provides the same local-first structured memory, lossless SQLite/FTS5 archive, and `memory` / `memory_search` / `history` tools.

Or install manually from source:

1. Copy/clone this repository into the shared profile `node_modules` directory:

```powershell
# Windows (PowerShell)
git clone https://github.com/byjameson/SuperAgent-DSH "$env:USERPROFILE\.dsh\profiles\node_modules\superagent-dsh"
```

```sh
# macOS / Linux
git clone https://github.com/byjameson/SuperAgent-DSH "$HOME/.dsh/profiles/node_modules/superagent-dsh"
```

2. Add the Cordis patch row to `$DSH_HOME/profiles/<profile>/cordis.patch.yml`:

```yaml
- insert:
    - id: superagent
      name: superagent-dsh
      config:
        # Optional; default is $DSH_HOME/superagent (legacy $DSH_HOME/adaptive-memory is reused if present)
        # dataDir: "C:\\dsh-memory"
        # Optional; default is the current working directory
        # projectDir: "C:\\your\\project"
```

3. Restart DSH / reload the profile. The `memory`, `memory_search`, and `history` tools should appear in the session.

If your DSH version supports installing local plugin directories (`dsh plugin --profile <profile> add <dir>`), you can point it at the cloned folder instead of copying manually.

## Configuration

The plugin reads the same `config.json` as the OpenCode adapter from `<dataDir>/config.json` (or `ADAPTIVE_MEMORY_CONFIG`). Start from the examples in the main repository: [`examples/config.json`](https://github.com/byjameson/SuperAgent-OpenCode/blob/main/examples/config.json).

Default data directory: `$DSH_HOME/superagent` (an existing legacy `$DSH_HOME/adaptive-memory` directory is reused automatically). Set `dataDir` in the Cordis patch row or `ADAPTIVE_MEMORY_DIR` to override it.

Key options:

| Setting | Default | What it does |
|---|---|---|
| `retention.redactSecrets` | `false` (core) | Pattern-based redaction of common API keys/tokens/Bearer headers/private keys/password assignments at archive/memory ingest. |
| `memoryInjection.taskSelection` | `"focused"` | Injects the current task chain, linked records, goals, guardrails, and keyword/file hits instead of every open task. `"all"` restores the full list. |
| `memoryInjection.maxTokens` / `maxRecords` | `1500` / `40` | Size cap for the injected project memory block. |
| `retention.maxToolOutputBytes` | `2000000` | Per-tool-output archive limit (larger outputs are truncated with an explicit note). |
| `tools.maxResponseChars` / `historyRetrieveMaxChars` | `8000` / `6000` | Caps memory/history tool responses. |

## Compaction and system prompt behavior

- Native DSH compaction is unchanged; this adapter does not hook, replace, or disable it.
- `tools/post-execute` compresses very large tool outputs into a lossless archive note (`dsh.compressToolOutputs`, default `true`; threshold `dsh.compressToolOutputChars`, default `20000`); the original stays in the archive and is retrievable with the `history` tool. This reduces in-flight context growth but does not rewrite older history or replace compaction.
- The host system prompt is not replaced. The project-scoped memory block is added as an extra `systemPrompt.context` section (`<adaptive-memory>`).

## How it works

```text
DSH session
   â”‚  session/event: user/message, tool/result, turn/end
   â–¼
journal + lossless archive (SQLite/FTS5)
   â”‚
   â”œâ”€ systemPrompt.context: project-scoped memory block
   â””â”€ ctx.tools: memory / memory_search / history
```

- The injected memory block is **project-scoped**; session-scoped records remain accessible through the tools.
- Only real user prompts are journaled. DSH `0.4+` injects plugin-owned context (workspace instructions, runtime snapshots, catalogs, skills) as user-role messages whose `source.kind` is not `"user"`; those synthetic `<system-reminder>` messages are skipped (legacy events without `source` are filtered by their frame).
- Tool calls derive project/session from the calling agent/session context.
- DSH compaction stays native and is not replaced by this adapter yet (unlike the OpenCode plugin's deterministic compaction replacement).
- Usage accounting and context rewriting are OpenCode-only features; the DSH adapter focuses on durable memory, archive, and recall.

## Privacy and safety

- All data is local: SQLite (`memory.db`) under the data directory; no network calls, no telemetry.
- The archive is lossless by default; set `retention.redactSecrets: true` to redact common secret patterns at ingest.
- The live database and plain backups are not encrypted; use OS disk encryption for at-rest protection. Encrypted backups are available through the main repository's CLI (`backup --encrypt`). See the [security audit and encryption options](https://github.com/byjameson/SuperAgent-OpenCode/blob/main/docs/SECURITY_AUDIT.md).
- Memory/tool writes cannot self-assign user/project trust or pin records without grounding in an original user message or archived output.

## Development / source

The plugin source is [`src/adapters/deepseek-harness/`](https://github.com/byjameson/SuperAgent-OpenCode/tree/main/src/adapters/deepseek-harness) in the main repository. This repo contains the compiled `dist/` output so DSH users do not need a build step. To rebuild after changing the adapter, run `npm run build` in the main repo and copy `dist/core/` + `dist/adapters/deepseek-harness/index.js` here.

## Connect & support

If SuperAgent helps you, you can support its development:

- **GitHub Sponsors (preferred):** https://github.com/sponsors/byjameson
- **Crypto donations** — double-check the network and full address before sending; crypto transfers are irreversible:
  - **EVM-compatible networks** (Ethereum, BNB Smart Chain, Polygon, Optimism, Arbitrum One, Base, Avalanche C-Chain): `0xa4dEc84Fe6F13c8A3b8707446D6892a6E272285c`
  - **Solana:** `EDqs8w4JkS5vAAfxmsB7fAQwoauEYufYXvMWFW9aYPdc`
  - **Bitcoin:** `bc1qsq4mdtf0dlfvppllqwdaknxrq6xkjgsrx6ctgm`

Donations fund development time, compute, and maintenance. They do not buy influence over results, reviews, or roadmap decisions.

**Connect:** [GitHub](https://github.com/byjameson) · [X](https://x.com/aigokhan) · [LinkedIn](https://www.linkedin.com/in/g%C3%B6khan-cava-874a32157/) · [dev.to](https://dev.to/mycute_97b39c4e34027570f9) · [Instagram](https://instagram.com/quantsinner) · [Medium](https://medium.com/@myredditacc9393) · gokhancava@gmail.com

## License

MIT - see [`LICENSE`](LICENSE).

**SuperAgent-DSH** — a 2027 gift to humanity by [Gökhan Çava](https://github.com/byjameson).
