import { spawnSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readExecutionProfile } from "./execution-profile.mjs";

const [command, ...args] = process.argv.slice(2);
if (!["dev", "build"].includes(command)) throw new Error("Expected dev or build.");
copyFileSync(new URL("../docs/ENT_MARKET_MODEL.md", import.meta.url), new URL("../public/ent-method.md", import.meta.url));
const managedLinux = readExecutionProfile() === "managed-linux";

if (!managedLinux && command === "build") {
  const release = spawnSync("python3", [fileURLToPath(new URL("./package-source.py", import.meta.url))], { stdio: "inherit" });
  if (release.error) throw release.error;
  if (release.status !== 0) process.exit(release.status ?? 1);
}

if (managedLinux && command === "build") {
  const result = spawnSync("bash", [
    fileURLToPath(new URL("./build-verified.sh", import.meta.url)), ...args,
  ], { stdio: "inherit" });
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}

// Import in this process so the preview owner retains its PID and signals.
const cli = new URL(managedLinux
  ? "../node_modules/vite/bin/vite.js"
  : "../node_modules/vinext/dist/cli.js", import.meta.url);
process.argv = [process.execPath, fileURLToPath(cli), command,
  ...(!managedLinux && command === "dev" ? ["--port", "5173"] : []), ...args];
await import(cli.href);
