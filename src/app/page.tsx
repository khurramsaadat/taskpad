"use client";

import { useEffect, useReducer, useRef, useState, useCallback } from "react";
import { api, isTauri } from "@/lib/tauri";
import type { Item } from "@/lib/types";
import type { ParsedCapture } from "@/lib/priority";
import { getSetting, setSetting } from "@/lib/settings";
import { undoStore, recordCreate, recordArchive } from "@/lib/undo";
import { appReducer, createInitialState, type View } from "@/hooks/useAppReducer";

import ErrorBoundary from "@/components/ErrorBoundary";
import Header from "@/components/Header";
import Wall from "@/components/Wall";
import Board from "@/components/Board";
import Today from "@/components/Today";
import Templates from "@/components/Templates";
import Settings from "@/components/Settings";
import ItemDrawer from "@/components/ItemDrawer";
import CommandPalette from "@/components/CommandPalette";
import CaptureModal from "@/components/CaptureModal";
import Toast, { type UndoSnapshot } from "@/components/Toast";
import WhatsNew from "@/components/WhatsNew";
import ArchiveList from "@/components/ArchiveList";
import pkg from "../../package.json";

export default function Home() {
  const [state, dispatch] = useReducer(appReducer, undefined, createInitialState);
  const {
    items, archived, tags, loading, error, view, filter, search,
    editing, newNoteId, captureKind, paletteOpen, toast, whatsNew, uiScale,
  } = state;

  const [undoState, setUndoState] = useState<UndoSnapshot>(
    { canUndo: false, canRedo: false, lastLabel: "", redoLabel: "" },
  );

  const stateRef = useRef(state);
  const actionsRef = useRef<{ doUndo: () => Promise<void>; doRedo: () => Promise<void>; newNote: () => Promise<void> }>(null!);

  // Sync refs after every render so event handlers always read latest values
  useEffect(() => { stateRef.current = state; });
  useEffect(() => { actionsRef.current = { doUndo, doRedo, newNote }; });

  // Hydrate client-only settings after mount (avoids SSG/hydration mismatch)
  useEffect(() => {
    const saved = Number(getSetting("uiScale", "1")) || 1;
    if (saved !== 1) dispatch({ type: "SET_SCALE", scale: saved });
  }, []);

  // ---- Data fetching ----

  const refresh = useCallback(async () => {
    try {
      const [list, arc, tagList] = await Promise.all([
        api.items.list({ view: "wall" }),
        api.items.list({ view: "archive" }),
        api.tags.list(),
      ]);
      dispatch({ type: "SET_DATA", items: list, archived: arc, tags: tagList });
    } catch (e) {
      dispatch({ type: "SET_ERROR", error: String(e) });
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  // ---- Undo / Redo ----

  const doUndo = useCallback(async () => {
    const label = undoStore.lastLabel();
    await undoStore.undo();
    dispatch({ type: "TOAST", message: `Undid ${label ?? "last action"}` });
    await refresh();
  }, [refresh]);

  const doRedo = useCallback(async () => {
    const label = undoStore.redoLabel();
    await undoStore.redo();
    dispatch({ type: "TOAST", message: `Redid ${label ?? "last action"}` });
    await refresh();
  }, [refresh]);

  const newNote = useCallback(async () => {
    const s = stateRef.current;
    if (s.editing || s.captureKind || s.paletteOpen) return;
    try {
      const created = await api.items.create({ kind: "note", title: "", body: "" });
      recordCreate(created);
      dispatch({ type: "EDIT_ITEM", item: created, newNoteId: created.id });
      await refresh();
    } catch (e) {
      dispatch({ type: "TOAST", message: String(e) });
    }
  }, [refresh]);

  // ---- Keyboard shortcuts ----

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const target = e.target as HTMLElement | null;
      const typing = !!target && (
        target.isContentEditable ||
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        !!target.closest("[contenteditable='true']")
      );

      if (!typing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) void actionsRef.current.doRedo();
        else void actionsRef.current.doUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        dispatch({ type: "TOGGLE_PALETTE" });
      } else if (!typing && e.key.toLowerCase() === "n" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        void actionsRef.current.newNote();
      } else if (!typing && e.key === "/") {
        e.preventDefault();
        dispatch({ type: "SET_PALETTE", open: true });
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "=" || e.key === "+" || e.key === "-")) {
        e.preventDefault();
        const prev = stateRef.current.uiScale;
        const next = Math.min(1.5, Math.max(0.8,
          Math.round((prev + (e.key === "-" ? -0.1 : 0.1)) * 10) / 10));
        setSetting("uiScale", String(next));
        dispatch({ type: "SET_SCALE", scale: next });
        dispatch({ type: "TOAST", message: `Zoom ${Math.round(next * 100)}%` });
      } else if ((e.ctrlKey || e.metaKey) && e.key === "0") {
        e.preventDefault();
        setSetting("uiScale", "1");
        dispatch({ type: "SET_SCALE", scale: 1 });
        dispatch({ type: "TOAST", message: "Zoom 100%" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---- Daily notes ----

  useEffect(() => {
    if (getSetting("dailyNotes", "false") !== "true" || items.length === 0) return;
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (items.some((i) => i.kind === "note" && i.title === today)) return;
    api.items.create({ kind: "note", title: today, body: "# " + today + "\n\n- " }).then((created) => {
      if (getSetting("openDailyNote", "false") === "true") dispatch({ type: "EDIT_ITEM", item: created });
      refresh();
    }).catch(() => {});
  }, [items, refresh]);

  // ---- Auto update check ----

  useEffect(() => {
    if (!isTauri || getSetting("autoUpdateCheck", "true") !== "true") return;
    (async () => {
      try {
        const { check } = await import("@tauri-apps/plugin-updater");
        const u = await check();
        if (u) dispatch({ type: "TOAST", message: `Update ${u.version} available — open Settings to install.` });
      } catch { /* offline or endpoint down */ }
    })();
  }, []);

  // ---- What's new ----

  useEffect(() => {
    if (getSetting("showWhatsNew", "true") !== "true") return;
    const seen = getSetting("whatsNewSeen", "");
    if (seen === pkg.version) return;
    dispatch({ type: "SHOW_WHATS_NEW", show: true });
    setSetting("whatsNewSeen", pkg.version);
  }, []);

  // ---- Undo store subscription ----

  useEffect(() => {
    undoStore.setEnabled(getSetting("undoEnabled", "true") === "true");
    const sync = () => setUndoState({
      canUndo: undoStore.canUndo(),
      canRedo: undoStore.canRedo(),
      lastLabel: undoStore.lastLabel() ?? "",
      redoLabel: undoStore.redoLabel() ?? "",
    });
    sync();
    return undoStore.subscribe(sync);
  }, []);

  // ---- Settings listener ----

  useEffect(() => {
    const update = () => {
      undoStore.setEnabled(getSetting("undoEnabled", "true") === "true");
      dispatch({ type: "BUMP_SETTINGS" });
    };
    window.addEventListener("storage", update);
    window.addEventListener("taskpad-settings", update);
    return () => {
      window.removeEventListener("storage", update);
      window.removeEventListener("taskpad-settings", update);
    };
  }, []);

  // ---- Toast auto-dismiss ----

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => dispatch({ type: "TOAST", message: null }), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // ---- Actions ----

  function openCapture(kind?: "note" | "task") {
    const chosen = kind ?? (getSetting("captureDefault", "note") === "task" ? "task" : "note");
    setSetting("captureDefault", chosen);
    dispatch({ type: "OPEN_CAPTURE", kind: chosen });
  }

  async function submitCapture(parsed: ParsedCapture, kind: "note" | "task") {
    if (!parsed.title) return;
    const created = await api.items.create({
      kind,
      title: parsed.title,
      body: "",
      status: kind === "task" ? "todo" : undefined,
      priority: parsed.priority,
      dueOn: parsed.dueOn ?? undefined,
      followUpOn: parsed.followUpOn ?? undefined,
      waitingOn: parsed.waitingOn ?? undefined,
    });
    if (created && parsed.tags.length > 0) {
      const ids: number[] = [];
      for (const name of parsed.tags) {
        const t = await api.tags.create(name);
        ids.push(t.id);
      }
      await api.tags.setForItem(created.id, ids);
    }
    if (created) recordCreate(created);
    dispatch({ type: "CLOSE_CAPTURE" });
    await refresh();
  }

  async function checkUpdates() {
    if (!isTauri) {
      dispatch({ type: "TOAST", message: "Updates are managed by the installed desktop app." });
      return;
    }
    try {
      const { check } = await import("@tauri-apps/plugin-updater");
      const u = await check();
      dispatch({ type: "TOAST", message: u ? `Update ${u.version} available — open Settings to install.` : "You're on the latest version." });
    } catch (e) {
      dispatch({ type: "TOAST", message: String(e) });
    }
  }

  async function createDailyNote() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const tomorrow = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const existing = items.find((i) => i.kind === "note" && i.title === tomorrow);
    if (existing) { dispatch({ type: "EDIT_ITEM", item: existing }); return; }
    const created = await api.items.create({ kind: "note", title: tomorrow, body: `# ${tomorrow}\n\n- ` });
    recordCreate(created);
    dispatch({ type: "EDIT_ITEM", item: created });
    await refresh();
  }

  async function unarchive(item: Item) {
    const after = await api.items.update(item.id, { archived: false });
    recordArchive(item, after);
    await refresh();
  }

  const archiveNudge = getSetting("archiveNudge", "true") === "true";

  return (
    <div className="flex h-screen flex-col">
      <Header
        view={view}
        search={search}
        onViewChange={(v) => dispatch({ type: "SET_VIEW", view: v })}
        onSearchChange={(s) => dispatch({ type: "SET_SEARCH", search: s })}
        onNewNote={() => void newNote()}
      />

      <ErrorBoundary>
        <main className="flex-1 overflow-auto p-5" style={{ zoom: uiScale }}>
          {loading && <p className="text-[var(--color-muted)]">Loading…</p>}
          {error && <p className="rounded-lg bg-red-500/10 p-3 text-sm text-red-600">{error}</p>}

          {view === "wall" && (
            <Wall
              items={items}
              tags={tags}
              search={search}
              filter={filter}
              archiveNudge={archiveNudge}
              onFilterChange={(f) => dispatch({ type: "SET_FILTER", filter: f })}
              onSearchChange={(s) => dispatch({ type: "SET_SEARCH", search: s })}
              onEdit={(item) => dispatch({ type: "EDIT_ITEM", item })}
              onRefresh={refresh}
            />
          )}

          {view === "board" && (
            <Board items={items} onOpen={(item) => dispatch({ type: "EDIT_ITEM", item })} onChanged={refresh} />
          )}

          {view === "today" && (
            <Today items={items} onOpen={(item) => dispatch({ type: "EDIT_ITEM", item })} onChanged={refresh} onCreateDailyNote={createDailyNote} />
          )}

          {view === "templates" && <Templates onChanged={refresh} onOpenItem={(item) => dispatch({ type: "EDIT_ITEM", item })} />}

          {view === "settings" && <Settings onChanged={refresh} />}

          <ArchiveList items={archived} onUnarchive={unarchive} />
        </main>
      </ErrorBoundary>

      {editing && (
        <ItemDrawer
          key={editing.id}
          item={editing}
          isNew={newNoteId === editing.id}
          onClose={() => dispatch({ type: "EDIT_ITEM", item: null })}
          onSaved={refresh}
          scale={uiScale}
        />
      )}

      {captureKind && (
        <CaptureModal
          initialKind={captureKind}
          onClose={() => dispatch({ type: "CLOSE_CAPTURE" })}
          onSubmit={submitCapture}
        />
      )}

      {paletteOpen && (
        <CommandPalette
          items={items}
          onClose={() => dispatch({ type: "SET_PALETTE", open: false })}
          onOpenItem={(item) => dispatch({ type: "EDIT_ITEM", item })}
          onNew={(kind) => openCapture(kind)}
          onSetView={(v) => dispatch({ type: "SET_VIEW", view: v as View })}
          onCheckUpdates={checkUpdates}
        />
      )}

      {whatsNew && <WhatsNew version={pkg.version} onClose={() => dispatch({ type: "SHOW_WHATS_NEW", show: false })} />}

      {toast && (
        <Toast
          message={toast}
          undoState={undoState}
          onUndoRedo={() => { if (undoState.canUndo) void doUndo(); else if (undoState.canRedo) void doRedo(); }}
        />
      )}
    </div>
  );
}
