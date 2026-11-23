"use client";

import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openPath } from "@tauri-apps/plugin-opener";
import { save, open } from "@tauri-apps/plugin-dialog";

export default function Settings() {
  const [status, setStatus] = useState<string | null>(null);

  async function dataDir() {
    return await invoke<string>("open_data_folder").then(() => null).catch(() => null);
  }

  async function doExport() {
    try {
      const path = await save({ filters: [{ name: "JSON", extensions: ["json"] }], defaultPath: "taskpad-export.json" });
      if (!path) return;
      const n = await invoke<number>("export_json", { path });
      setStatus(`Exported ${n} items to ${path}`);
    } catch (e) {
      setStatus(String(e));
    }
  }

  async function doImport(mode: "merge" | "replace") {
    try {
      const path = await open({ filters: [{ name: "JSON", extensions: ["json"] }], multiple: false });
      if (!path || Array.isArray(path)) return;
      const n = await invoke<number>("import_json", { path, mode });
      setStatus(`Imported ${n} items (${mode}).`);
    } catch (e) {
      setStatus(String(e));
    }
  }

  async function doBackup() {
    try {
      const p = await invoke<string>("backup_now");
      setStatus(`Backup written to ${p}`);
    } catch (e) {
      setStatus(String(e));
    }
  }

  async function openFolder() {
    try {
      await invoke("open_data_folder");
      setStatus("Opened data folder.");
    } catch (e) {
      setStatus(String(e));
    }
  }

  async function checkUpdate() {
    try {
      const { check } = await import("@tauri-apps/plugin-updater");
      const u = await check();
      if (u) {
        setStatus(`Update ${u.version} available. Downloading…`);
        await u.downloadAndInstall();
        setStatus("Update installed. Restarting…");
      } else {
        setStatus("You're on the latest version.");
      }
    } catch (e) {
      setStatus(String(e));
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-xl font-bold">Settings</h1>
      {status && <p className="rounded-lg bg-[var(--color-card)] p-3 text-sm">{status}</p>}

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Data</h2>
        <div className="flex flex-wrap gap-2">
          <button onClick={doExport} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Export JSON</button>
          <button onClick={() => doImport("merge")} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Import (merge)</button>
          <button onClick={() => doImport("replace")} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Import (replace)</button>
          <button onClick={doBackup} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Backup now</button>
          <button onClick={openFolder} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Open data folder</button>
        </div>
        <p className="mt-2 text-xs text-[var(--color-muted)]">
          Export includes notes, tasks, checklists, tags, templates and drawings (strokes). Thumbnails regenerate on import.
        </p>
      </section>

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Updates</h2>
        <button onClick={checkUpdate} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">
          Check for updates
        </button>
        <p className="mt-2 text-xs text-[var(--color-muted)]">
          Checks Netlify for a newer version. Updates are user-confirmed and verified before install.
        </p>
      </section>

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Dictation tip</h2>
        <p className="text-sm text-[var(--color-ink-soft)]">
          Taskpad has no built-in microphone. Press <kbd className="rounded border border-[var(--color-line)] bg-[var(--color-paper)] px-1.5 py-0.5 text-xs">Win</kbd> + <kbd className="rounded border border-[var(--color-line)] bg-[var(--color-paper)] px-1.5 py-0.5 text-xs">H</kbd> anywhere in Windows to dictate into any text field in this app.
        </p>
      </section>
    </div>
  );
}