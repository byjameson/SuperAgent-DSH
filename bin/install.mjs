#!/usr/bin/env node
/**
 * One-command installer for SuperAgent-DSH.
 * Usage: npx superagent-dsh [--profile web] [--dsh <path>]
 */
import { spawnSync } from "node:child_process";

function runCommand(command, commandArgs) {
  const useCmd =
    process.platform === "win32" &&
    (/\.(cmd|bat)$/i.test(command) || (!/[\\/]/.test(command) && !/\.[A-Za-z0-9]+$/.test(command)));
  if (useCmd) {
    const env = { ...process.env, SUPERAGENT_INSTALL_CMD: command };
    const argRefs = commandArgs.map((arg, i) => {
      const key = `SUPERAGENT_INSTALL_ARG_${i}`;
      env[key] = arg;
      return `"%${key}%"`;
    });
    const line = `"%SUPERAGENT_INSTALL_CMD%"${argRefs.length ? " " + argRefs.join(" ") : ""}`;
    return spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `"${line}"`], {
      stdio: "inherit",
      env,
      windowsVerbatimArguments: true,
    });
  }
  return spawnSync(command, commandArgs, { stdio: "inherit" });
}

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
const r = runCommand(dshBin, ["plugin", "--profile", profile, "add", "superagent-dsh"]);
if ((r.status ?? 1) !== 0) {
  console.error("SuperAgent-DSH install failed. Ensure the real DeepSeek Harness CLI is on PATH (or pass --dsh <path>) and pnpm is installed.");
  process.exit(r.status ?? 1);
}
console.log(`SuperAgent-DSH installed into profile "${profile}". Restart DSH / reload the profile.`);
