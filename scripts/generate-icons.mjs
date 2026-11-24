// Generate all Taskpad icon assets from logos/logo-4-monogram.svg
// Usage: node scripts/generate-icons.mjs
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const svgPath = path.join(root, "logos", "logo-4-monogram.svg");
const svg = fs.readFileSync(svgPath);

// Build a .ico file from a list of PNG buffers (ICO supports PNG-encoded entries).
function makeIco(entries) {
  const dirSize = 6 + 16 * entries.length;
  let offset = dirSize;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = [];
  for (const e of entries) {
    const d = Buffer.alloc(16);
    d[0] = e.size >= 256 ? 0 : e.size;
    d[1] = e.size >= 256 ? 0 : e.size;
    d[2] = 0;
    d[3] = 0;
    d.writeUInt16LE(1, 4); // planes
    d.writeUInt16LE(32, 6); // bit count
    d.writeUInt32LE(e.png.length, 8);
    d.writeUInt32LE(offset, 12);
    offset += e.png.length;
    dirEntries.push(d);
  }
  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)]);
}

async function png(size) {
  return sharp(svg).resize(size, size).png().toBuffer();
}

async function main() {
  const sizes = [16, 32, 48, 64, 128, 256, 512, 1024];
  const buffers = {};
  for (const s of sizes) {
    buffers[s] = await png(s);
  }
  console.log("Rendered PNGs:", sizes.join(", "));

  // Tauri app icons (src-tauri/icons/)
  const tauriDir = path.join(root, "src-tauri", "icons");
  fs.mkdirSync(tauriDir, { recursive: true });
  fs.writeFileSync(path.join(tauriDir, "32x32.png"), buffers[32]);
  fs.writeFileSync(path.join(tauriDir, "128x128.png"), buffers[128]);
  fs.writeFileSync(path.join(tauriDir, "128x128@2x.png"), buffers[256]);
  fs.writeFileSync(path.join(tauriDir, "icon.png"), buffers[512]);
  fs.writeFileSync(path.join(tauriDir, "Square107x107Logo.png"), buffers[128]);
  fs.writeFileSync(path.join(tauriDir, "Square142x142Logo.png"), buffers[128]);
  fs.writeFileSync(path.join(tauriDir, "Square150x150Logo.png"), buffers[128]);
  fs.writeFileSync(path.join(tauriDir, "Square284x284Logo.png"), buffers[256]);
  fs.writeFileSync(path.join(tauriDir, "Square30x30Logo.png"), buffers[32]);
  fs.writeFileSync(path.join(tauriDir, "Square310x310Logo.png"), buffers[256]);
  fs.writeFileSync(path.join(tauriDir, "Square44x44Logo.png"), buffers[64]);
  fs.writeFileSync(path.join(tauriDir, "Square71x71Logo.png"), buffers[128]);
  fs.writeFileSync(path.join(tauriDir, "Square89x89Logo.png"), buffers[128]);
  fs.writeFileSync(path.join(tauriDir, "StoreLogo.png"), buffers[64]);
  fs.writeFileSync(
    path.join(tauriDir, "icon.ico"),
    makeIco([16, 32, 48, 64, 128, 256].map((s) => ({ size: s, png: buffers[s] }))),
  );

  // Web favicons (public/)
  const pub = path.join(root, "public");
  fs.mkdirSync(pub, { recursive: true });
  fs.writeFileSync(path.join(pub, "favicon.ico"),
    makeIco([16, 32, 48].map((s) => ({ size: s, png: buffers[s] }))));
  fs.writeFileSync(path.join(pub, "favicon-16x16.png"), buffers[16]);
  fs.writeFileSync(path.join(pub, "favicon-32x32.png"), buffers[32]);
  fs.writeFileSync(path.join(pub, "apple-touch-icon.png"), await png(180));
  fs.writeFileSync(path.join(pub, "android-chrome-192x192.png"), buffers[192] ?? await png(192));
  fs.writeFileSync(path.join(pub, "android-chrome-512x512.png"), buffers[512]);
  fs.writeFileSync(path.join(pub, "taskpad-icon-512.png"), buffers[512]);

  // OG image 1200x630
  const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <rect width="1200" height="630" fill="#f7f3ea"/>
    <rect x="0" y="0" width="1200" height="16" fill="#3b73c9"/>
    <g transform="translate(90,175) scale(0.62)"><rect width="512" height="512" rx="96" fill="#fffdf8"/><path d="M104 128 H304 V188 H236 V392 H172 V188 H104 Z" fill="#24211c"/><path d="M212 188 H344 A70 70 0 0 1 344 328 H212 Z M268 240 H344 A18 18 0 0 1 344 276 H268 Z" fill="#3b73c9" fill-rule="evenodd"/></g>
    <text x="470" y="300" font-family="Arial, sans-serif" font-size="92" font-weight="700" fill="#24211c">Taskpad</text>
    <text x="474" y="372" font-family="Arial, sans-serif" font-size="34" fill="#6d6558">Sticky notes that track themselves.</text>
    <g font-family="Arial, sans-serif" font-size="24" fill="#8a8274">
      <text x="474" y="440">Notes · Tasks · Stages · Drawings · Reminders</text>
      <text x="474" y="482">Local-first. No account. No cloud.</text>
    </g>
  </svg>`;
  await sharp(Buffer.from(ogSvg)).png().toFile(path.join(pub, "og-image.png"));

  // Netlify site also gets the favicons + OG
  const siteDir = path.join(root, "site");
  fs.mkdirSync(siteDir, { recursive: true });
  for (const f of ["favicon.ico", "favicon-16x16.png", "favicon-32x32.png", "apple-touch-icon.png", "android-chrome-192x192.png", "android-chrome-512x512.png", "og-image.png"]) {
    fs.copyFileSync(path.join(pub, f), path.join(siteDir, f));
  }

  console.log("Generated: Tauri icons, favicons, PWA icons, OG image");
}

main().catch((e) => { console.error(e); process.exit(1); });
