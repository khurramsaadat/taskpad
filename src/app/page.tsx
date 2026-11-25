"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { api, isTauri } from "@/lib/tauri";
import type { Item, ItemStatus } from "@/lib/types";
import { parseCapture } from "@/lib/priority";
import { STATUS_LABEL } from "@/lib/labels";
import { cardColor, cardRotation } from "@/lib/card-colors";
import { renderMarkdown } from "@/lib/markdown";
import { getSetting, setSetting } from "@/lib/settings";
import {
  undoStore, recordCreate, recordArchive,
} from "@/lib/undo";
import ItemDrawer from "@/components/ItemDrawer";
import Board from "@/components/Board";
import Today from "@/components/Today";
import Templates from "@/components/Templates";
import Settings from "@/components/Settings";
import CommandPalette, { type View } from "@/components/CommandPalette";

type Filter = "all" | "checklists" | "sketches";

export default function Home() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"wall" | "board" | "today" | "templates" | "settings">("wall");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Item | null>(null);
  const [newNoteId, setNewNoteId] = useState<number | null>(null);
  const [archived, setArchived] = useState<Item[]>([]);
  const [captureKind, setCaptureKind] = useState<"note" | "task" | null>(null);
  const [captureTitle, setCaptureTitle] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [markdownBody, setMarkdownBody] = useState(getSetting("markdownBody", "true") === "true");
  const [settingsVersion, setSettingsVersion] = useState(0);
  const [whatsNew, setWhatsNew] = useState(false);
  const [undoState, setUndoState] = useState({ canUndo: false, canRedo: false, lastLabel: "", redoLabel: "" });
  const [bodyModes, setBodyModes] = useState<Map<number, boolean>>(new Map());
  const [tags, setTags] = useState<import("@/lib/types").Tag[]>([]);
  const [uiScale, setUiScale] = useState(Number(getSetting("uiScale", "1")) || 1);

  const refresh = useCallback(async () => {
    try {
      const list = await api.items.list({ view: "wall" });
      setItems(list);
      const arc = await api.items.list({ view: "archive" });
      setArchived(arc);
      setTags(await api.tags.list());
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    refresh();
  }, [refresh]);

  async function doUndo() {
    const label = undoStore.lastLabel();
    await undoStore.undo();
    setToast(`Undid ${label ?? "last action"}`);
    await refresh();
  }

  async function doRedo() {
    const label = undoStore.redoLabel();
    await undoStore.redo();
    setToast(`Redid ${label ?? "last action"}`);
    await refresh();
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.tagName === "INPUT" || target.tagName === "TEXTAREA";
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) doRedo(); else doUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (!typing && e.key.toLowerCase() === "n" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        void newNote();
      } else if (!typing && e.key === "/") {
        e.preventDefault();
        setPaletteOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "=" || e.key === "+" || e.key === "-")) {
        e.preventDefault();
        setUiScale((prev) => {
          const next = Math.min(1.5, Math.max(0.8,
            Math.round((prev + (e.key === "-" ? -0.1 : 0.1)) * 10) / 10));
          setSetting("uiScale", String(next));
          setToast(`Zoom ${Math.round(next * 100)}%`);
          return next;
        });
      } else if ((e.ctrlKey || e.metaKey) && e.key === "0") {
        e.preventDefault();
        setSetting("uiScale", "1");
        setUiScale(1);
        setToast("Zoom 100%");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, captureKind, paletteOpen]);

  const filtered = useMemo(() => {
    let list = items;
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (i) => i.title.toLowerCase().includes(q) || i.body.toLowerCase().includes(q),
      );
    }
    switch (filter) {
      case "checklists":
        return list.filter((i) => i.checklistCount > 0);
      case "sketches":
        return list.filter((i) => !!i.drawing);
      default:
        return list;
    }
  }, [items, filter, search]);

  const archiveNudge = getSetting("archiveNudge", "true") === "true";
  const staleNotes = useMemo(() => {
    if (!archiveNudge) return [];
    const cutoff = Date.now() - 60 * 24 * 60 * 60 * 1000;
    return items.filter((i) => i.kind === "note" && i.createdAt < cutoff);
  }, [items, archiveNudge, settingsVersion]);

  function togglePreview(id: number) {
    setBodyModes((prev) => {
      const next = new Map(prev);
      next.set(id, !(next.get(id) ?? markdownBody));
      return next;
    });
  }

  function openCapture(kind?: "note" | "task") {
    const chosen = kind ?? (getSetting("captureDefault", "note") === "task" ? "task" : "note");
    setSetting("captureDefault", chosen);
    setCaptureTitle("");
    setCaptureKind(chosen);
  }

  async function newNote() {
    if (editing || captureKind || paletteOpen) return;
    try {
      const created = await api.items.create({ kind: "note", title: "", body: "" });
      recordCreate(created);
      setNewNoteId(created.id);
      await refresh();
      setEditing(created);
    } catch (e) {
      setToast(String(e));
    }
  }

  const parsedCapture = useMemo(() => parseCapture(captureTitle), [captureTitle]);

  async function submitCapture() {
    const p = parsedCapture;
    if (!p.title || !captureKind) return;
    const created = await api.items.create({
      kind: captureKind,
      title: p.title,
      body: "",
      status: captureKind === "task" ? "todo" : undefined,
      priority: p.priority,
      dueOn: p.dueOn ?? undefined,
      followUpOn: p.followUpOn ?? undefined,
      waitingOn: p.waitingOn ?? undefined,
    });
    if (created && p.tags.length > 0) {
      const ids: number[] = [];
      for (const name of p.tags) {
        const t = await api.tags.create(name);
        ids.push(t.id);
      }
      await api.tags.setForItem(created.id, ids);
    }
    if (created) recordCreate(created);
    setCaptureKind(null);
    setCaptureTitle("");
    await refresh();
  }

  async function checkUpdates() {
    if (!isTauri) {
      setToast("Updates are managed by the installed desktop app.");
      return;
    }
    try {
      const { check } = await import("@tauri-apps/plugin-updater");
      const u = await check();
      setToast(u ? `Update ${u.version} available — open Settings to install.` : "You're on the latest version.");
    } catch (e) {
      setToast(String(e));
    }
  }

  useEffect(() => {
    if (getSetting("dailyNotes", "false") !== "true" || items.length === 0) return;
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (items.some((i) => i.kind === "note" && i.title === today)) return;
    api.items.create({ kind: "note", title: today, body: "# " + today + "\n\n- " }).then((created) => {
      if (getSetting("openDailyNote", "false") === "true") setEditing(created);
      refresh();
    }).catch(() => {});
  }, [items, refresh]);

  useEffect(() => {
    if (!isTauri || getSetting("autoUpdateCheck", "true") !== "true") return;
    (async () => {
      try {
        const { check } = await import("@tauri-apps/plugin-updater");
        const u = await check();
        if (u) setToast(`Update ${u.version} available — open Settings to install.`);
      } catch {
        // offline or endpoint down — silent
      }
    })();
  }, []);

  useEffect(() => {
    if (getSetting("showWhatsNew", "true") !== "true") return;
    const seen = getSetting("whatsNewSeen", "");
    if (seen === "0.3.0") return;
    setWhatsNew(true);
    setSetting("whatsNewSeen", "0.3.0");
  }, []);

  useEffect(() => {
    undoStore.setEnabled(getSetting("undoEnabled", "true") === "true");
    const sync = () => setUndoState({
      canUndo: undoStore.canUndo(),
      canRedo: undoStore.canRedo(),
      lastLabel: undoStore.lastLabel() ?? "",
      redoLabel: undoStore.redoLabel() ?? "",
    });
    sync();
    const unsub = undoStore.subscribe(sync);
    return unsub;
  }, []);

  useEffect(() => {
    const update = () => {
      setMarkdownBody(getSetting("markdownBody", "true") === "true");
      undoStore.setEnabled(getSetting("undoEnabled", "true") === "true");
      setSettingsVersion((v) => v + 1);
    };
    window.addEventListener("storage", update);
    window.addEventListener("taskpad-settings", update);
    return () => {
      window.removeEventListener("storage", update);
      window.removeEventListener("taskpad-settings", update);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  async function createDailyNote() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const tomorrow = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const existing = items.find((i) => i.kind === "note" && i.title === tomorrow);
    if (existing) { setEditing(existing); return; }
    const created = await api.items.create({ kind: "note", title: tomorrow, body: `# ${tomorrow}\n\n- ` });
    recordCreate(created);
    setEditing(created);
    await refresh();
  }

  async function unarchive(item: Item) {
    const after = await api.items.update(item.id, { archived: false });
    recordArchive(item, after);
    await refresh();
  }

  return (
    <div className="flex h-screen flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-[var(--color-line)] px-5 py-3">
        <span className="flex items-center gap-2">
          <img src="/favicon-32x32.png" alt="" className="h-7 w-7 rounded-md" />
          <span className="text-lg font-bold tracking-tight">Taskpad</span>
        </span>
        <nav className="flex gap-1 rounded-lg bg-[var(--color-card)] p-1 text-sm">
          {(["wall", "board", "today", "templates", "settings"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`rounded-md px-3 py-1 capitalize transition ${
                view === v
                  ? "bg-[var(--color-paper)] font-semibold shadow-sm"
                  : "text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
              }`}
            >
              {v}
            </button>
          ))}
        </nav>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search…"
          className="ml-2 w-48 rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-1.5 text-sm outline-none focus:border-[var(--color-status-progress)]"
        />
        <div className="ml-auto flex gap-2">
          <button onClick={() => void newNote()} className="rounded-lg bg-[var(--color-ink)] px-3 py-1.5 text-sm font-medium text-[var(--color-paper)]">
            + Add
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-auto p-5" style={{ zoom: uiScale }}>
        {loading && <p className="text-[var(--color-muted)]">Loading…</p>}
        {error && <p className="rounded-lg bg-red-500/10 p-3 text-sm text-red-600">{error}</p>}

        {view === "wall" && (
          <>
            {staleNotes.length > 0 && (
              <div className="mb-4 rounded-lg border border-[var(--color-status-waiting)]/40 bg-[var(--color-status-waiting)]/10 p-3 text-sm">
                <strong>{staleNotes.length} note{staleNotes.length > 1 ? "s" : ""}</strong> untouched
                for over 60 days.{" "}
                <button
                  onClick={() => setFilter("all")}
                  className="underline"
                >
                  Review
                </button>
              </div>
            )}

            {(tags.some((t) => t.name.startsWith("@")) || tags.some((t) => t.name.startsWith("+"))) && (
              <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg bg-[var(--color-card)]/60 p-2 text-xs">
                {(["@", "+"] as const).map((prefix) => {
                  const group = tags.filter((t) => t.name.startsWith(prefix));
                  if (group.length === 0) return null;
                  return (
                    <div key={prefix} className="flex flex-wrap items-center gap-1">
                      <span className="font-bold uppercase tracking-wider text-[var(--color-muted)]">
                        {prefix === "@" ? "Contexts" : "Spaces"}
                      </span>
                      {group.map((t) => (
                        <button
                          key={t.id}
                          onClick={() => setSearch(t.name)}
                          className={`rounded-full border px-2 py-0.5 ${search === t.name ? "border-[var(--color-status-progress)]" : "border-[var(--color-line)]"}`}
                        >
                          {t.name}
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mb-4 flex flex-wrap gap-2">
              {(["all", "checklists", "sketches"] as Filter[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    filter === f
                      ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
                      : "bg-[var(--color-card)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                  }`}
                >
                  {f === "all" ? "All" : f === "checklists" ? "Checklists" : "Sketches"}
                  {f === "all" ? ` · ${items.length}` : ""}
                </button>
              ))}
            </div>

            {filtered.length === 0 && !loading && (
              <p className="text-[var(--color-muted)]">Nothing matches this filter.</p>
            )}

            <div className="columns-2 gap-3 md:columns-3 lg:columns-4 xl:columns-5 2xl:columns-6">
              {filtered.map((item) => (
                <article
                  key={item.id}
                  onDoubleClick={() => setEditing(item)}
                  className="sticky group mb-4 break-inside-avoid border border-black/10 p-4"
                  style={{ background: cardColor(item), transform: `rotate(${cardRotation(item)})` }}
                >
                  <div className="mb-2 flex items-start gap-2 text-black">
                    <span className="text-[10px] italic leading-tight">
                      {item.kind === "note" ? "Note" : STATUS_LABEL[item.status!]}
                    </span>
                    <div className="ml-auto flex items-center gap-2">
                      {item.checklistCount > 0 && <span className="text-[10px]">☑ {item.checklistCount}</span>}
                      <span className="text-[10px]" title={`Added ${new Date(item.createdAt).toLocaleString()}`}>
                        {new Date(item.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                      </span>
                      {item.body && (
                        <button onClick={() => togglePreview(item.id)} className="rounded px-1 text-[10px] opacity-60 transition hover:opacity-100 group-hover:opacity-100 focus:opacity-100" title="Toggle preview / raw body">
                          {(bodyModes.get(item.id) ?? markdownBody) ? "Aa" : "</>"}
                        </button>
                      )}
                    </div>
                  </div>
                  {item.body && ((bodyModes.get(item.id) ?? markdownBody) ? (
                    <div className="font-hand text-[15px] leading-relaxed text-black [&_p]:text-[15px] [&_li]:text-[15px] [&_div]:text-[15px] [&_a]:text-black" dangerouslySetInnerHTML={{ __html: renderMarkdown(item.body) }} />
                  ) : (
                    <p className="whitespace-pre-wrap font-hand text-[15px] leading-relaxed text-black">{item.body}</p>
                  ))}
                  {item.drawingThumb && (
                    <img
                      src={`data:image/webp;base64,${item.drawingThumb}`}
                      alt="sketch"
                      className="mt-2 w-full rounded-md border border-[var(--color-line)]"
                    />
                  )}
                  {item.stage && <p className="mt-1 text-xs italic text-black">stage: {item.stage}</p>}
                  {item.waitingOn && <p className="mt-1 text-xs text-black">waiting on {item.waitingOn}</p>}
                  {(item.dueOn || item.followUpOn) && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {item.dueOn && <span className="bg-black/10 px-1.5 py-0.5 text-[10px] text-black">due {item.dueOn}</span>}
                      {item.followUpOn && <span className="bg-black/10 px-1.5 py-0.5 text-[10px] text-black">follow up {item.followUpOn}</span>}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </>
        )}

        {view === "board" && (
          <Board items={items} onOpen={setEditing} onChanged={refresh} />
        )}

        {view === "today" && (
          <Today items={items} onOpen={setEditing} onChanged={refresh} onCreateDailyNote={createDailyNote} />
        )}

        {view === "templates" && <Templates onChanged={refresh} onOpenItem={setEditing} />}

        {view === "settings" && <Settings onChanged={refresh} />}

        {archived.length > 0 && (
          <details className="mt-6">
            <summary className="cursor-pointer text-sm text-[var(--color-muted)]">
              Archive ({archived.length})
            </summary>
            <div className="mt-2 space-y-2">
              {archived.map((item) => (
                <div key={item.id} className="flex items-center justify-between rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] p-3 text-sm">
                  <span>{item.title}</span>
                  <button onClick={() => unarchive(item)} className="text-xs text-[var(--color-status-progress)]">Restore</button>
                </div>
              ))}
            </div>
          </details>
        )}
      </main>

      {editing && (
        <ItemDrawer
          item={editing}
          isNew={newNoteId === editing.id}
          onClose={() => { setEditing(null); setNewNoteId(null); }}
          onSaved={() => { refresh(); }}
          scale={uiScale}
        />
      )}

      {captureKind && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--color-card)] p-5 shadow-2xl">
            <h2 className="mb-3 font-semibold">New {captureKind}</h2>
            <div className="mb-3 flex gap-2" aria-label="Card type">
              {(["note", "task"] as const).map((k) => (
                <button key={k}
                  onClick={() => { setCaptureKind(k); setSetting("captureDefault", k); }}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    captureKind === k
                      ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
                      : "bg-[var(--color-card)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                  }`}>
                  {k === "note" ? "Note" : "Task"}
                </button>
              ))}
            </div>
            <input
              autoFocus
              value={captureTitle}
              onChange={(e) => setCaptureTitle(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") submitCapture(); }}
              placeholder="e.g. laundry Friday @home"
              className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]"
            />
            {captureTitle.trim() && (
              <div className="mt-3 rounded-lg bg-[var(--color-paper)] p-2 text-xs">
                <div className="font-medium">{parsedCapture.title || "…"}</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {parsedCapture.dueOn && <span className="rounded bg-[var(--color-card)] px-1.5 py-0.5">due {parsedCapture.dueOn}</span>}
                  {parsedCapture.followUpOn && <span className="rounded bg-[var(--color-card)] px-1.5 py-0.5">check {parsedCapture.followUpOn}</span>}
                  {parsedCapture.waitingOn && <span className="rounded bg-[var(--color-card)] px-1.5 py-0.5">~{parsedCapture.waitingOn}</span>}
                  {parsedCapture.tags.map((t) => <span key={t} className="rounded bg-[var(--color-card)] px-1.5 py-0.5">{t}</span>)}
                </div>
              </div>
            )}
            <p className="mt-2 text-[10px] text-[var(--color-muted)]">
              @context · +project · #tag · ~waiting · Friday · +3d · due:today · check:tomorrow
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setCaptureKind(null)} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Cancel</button>
              <button onClick={submitCapture} disabled={!captureTitle.trim()} className="rounded-lg bg-[var(--color-ink)] px-3 py-1.5 text-sm font-medium text-[var(--color-paper)] disabled:opacity-50">Add</button>
            </div>
          </div>
        </div>
      )}

      {paletteOpen && (
        <CommandPalette
          items={items}
          onClose={() => setPaletteOpen(false)}
          onOpenItem={(item) => setEditing(item)}
          onNew={(kind) => openCapture(kind)}
          onSetView={(v) => setView(v as typeof view)}
          onCheckUpdates={checkUpdates}
        />
      )}

      {whatsNew && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--color-card)] p-5 shadow-2xl">
            <h2 className="mb-1 text-lg font-bold">What's new in 0.3.0</h2>
            <p className="mb-3 text-xs text-[var(--color-muted)]">Shown once. Turn this off in Settings → Features.</p>
            <ul className="mb-4 space-y-1 text-sm text-[var(--color-ink-soft)]">
              <li>• Command palette (Ctrl+K) and natural-language capture</li>
              <li>• Quick filters and natural-language capture</li>
              <li>• Daily notes and markdown-lite</li>
              <li>• Contexts (@) and spaces (+)</li>
            </ul>
            <button onClick={() => setWhatsNew(false)} className="w-full rounded-lg bg-[var(--color-ink)] px-3 py-2 text-sm font-medium text-[var(--color-paper)]">Got it</button>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-4 left-1/2 z-[80] flex -translate-x-1/2 items-center gap-3 rounded-lg bg-[var(--color-ink)] px-4 py-2 text-sm text-[var(--color-paper)] shadow-lg">
          <span>{toast}</span>
          {(undoState.canUndo || undoState.canRedo) && (
            <button
              onClick={() => { if (undoState.canUndo) doUndo(); else if (undoState.canRedo) doRedo(); }}
              className="rounded bg-[var(--color-paper)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink)]"
            >
              {undoState.canUndo ? "Undo" : "Redo"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}