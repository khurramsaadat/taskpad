// Copies download-page assets, latest.json and signed installers into the
// static export folder so Netlify serves them at the site root.
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const from = path.join(root, "site");
const to = path.join(root, "out");

function copyDir(src, dst) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else if (entry.name === "index.html") {
      // keep the Next.js app as the site root; expose the download page separately
      fs.copyFileSync(s, path.join(dst, "download.html"));
    } else fs.copyFileSync(s, d);
  }
}

copyDir(from, to);
console.log("Copied site/ assets into out/");