"use client";

import { useRef, useState } from "react";
import { api, isTauri } from "@/lib/tauri";
import { getSetting, setSetting } from "@/lib/settings";

export default function Settings({ onChanged }: { onChanged?: () => void }) {
  const [status, setStatus] = useState<string | null>(null);
  const [markdownBody, setMarkdownBody] = useState(getSetting("markdownBody", "true") === "true");
  const [dailyNotes, setDailyNotes] = useState(getSetting("dailyNotes", "false") === "true");
  const [compact, setCompact] = useState(getSetting("compact", "false") === "true");

  function toggleSetting(key: string, value: boolean, setter: (v: boolean) => void) {
    setSetting(key, String(value));
    setter(value);
    window.dispatchEvent(new Event("taskpad-settings"));
  }
  const fileRef = useRef<HTMLInputElement>(null);
  const importMode = useRef<"merge" | "replace">("merge");

  async function saveDesktop(path: string) {
    const mod = await import("@tauri-apps/plugin-dialog");
    return mod.save({ filters: [{ name: "JSON", extensions: ["json"] }], defaultPath: path });
  }

  async function openDesktop() {
    const mod = await import("@tauri-apps/plugin-dialog");
    return mod.open({ filters: [{ name: "JSON", extensions: ["json"] }], multiple: false });
  }

  async function doExport() {
    try {
      if (isTauri) {
        const path = await saveDesktop("taskpad-export.json");
        if (!path) return;
        const n = await api.data.exportTo(path);
        setStatus(`Exported ${n} items to ${path}`);
      } else {
        const json = await api.data.export();
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "taskpad-export.json";
        a.click();
        URL.revokeObjectURL(url);
        setStatus("Exported to your Downloads folder.");
      }
    } catch (e) {
      setStatus(String(e));
    }
  }

  function pickImport(mode: "merge" | "replace") {
    if (isTauri) doImportDesktop(mode);
    else {
      importMode.current = mode;
      fileRef.current?.click();
    }
  }

  async function doImportDesktop(mode: "merge" | "replace") {
    try {
      const path = await openDesktop();
      if (!path || Array.isArray(path)) return;
      const n = await api.data.importFrom(path, mode);
      setStatus(`Imported ${n} items (${mode}).`);
      onChanged?.();
    } catch (e) {
      setStatus(String(e));
    }
  }

  async function onFileChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const json = await file.text();
      const n = await api.data.import(json, importMode.current);
      setStatus(`Imported ${n} items (${importMode.current}).`);
      onChanged?.();
    } catch (err) {
      setStatus(String(err));
    }
  }

  async function doBackup() {
    if (!isTauri) {
      setStatus("Backups are a desktop feature. Use Export JSON here instead.");
      return;
    }
    try {
      const p = await api.data.backup();
      setStatus(`Backup written to ${p}`);
    } catch (e) {
      setStatus(String(e));
    }
  }

  async function openFolder() {
    if (!isTauri) {
      setStatus("Your browser data lives in this browser's localStorage.");
      return;
    }
    try {
      await api.data.openFolder();
      setStatus("Opened data folder.");
    } catch (e) {
      setStatus(String(e));
    }
  }

  async function checkUpdate() {
    if (!isTauri) {
      setStatus("To get updates, download and install the Windows app from this site.");
      return;
    }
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
      <p className="text-xs text-[var(--color-muted)]">
        Mode: {isTauri ? "Desktop app — data stored locally in SQLite" : "Browser — data stored in this browser's localStorage"}
      </p>
      {status && <p className="rounded-lg bg-[var(--color-card)] p-3 text-sm">{status}</p>}
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFileChosen} />

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Data</h2>
        <div className="flex flex-wrap gap-2">
          <button onClick={doExport} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Export JSON</button>
          <button onClick={() => pickImport("merge")} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Import (merge)</button>
          <button onClick={() => pickImport("replace")} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Import (replace)</button>
          <button onClick={doBackup} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Backup now</button>
          <button onClick={openFolder} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Open data folder</button>
        </div>
        <p className="mt-2 text-xs text-[var(--color-muted)]">
          The JSON format is identical in the browser app and the desktop app. Export from one and import into the other — no cloud, no account. Drawings are stored as strokes and survive the round-trip.
        </p>
      </section>

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Updates</h2>
        <button onClick={checkUpdate} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">
          Check for updates
        </button>
      </section>

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Appearance & behavior</h2>
        <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={markdownBody} onChange={(e) => toggleSetting("markdownBody", e.target.checked, setMarkdownBody)} className="h-4 w-4" />
            Render markdown in note bodies (lite: <code>**bold**</code>, <code>- bullet</code>, <code>[[links]]</code>)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={dailyNotes} onChange={(e) => toggleSetting("dailyNotes", e.target.checked, setDailyNotes)} className="h-4 w-4" />
            Create a daily note automatically on launch
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={compact} onChange={(e) => toggleSetting("compact", e.target.checked, setCompact)} className="h-4 w-4" />
            Compact cards (denser wall)
          </label>
        </div>
      </section>

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Dictation tip</h2>
        <p className="text-sm text-[var(--color-ink-soft)]">
          In the desktop app, press <kbd className="rounded border border-[var(--color-line)] bg-[var(--color-paper)] px-1.5 py-0.5 text-xs">Win</kbd> + <kbd className="rounded border border-[var(--color-line)] bg-[var(--color-paper)] px-1.5 py-0.5 text-xs">H</kbd> anywhere in Windows to dictate into any field. In the browser, use your operating system's dictation or paste text.
        </p>
      </section>
    </div>
  );
}