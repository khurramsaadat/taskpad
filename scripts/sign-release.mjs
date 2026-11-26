// Signs a locally built installer with the existing local key and stages it.
// Usage: node scripts/sign-release.mjs 0.9.7
import { execFileSync } from "node:child_process";
import path from "node:path";

// Windows needs shell:true for the pnpm shim; silence the related DEP0190 notice.
process.noDeprecation = true;

const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error("Usage: node scripts/sign-release.mjs <version>  (e.g. 0.9.7)");
  process.exit(1);
}

const root = process.cwd();
const exe = path.join(root, "src-tauri", "target", "release", "bundle", "nsis", `Taskpad_${version}_x64-setup.exe`);

execFileSync("pnpm", [
  "tauri", "signer", "sign",
  "-f", "src-tauri/updater.key",
  "-p", "taskpad-local",
  "--app-version", version,
  exe,
], { stdio: "inherit", cwd: root, shell: process.platform === "win32" });

execFileSync("node", ["scripts/stage-release.mjs"], { stdio: "inherit", cwd: root, shell: process.platform === "win32" });
console.log(`Signed and staged v${version}.`);
