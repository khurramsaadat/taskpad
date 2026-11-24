"use client";

import { useEffect, useRef, useState } from "react";
import { api, isTauri } from "@/lib/tauri";
import { getSetting as getLocalSetting, setSetting as setLocalSetting } from "@/lib/settings";

const DEFAULTS: Record<string, string> = {
  markdownBody: "true",
  dailyNotes: "false",
  openDailyNote: "false",
  archiveNudge: "true",
  showWhatsNew: "true",
  undoEnabled: "true",
  close_to_tray: "true",
  start_with_windows: "false",
  notifications: "true",
  globalHotkey: "true",
  autoUpdateCheck: "true",
  dueLeadDays: "14",
  noteReviewDays: "60",
};

interface ToggleDef {
  key: string;
  label: string;
  description: string;
  desktopOnly?: boolean;
}

const TOGGLES: ToggleDef[] = [
  { key: "markdownBody", label: "Render markdown in bodies", description: "Lite formatting: **bold**, - bullets, [[links]]." },
  { key: "dailyNotes", label: "Daily notes", description: "Ensure a dated note exists on launch." },
  { key: "openDailyNote", label: "Open daily note on launch", description: "Jump straight into today's note." },
  { key: "archiveNudge", label: "Stale-note nudge", description: "Highlight notes untouched for 60 days." },
  { key: "showWhatsNew", label: "Show 'What's new' after updates", description: "One-time changelog dialog per version." },
  { key: "undoEnabled", label: "Undo stack", description: "Enable Ctrl+Z for edits and status changes." },
  { key: "close_to_tray", label: "Close window to tray", description: "X hides to the system tray instead of quitting.", desktopOnly: true },
  { key: "start_with_windows", label: "Start with Windows", description: "Launch Taskpad at login, minimised.", desktopOnly: true },
  { key: "notifications", label: "Toast reminders", description: "Show Windows toasts for follow-up dates.", desktopOnly: true },
  { key: "globalHotkey", label: "Global quick-capture hotkey", description: "Ctrl+Alt+N works from any app.", desktopOnly: true },
  { key: "autoUpdateCheck", label: "Automatic update checks", description: "Check Netlify on launch and every 6 hours.", desktopOnly: true },
];

const FEATURES: Array<[string, string]> = [
  ["Natural-language capture", "Type 'laundry Friday !high @home' — parses date, priority, tags and waiting-on."],
  ["Command palette", "Ctrl+K or / — search commands and every card, fully keyboard-driven."],
  ["Priority levels", "Low / Normal / High / Urgent with colored dots and a priority filter."],
  ["Task stages", "Not started → In progress → Waiting → Done, with drag-and-drop on the Board."],
  ["Waiting-on & follow-up", "Track who or what you're waiting for, and a date to check back."],
  ["Recurring tasks", "Daily, weekdays, weekly or every N days; missed instances roll into today."],
  ["Checklists & tags", "Steps with progress, plus tags, contexts (@) and spaces (+)."],
  ["Drawing", "Pen, highlighter, eraser, shapes, arrows and text on an expanded canvas."],
  ["Daily notes", "A dated note with markdown-lite formatting and version history."],
  ["Smart lists", "Overdue & high, Waiting on someone, No due date, Due this week, Urgent."],
  ["Views", "Wall (masonry), Board (Kanban), Today, Templates, Archive."],
  ["Tray & hotkey", "System-tray counts and Ctrl+Alt+N quick capture from any app."],
  ["Export / import", "JSON round-trips between the desktop app and the browser app; local backups."],
  ["Auto-update", "Signed updates hosted on Netlify, user-confirmed before install."],
];

const SHORTCUTS: Array<[string, string]> = [
  ["N", "New note"],
  ["Ctrl+K  /  /", "Command palette"],
  ["Ctrl+Alt+N", "Quick capture (desktop)"],
  ["1 – 4", "Set status of selected task"],
  ["P", "Pin selected card"],
  ["Esc", "Close drawer / dialog"],
  ["Ctrl+Z", "Undo last action"],
  ["Win+H", "Windows voice typing (desktop)"],
];

