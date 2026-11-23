import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const bundleDir = path.join(root, "src-tauri", "target", "release", "bundle", "nsis");
const files = fs.readdirSync(bundleDir);
const exe = files.find((f) => f.endsWith("-setup.exe") && f.includes(pkg.version))
  ?? files.filter((f) => f.endsWith("-setup.exe")).sort().pop();
const sigFile = `${exe}.sig`;
if (!exe || !sigFile) {
  console.error("Missing installer or signature");
  process.exit(1);
}
const signature = fs.readFileSync(path.join(bundleDir, sigFile), "utf8").trim();

const site = path.join(root, "site");
const releases = path.join(site, "releases");
fs.mkdirSync(releases, { recursive: true });
// ensure copied
if (!fs.existsSync(path.join(releases, exe))) {
  fs.copyFileSync(path.join(bundleDir, exe), path.join(releases, exe));
}
if (!fs.existsSync(path.join(releases, sigFile))) {
  fs.copyFileSync(path.join(bundleDir, sigFile), path.join(releases, sigFile));
}

const manifest = {
  version: pkg.version,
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
console.log("Staged release", pkg.version, exe);