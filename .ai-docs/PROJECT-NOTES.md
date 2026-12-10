# Taskpad — Project Notes for AI Agents

## Stack
- **Tauri 2** desktop app (Rust backend, SQLite via rusqlite)
- **Next.js 16** with Turbopack, static export (`output: "export"`)
- **React 19**, Tailwind CSS
- **Vitest** with happy-dom for unit tests
- **pnpm** package manager

## Deployment
- **Netlify** auto-deploys from `main` branch
- **Live site**: https://taskpad-01.netlify.app/
- **GitHub repo**: https://github.com/khurramsaadat/taskpad

## Build & Release

### Desktop Installer
- Run `pnpm tauri build` to produce NSIS (.exe) and MSI installers
- Installer output lands in a temp sandbox cache dir under `cargo-target/release/bundle/nsis/`
- **Installer goes in `site/releases/`** (NOT `site/` root)
- File naming: `Taskpad_X.Y.Z_x64-setup.exe`

### Signing
- The **private signing key** is stored in `src-tauri/updater.key` (password-protected)
- The key **password** is only in GitHub Secrets (`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`)
- The **public key** is in `tauri.conf.json` under `plugins.updater.pubkey`
- **Do NOT try to sign locally** — the key password is not available locally
- **Always use GitHub Actions CI** for signed builds: push a git tag `vX.Y.Z` to trigger
- CI workflow: `.github/workflows/release.yml` (triggers on `push tags: v*`)
- CI builds, signs, copies exe + sig to `site/releases/`, runs `scripts/stage-release.mjs`, deploys to Netlify
- The `.sig` file content goes into the `signature` field of `latest.json`

### Updater
- `latest.json` in `site/` controls the auto-updater
- Endpoint: `https://taskpad-01.netlify.app/latest.json`
- Must contain: `version`, `notes`, `pub_date`, `platforms.windows-x86_64.signature`, `platforms.windows-x86_64.url`
- The `signature` field value comes from the `.sig` file content
- The `url` points to `https://taskpad-01.netlify.app/releases/Taskpad_X.Y.Z_x64-setup.exe`
- The installed app (currently at `C:\Users\Khurram\AppData\Local\Taskpad\app.exe`) checks this endpoint

### Download Page
- `site/index.html` is the download/landing page
- `scripts/copy-site.mjs` copies `site/index.html` → `out/download.html` during build
- The in-app "Download app" link points to `/download.html` (not `/site/index.html`)
- Download button links to the installer in `/releases/`

## Version Bumping
- Three files must be updated together:
  1. `package.json` → `version`
  2. `src-tauri/tauri.conf.json` → `version`
  3. `src-tauri/Cargo.toml` → `version`
- Current version: **0.9.9**

## Important Conventions
- **PowerShell**: Use `;` to chain commands (not `&&`)
- **Git commits**: One short sentence, prefixed (`feat:`, `fix:`, `ui:`, `chore:`)
- **Never push without user permission** — ask each time
- **No private key env var management** — just read `src-tauri/updater.key`
- Theme injection uses `<style id="tp-theme">` (not `data-theme` attribute)
- `suppressHydrationWarning` on `<body>` in layout.tsx
- React hydration error #418 persists in production static export (non-blocking)

## Key File Paths
| Purpose | Path |
|---------|------|
| Signing private key | `src-tauri/updater.key` |
| Updater manifest | `site/latest.json` |
| Download page source | `site/index.html` |
| Installer releases | `site/releases/` |
| Signature files | `site/releases/*.sig` |
| Tauri config | `src-tauri/tauri.conf.json` |
| Browser data layer | `src/lib/browser-store.ts` |
| Tauri API surface | `src/lib/tauri.ts` |
| App reducer/state | `src/hooks/useAppReducer.ts` |
| Main page | `src/app/page.tsx` |
