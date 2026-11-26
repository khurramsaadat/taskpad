// Pre-release checks: types, Rust build, clean web export, whitespace.
import { spawnSync } from "node:child_process";

// Windows needs shell:true for the pnpm shim; silence the related DEP0190 notice.
process.noDeprecation = true;

const steps = [
  ["Typecheck", "pnpm", ["exec", "tsc", "--noEmit"]],
  ["Rust check", "cargo", ["check", "--manifest-path", "src-tauri/Cargo.toml"]],
  ["Web build", "pnpm", ["build"]],
  ["Diff check", "git", ["diff", "--check"]],
];

for (const [label, command, args] of steps) {
  console.log(`\n== ${label} ==`);
  const result = spawnSync(command, args, { stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) {
    console.error(`${label} failed (exit ${result.status}).`);
    process.exit(result.status ?? 1);
  }
}
console.log("\nAll checks passed.");