export default function Settings({ onChanged }: { onChanged?: () => void }) {
  const [status, setStatus] = useState<string | null>(null);
  const [settings, setSettings] = useState<Record<string, string>>(DEFAULTS);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const importMode = useRef<"merge" | "replace">("merge");

  useEffect(() => {
    const local = Object.fromEntries(
      Object.keys(DEFAULTS).map((k) => [k, getLocalSetting(k, DEFAULTS[k])]),
    );
    setSettings((prev) => ({ ...prev, ...local }));
    api.settings.all().then((s) => setSettings((prev) => ({ ...prev, ...s }))).catch(() => {});
  }, []);

  async function toggle(key: string, value: boolean) {
    setSettings((prev) => ({ ...prev, [key]: String(value) }));
    setLocalSetting(key, String(value));
    try {
      await api.settings.set(key, String(value));
    } catch (e) {
      setStatus(String(e));
    }
    window.dispatchEvent(new Event("taskpad-settings"));
  }

  async function reset() {
    await api.settings.reset();
    Object.entries(DEFAULTS).forEach(([k, v]) => setLocalSetting(k, v));
    setSettings(DEFAULTS);
    setConfirmReset(false);
    setStatus("Settings reset to defaults.");
    window.dispatchEvent(new Event("taskpad-settings"));
  }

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
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold">Settings</h1>
        <p className="text-xs text-[var(--color-muted)]">
          {isTauri
            ? "Desktop app — data stored locally in SQLite. Nothing is uploaded."
            : "Browser — data stored in this browser's localStorage. Nothing is uploaded."}
        </p>
      </div>
      {status && <p className="rounded-lg bg-[var(--color-card)] p-3 text-sm">{status}</p>}
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFileChosen} />

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Features</h2>
        <p className="mb-3 text-xs text-[var(--color-muted)]">Optional features. Turn on or off — most apply immediately; desktop-only ones apply on next launch.</p>
        <div className="space-y-3">
          {TOGGLES.filter((t) => !t.desktopOnly || isTauri).map((t) => {
            const on = settings[t.key] === "true";
            return (
              <label key={t.key} className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(e) => toggle(t.key, e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <span>
                  <span className="block font-medium">{t.label}</span>
                  <span className="block text-xs text-[var(--color-muted)]">{t.description}</span>
                </span>
              </label>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">What Taskpad can do</h2>
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {FEATURES.map(([name, desc]) => (
            <div key={name} className="text-xs">
              <span className="font-semibold">{name}</span>
              <span className="block text-[var(--color-muted)]">{desc}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Shortcuts</h2>
        <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {SHORTCUTS.map(([key, action]) => (
            <div key={key} className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--color-muted)]">{action}</span>
              <kbd className="rounded border border-[var(--color-line)] bg-[var(--color-paper)] px-1.5 py-0.5">{key}</kbd>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Data & privacy</h2>
        <div className="flex flex-wrap gap-2">
          <button onClick={doExport} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Export JSON</button>
          <button onClick={() => pickImport("merge")} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Import (merge)</button>
          <button onClick={() => pickImport("replace")} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Import (replace)</button>
          <button onClick={doBackup} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Backup now</button>
          <button onClick={openFolder} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Open data folder</button>
        </div>
        <p className="mt-2 text-xs text-[var(--color-muted)]">
          {isTauri
            ? "Notes live in %APPDATA%\\com.taskpad.app\\data.db. The only network traffic is the update check. The JSON format is identical in the browser app — export from one, import into the other."
            : "Notes live in this browser's localStorage. The JSON format is identical in the desktop app — export from one, import into the other."}
        </p>
      </section>

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Updates</h2>
        <button onClick={checkUpdate} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">
          Check for updates
        </button>
        <p className="mt-2 text-xs text-[var(--color-muted)]">
          Updates are signed and hosted on Netlify. You approve each one before install.
        </p>
      </section>

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Reset</h2>
        {confirmReset ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">Reset all settings to defaults?</span>
            <button onClick={reset} className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white">Yes, reset</button>
            <button onClick={() => setConfirmReset(false)} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Cancel</button>
          </div>
        ) : (
          <button onClick={() => setConfirmReset(true)} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">
            Reset all settings to defaults
          </button>
        )}
      </section>
    </div>
  );
}
