// Usage:
//   node scripts/release.mjs 0.2.0        # bump version, build, write site/latest.json, copy artifacts
//   node scripts/release.mjs --deploy     # also run `netlify deploy --prod --dir=site`
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.cwd());
const version = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : null;
const deploy = process.argv.includes("--deploy");

if (version) {
  // bump
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  pkg.version = version;
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify(pkg, null, 2) + "\n");

  const confPath = path.join(root, "src-tauri", "tauri.conf.json");
  const conf = JSON.parse(fs.readFileSync(confPath, "utf8"));
  conf.version = version;
  fs.writeFileSync(confPath, JSON.stringify(conf, null, 2) + "\n");

  const cargoPath = path.join(root, "src-tauri", "Cargo.toml");
  let cargo = fs.readFileSync(cargoPath, "utf8");
  cargo = cargo.replace(/^version = ".*"/m, `version = "${version}"`);
  fs.writeFileSync(cargoPath, cargo);
  console.log(`Bumped version to ${version}`);
}

// Always rebuild the static export first — Tauri bundles ../out, so a stale
// out/ folder silently ships an old frontend inside the installer.
console.log("Running checks and building web assets…");
execSync("node scripts/check.mjs", { stdio: "inherit", cwd: root });
console.log("Building desktop app…");
execSync("pnpm tauri build", { stdio: "inherit", cwd: root });

// collect artifacts
const bundleDir = path.join(root, "src-tauri", "target", "release", "bundle", "nsis");
const files = fs.readdirSync(bundleDir);
const pkgVersion = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
const exe = files.find((f) => f.endsWith("-setup.exe") && f.includes(pkgVersion))
  ?? files.filter((f) => f.endsWith("-setup.exe")).sort().pop();
const sig = `${exe}.sig`;
if (!exe || !sig) {
  console.error("Missing installer or signature in", bundleDir);
  process.exit(1);
}

const site = path.join(root, "site");
const releases = path.join(site, "releases");
fs.mkdirSync(releases, { recursive: true });
fs.copyFileSync(path.join(bundleDir, exe), path.join(releases, exe));
fs.copyFileSync(path.join(bundleDir, sig), path.join(releases, sig));

const pubkey = fs.readFileSync(path.join(root, "src-tauri", "updater.key.pub"), "utf8").trim();
const signature = fs.readFileSync(path.join(bundleDir, sig), "utf8").trim();
const manifest = {
  version: version ?? JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version,
  notes: "See changelog.",
  pub_date: new Date().toISOString(),
  platforms: {
    "windows-x86_64": {
      signature,
      url: `https://taskpad-01.netlify.app/releases/${exe}`,
    },
  },
};
fs.writeFileSync(path.join(site, "latest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("Wrote site/latest.json");

if (deploy) {
  execSync("npx netlify deploy --prod --dir=site", { stdio: "inherit", cwd: root });
}