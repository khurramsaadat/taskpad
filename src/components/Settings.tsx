"use client";

import { useEffect, useRef, useState } from "react";
import { api, isTauri } from "@/lib/tauri";
import pkg from "../../package.json";
import { getSetting as getLocalSetting, setSetting as setLocalSetting } from "@/lib/settings";

const DEFAULTS: Record<string, string> = {
  theme: "system",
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

interface ToggleDef { key: string; label: string; description: string; desktopOnly?: boolean }
const TOGGLES: ToggleDef[] = [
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
  ["Natural-language capture", "Type 'laundry Friday @home' — parses date, tags and waiting-on."],
  ["Command palette", "Ctrl+K or / — search commands and every card, fully keyboard-driven."],
  ["Task stages", "Not started → In progress → Waiting → Done, with drag-and-drop on the Board."],
  ["Waiting-on & follow-up", "Track who or what you're waiting for, and a date to check back."],
  ["Recurring tasks", "Daily, weekdays, weekly or every N days; missed instances roll into today."],
  ["Checklists & tags", "Steps with progress, plus tags, contexts (@) and spaces (+)."],
  ["Drawing", "Pen, highlighter, eraser, shapes, arrows and text on an expanded canvas."],
  ["Daily notes", "A dated note with markdown-lite formatting and linked tasks."],
  ["Note templates", "Meeting, 1:1, Weekly review, Daily standup, Blank — or make your own."],
  ["Views", "Wall (masonry), Board (Kanban), Today, Templates, Archive."],
  ["Tray & hotkey", "System-tray counts and Ctrl+Alt+N quick capture from any app."],
  ["Export / import", "JSON round-trips between the desktop app and the browser app; local backups."],
  ["Auto-update", "Signed updates hosted on Netlify, user-confirmed before install."],
];

const SHORTCUTS: Array<[string, string]> = [
  ["N", "New note"],
  ["Ctrl+K  /  /", "Command palette"],
  ["Ctrl+Alt+N", "Quick capture (desktop)"],
  ["Ctrl+Z / Ctrl+Shift+Z", "Undo / Redo"],
  ["1 – 4", "Set status of selected task"],
  ["Esc", "Close drawer / dialog"],
  ["Win+H", "Windows voice typing (desktop)"],
];

const THEME_CSS: Record<string, string> = {
  day: ":root{color-scheme:light;--color-paper:#f0f8f8;--color-card:#ffffff;--color-ink:#1b2b2b;--color-ink-soft:#5b7474;--color-line:#c9dedf;--color-muted:#6d8585}",
  night: ":root{color-scheme:dark;--color-paper:#000000;--color-card:#0a0d0d;--color-ink:#eaf5f5;--color-ink-soft:#b3caca;--color-line:#25302f;--color-muted:#8aa3a3}",
};

function applyTheme(value: string) {
  if (typeof document === "undefined") return;
  let el = document.getElementById("tp-theme");
  const css = THEME_CSS[value] ?? "";
  if (css) {
    if (!el) { el = document.createElement("style"); el.id = "tp-theme"; document.head.appendChild(el); }
    el.textContent = css;
  } else if (el) {
    el.remove();
  }
}

type UpdateStep = "idle" | "checking" | "found" | "downloading" | "ready" | "installing" | "error";

export default function Settings({ onChanged }: { onChanged?: () => void }) {
  const [status, setStatus] = useState<string | null>(null);
  const [settings, setSettings] = useState<Record<string, string>>(DEFAULTS);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const importMode = useRef<"merge" | "replace">("merge");

  const [updateStep, setUpdateStep] = useState<UpdateStep>("idle");
  const [updateVersion, setUpdateVersion] = useState("");
  // The updater plugin only allows install() on the exact Update instance that
  // performed download(). Keep that instance instead of calling check() again.
  const downloadedUpdate = useRef<Awaited<ReturnType<typeof import("@tauri-apps/plugin-updater").check>> | null>(null);
  const [updateNotes, setUpdateNotes] = useState("");
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const local = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, getLocalSetting(k, DEFAULTS[k])]));
    setSettings((prev) => ({ ...prev, ...local }));
    applyTheme(local.theme ?? "system");
    api.settings.all().then((s) => {
      setSettings((prev) => ({ ...prev, ...s }));
      if (s.theme) applyTheme(s.theme);
    }).catch(() => {});
  }, []);

  async function toggle(key: string, value: boolean) {
    setSettings((prev) => ({ ...prev, [key]: String(value) }));
    setLocalSetting(key, String(value));
    try { await api.settings.set(key, String(value)); } catch (e) { setStatus(String(e)); }
    window.dispatchEvent(new Event("taskpad-settings"));
  }

  async function setTheme(value: string) {
    setSettings((prev) => ({ ...prev, theme: value }));
    setLocalSetting("theme", value);
    applyTheme(value);
    try { await api.settings.set("theme", value); } catch (e) { setStatus(String(e)); }
    window.dispatchEvent(new Event("taskpad-settings"));
  }

  async function reset() {
    await api.settings.reset();
    Object.entries(DEFAULTS).forEach(([k, v]) => setLocalSetting(k, v));
    setSettings(DEFAULTS);
    applyTheme("system");
    setConfirmReset(false);
    setStatus("Settings reset to defaults.");
    window.dispatchEvent(new Event("taskpad-settings"));
  }

  // ---- Update flow with explicit visual feedback and acknowledgement ----
  async function openDownloadPage() {
    const url = "https://taskpad-01.netlify.app/download.html";
    if (isTauri) {
      try {
        const { openUrl } = await import("@tauri-apps/plugin-opener");
        await openUrl(url);
        return;
      } catch { /* fall through to the browser */ }
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function checkForUpdate() {
    if (!isTauri) {
      setStatus("To get updates, download and install the Windows app from this site.");
      return;
    }
    setUpdateStep("checking");
    setStatus(null);
    try {
      const { check } = await import("@tauri-apps/plugin-updater");
      const update = await check();
      if (!update) {
        setUpdateStep("idle");
        setStatus("You're on the latest version.");
        return;
      }
      setUpdateVersion(update.version);
      setUpdateNotes(update.body || "");
      setUpdateStep("found");
    } catch (e) {
      setUpdateStep("error");
      setStatus(String(e));
    }
  }

  async function downloadUpdate() {
    if (!isTauri) return;
    setUpdateStep("downloading");
    setProgress(0);
    try {
      const { check } = await import("@tauri-apps/plugin-updater");
      const update = await check();
      if (!update) { setUpdateStep("idle"); return; }
      downloadedUpdate.current = update;
      let total = 0;
      let downloaded = 0;
      await update.download((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          setProgress(total ? Math.min(100, Math.round((downloaded / total) * 100)) : Math.min(95, Math.round(downloaded / 1024 / 10)));
        } else if (event.event === "Finished") {
          setProgress(100);
        }
      });
      setProgress(100);
      setUpdateStep("ready");
    } catch (e) {
      setUpdateStep("error");
      setStatus(String(e));
    }
  }

  async function installUpdate() {
    if (!isTauri) return;
    const update = downloadedUpdate.current;
    if (!update) {
      setUpdateStep("found");
      setStatus("Download the update again before installing.");
      return;
    }
    setUpdateStep("installing");
    try {
      // Leave a restore point before the installer replaces app files.
      try {
        await api.data.backup();
      } catch (e) {
        setUpdateStep("error");
        setStatus(`Backup failed — update stopped. ${String(e)}`);
        return;
      }
      await update.install();
    } catch (e) {
      setUpdateStep("error");
      setStatus(String(e));
    }
  }

  // ---- Data helpers ----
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
        a.href = url; a.download = "taskpad-export.json"; a.click();
        URL.revokeObjectURL(url);
        setStatus("Exported to your Downloads folder.");
      }
    } catch (e) { setStatus(String(e)); }
  }
  function pickImport(mode: "merge" | "replace") {
    if (isTauri) doImportDesktop(mode);
    else { importMode.current = mode; fileRef.current?.click(); }
  }
  async function doImportDesktop(mode: "merge" | "replace") {
    try {
      const path = await openDesktop();
      if (!path || Array.isArray(path)) return;
      const n = await api.data.importFrom(path, mode);
      setStatus(`Imported ${n} items (${mode}).`);
      onChanged?.();
    } catch (e) { setStatus(String(e)); }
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
    } catch (err) { setStatus(String(err)); }
  }
  async function doBackup() {
    if (!isTauri) { setStatus("Backups are a desktop feature. Use Export JSON here instead."); return; }
    try { const p = await api.data.backup(); setStatus(`Backup written to ${p}`); }
    catch (e) { setStatus(String(e)); }
  }
  async function openFolder() {
    if (!isTauri) { setStatus("Your browser data lives in this browser's localStorage."); return; }
    try { await api.data.openFolder(); setStatus("Opened data folder."); }
    catch (e) { setStatus(String(e)); }
  }

  return (
    <div className="settings-root mx-auto max-w-3xl space-y-6">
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

      {/* Updates first so users find it immediately */}
      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-1 text-sm font-semibold">Updates</h2>
        <p className="mb-3 text-xs text-[var(--color-muted)]">
          Current version {pkg.version} ·{" "}
          <button onClick={openDownloadPage} className="underline underline-offset-2 transition hover:text-[var(--color-ink)]">
            Download manually
          </button>
        </p>
        <div className="rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] p-3 text-sm">
          {updateStep === "idle" && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[var(--color-ink-soft)]">Check Netlify for a newer version.</span>
              <button onClick={checkForUpdate} className="rounded-lg bg-[var(--color-ink)] px-3 py-1.5 text-sm font-medium text-[var(--color-paper)]">Check for updates</button>
            </div>
          )}
          {updateStep === "checking" && (
            <div className="flex items-center gap-3">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--color-line)] border-t-[var(--color-status-progress)]" />
              <span>Checking for updates…</span>
            </div>
          )}
          {updateStep === "found" && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 font-semibold text-[var(--color-status-progress)]">
                <span className="h-2 w-2 rounded-full bg-[var(--color-status-progress)]" />
                Update {updateVersion} available
              </div>
              {updateNotes && <p className="whitespace-pre-wrap text-xs text-[var(--color-muted)]">{updateNotes.slice(0, 400)}</p>}
              <p className="text-xs text-[var(--color-ink-soft)]">
                Downloading and installing will close and reopen Taskpad. Your notes stay on this PC.
              </p>
              <div className="flex gap-2">
                <button onClick={downloadUpdate} className="rounded-lg bg-[var(--color-ink)] px-3 py-1.5 text-sm font-medium text-[var(--color-paper)]">Download update</button>
                <button onClick={() => setUpdateStep("idle")} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Cancel</button>
              </div>
            </div>
          )}
          {updateStep === "downloading" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs"><span>Downloading update…</span><span>{progress}%</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--color-line)]">
                <div className="h-full rounded-full bg-[var(--color-status-progress)] transition-all" style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}
          {updateStep === "ready" && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 font-semibold text-[var(--color-status-done)]">
                <span className="h-2 w-2 rounded-full bg-[var(--color-status-done)]" />
                Download complete — ready to install
              </div>
              <p className="text-xs text-[var(--color-ink-soft)]">
                Clicking below will close Taskpad and reopen it with version {updateVersion}. A backup will be created first.
              </p>
              <div className="flex gap-2">
                <button onClick={installUpdate} className="rounded-lg bg-[var(--color-ink)] px-3 py-1.5 text-sm font-medium text-[var(--color-paper)]">Install &amp; reopen</button>
                <button onClick={() => setUpdateStep("idle")} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Later</button>
              </div>
            </div>
          )}
          {updateStep === "installing" && (
            <div className="flex items-center gap-3">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--color-line)] border-t-[var(--color-status-done)]" />
              <span>Installing — Taskpad will close and reopen shortly…</span>
            </div>
          )}
          {updateStep === "error" && (
            <div className="space-y-2">
              <span className="text-red-600">Update failed.</span>
              <button onClick={() => setUpdateStep("idle")} className="ml-2 rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Try again</button>
            </div>
          )}
        </div>
        {!isTauri && <p className="mt-2 text-xs text-[var(--color-muted)]">Updates are managed by the installed Windows app.</p>}
      </section>

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-1 text-sm font-semibold">Appearance</h2>
        <p className="mb-3 text-xs text-[var(--color-muted)]">Cards keep their bright colours in every theme.</p>
        <div className="inline-flex gap-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] p-1" aria-label="Theme">
          {(["day", "night", "system"] as const).map((mode) => (
            <button key={mode} onClick={() => void setTheme(mode)}
              className={`rounded-md px-4 py-1.5 text-xs font-medium capitalize transition ${
                (settings.theme ?? "system") === mode
                  ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
                  : "text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
              }`}>
              {mode}
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Features</h2>
        <p className="mb-3 text-xs text-[var(--color-muted)]">Optional features. Turn on or off — most apply immediately; desktop-only ones apply on next launch.</p>
        <div className="space-y-3">
          {TOGGLES.filter((t) => !t.desktopOnly || isTauri).map((t) => {
            const on = settings[t.key] === "true";
            return (
              <label key={t.key} className="flex items-start gap-3 text-sm">
                <input type="checkbox" checked={on} onChange={(e) => toggle(t.key, e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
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
        <h2 className="mb-3 text-sm font-semibold">Reset</h2>
        {confirmReset ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">Reset all settings to defaults?</span>
            <button onClick={reset} className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white">Yes, reset</button>
            <button onClick={() => setConfirmReset(false)} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Cancel</button>
          </div>
        ) : (
          <button onClick={() => setConfirmReset(true)} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Reset all settings to defaults</button>
        )}
      </section>
    </div>
  );
}
