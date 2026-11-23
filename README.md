# Taskpad

A sticky-note replacement for Windows 11: capture notes and tasks, track them through
Not started → In progress → Waiting → Done, and keep reference notes, checklists and sketches.

- Data lives locally in `%APPDATA%\com.taskpad.app\data.db`. Nothing is uploaded.
- Notes never leave your PC. The only network traffic is the update check.

## Run in development

```bash
pnpm install
pnpm tauri dev
```

## Build an installer

```bash
pnpm tauri build
```

Output: `src-tauri/target/release/bundle/nsis/Taskpad_*_x64-setup.exe`

## Publish an update (Netlify)

1. Generate a signing key once: `pnpm tauri signer generate -w src-tauri/updater.key` (keep the private key and password safe).
2. Set GitHub secrets: `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `NETLIFY_AUTH_TOKEN`, `NETLIFY_SITE_ID`.
3. Bump and tag: `node scripts/release.mjs 0.2.0 && git tag v0.2.0 && git push --tags`
   — or run the workflow manually.
4. GitHub Actions builds on Windows, stages the installer + signature + `latest.json` into `site/`, and deploys to Netlify.
5. Installed copies check `https://taskpad-app.netlify.app/latest.json` on launch and every 6 hours, then offer to update.

For a manual release without CI: `node scripts/release.mjs 0.2.0 --deploy`.

## Tips

- Dictation: press `Win + H` anywhere in Windows to dictate into any field in Taskpad.
- Backups: Settings → Backup now (keeps the last 10 in `%APPDATA%\com.taskpad.app\backups`).
- Export/import: Settings → Export/Import JSON (drawings are stored as strokes and survive).