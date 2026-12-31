#!/usr/bin/env node
/**
 * One-command installer for SuperAgent-DSH.
 * Usage: npx superagent-dsh [--profile web] [--dsh <path>]
 */
import { spawnSync } from "node:child_process";

const quoteArg = (value) => (/[\s"]/u.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value);
const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log("Usage: npx superagent-dsh [--profile web] [--dsh <path>]");
  console.log("Runs: dsh plugin --profile <profile> add superagent-dsh");
  process.exit(0);
}
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};
const profile = arg("profile", "web");
const dshBin = arg("dsh", process.env.DSH_BIN || "dsh");
const r = spawnSync(
  [quoteArg(dshBin), "plugin", "--profile", quoteArg(profile), "add", "superagent-dsh"].join(" "),
  { stdio: "inherit", shell: true },
);
if ((r.status ?? 1) !== 0) {
  console.error("SuperAgent-DSH install failed. Ensure the real DeepSeek Harness CLI is on PATH (or pass --dsh <path>) and pnpm is installed.");
  process.exit(r.status ?? 1);
}
console.log(`SuperAgent-DSH installed into profile "${profile}". Restart DSH / reload the profile.`);
