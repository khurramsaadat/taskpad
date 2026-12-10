"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { api } from "@/lib/tauri";
import type { Item, ItemPatch } from "@/lib/types";
import DrawingEditor from "@/components/DrawingEditor";
import RichEditor from "@/components/RichEditor";
import { cardColor, CARD_PALETTE } from "@/lib/card-colors";
import { undoStore, recordEdit, recordDelete } from "@/lib/undo";

interface Props {
  item: Item;
  onClose: () => void;
  onSaved: () => void;
  scale?: number;
  isNew?: boolean;
}

type Rect = { x: number; y: number; w: number; h: number };
const RECT_KEY = "taskpad.editorRect";
const RECT_VERSION_KEY = "taskpad.editorRect.v2";

function defaultRect(): Rect {
  const vw = typeof window === "undefined" ? 1200 : window.innerWidth;
  const vh = typeof window === "undefined" ? 800 : window.innerHeight;
  const w = Math.min(900, vw - 40);
  const h = Math.min(680, Math.round(vh * 0.88));
  return { x: Math.round((vw - w) / 2), y: Math.round((vh - h) / 2), w, h };
}

function loadRect(): Rect {
  if (typeof window === "undefined") return defaultRect();
  // One-time migration: older saved rectangles were sized for the narrow editor.
  if (!window.localStorage.getItem(RECT_VERSION_KEY)) {
    try {
      window.localStorage.removeItem(RECT_KEY);
      window.localStorage.setItem(RECT_VERSION_KEY, "1");
    } catch { /* storage optional */ }
    return defaultRect();
  }
  try {
    const raw = window.localStorage.getItem(RECT_KEY);
    if (raw) {
      const r = JSON.parse(raw) as Rect;
      if ([r.x, r.y, r.w, r.h].every((n) => typeof n === "number" && Number.isFinite(n))) {
        const vw = window.innerWidth, vh = window.innerHeight;
        return {
          x: Math.min(Math.max(r.x, -r.w + 120), vw - 120),
          y: Math.min(Math.max(r.y, 0), vh - 80),
          w: Math.min(Math.max(r.w, 480), vw - 24),
          h: Math.min(Math.max(r.h, 420), vh - 24),
        };
      }
    }
  } catch { /* fall back to default */ }
  return defaultRect();
}

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function GripIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
      <path d="M14 5v9H5M14 14L9 9M14 9L9 14" />
    </svg>
  );
}

function MaximizeIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9.5 2H14v4.5M14 2L9 7M6.5 14H2V9.5M2 14l5-5" />
    </svg>
  );
}

function RestoreIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 2v4H2M2 6l4-4M10 14v-4h4M14 10l-4 4" />
    </svg>
  );
}

// A lifted sticky note you can move and resize. Esc / outside click discard;
// only Save writes. Position and size are remembered between sessions.
export default function ItemDrawer({ item, onClose, onSaved, scale = 1, isNew = false }: Props) {
  const [body, setBody] = useState(item.body);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<"edit" | "draw">("edit");
  const [drawing, setDrawing] = useState<string | null>(item.drawing);
  const [drawingDirty, setDrawingDirty] = useState(false);
  const [color, setColor] = useState<string | null>(item.color ?? null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [rect, setRect] = useState<Rect>(loadRect);
  const [dragging, setDragging] = useState(false);
  const [drawMaximized, setDrawMaximized] = useState(false);

  const panelRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ sx: number; sy: number; x: number; y: number } | null>(null);
  const resizeRef = useRef<{ sx: number; sy: number; w: number; h: number } | null>(null);
  const initialRef = useRef(item.body);
  const bodyHtmlRef = useRef<string | null>(item.bodyHtml);
  const htmlDirtyRef = useRef(false);
  const initialColorRef = useRef(item.color ?? null);
  const colorDirty = color !== initialColorRef.current;
  const pendingDrawing = useRef<{ json: string; thumb: string } | null>(null);
  const flushDrawing = useRef<() => void>(() => {});
  const getDrawing = useRef<() => { json: string; thumb: string } | null>(null);
  const registerFlush = useCallback((fn: () => void) => { flushDrawing.current = fn; }, []);
  const registerGet = useCallback((fn: () => { json: string; thumb: string }) => { getDrawing.current = fn; }, []);

  useEffect(() => {
    setDirty(body !== initialRef.current);
  }, [body]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const target = e.target as HTMLElement | null;
      // Let nested fields (sketch text, font inputs) handle their own Escape.
      if (target?.closest("input, textarea, select")) return;
      if (confirmDelete) {
        e.preventDefault();
        e.stopPropagation();
        setConfirmDelete(false);
        return;
      }
      // Leave Escape to overlays outside this panel (command palette).
      const panel = panelRef.current;
      if (panel && target && target !== document.body && !panel.contains(target)) return;
      e.preventDefault();
      e.stopPropagation();
      // Escape while writing should step out of the text, not throw the draft away.
      if (target?.closest("[contenteditable='true']")) {
        (document.activeElement as HTMLElement | null)?.blur();
        return;
      }
      if (drawMaximized) setDrawMaximized(false);
      else void discard();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [confirmDelete, drawMaximized, discard]);

  useEffect(() => () => { document.body.style.userSelect = ""; }, []);

  useEffect(() => {
    try { window.localStorage.setItem(RECT_KEY, JSON.stringify(rect)); } catch { /* storage optional */ }
  }, [rect]);

  function startDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (drawMaximized || e.button !== 0 || resizeRef.current) return;
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, button, select, canvas, [contenteditable='true'], [data-no-drag]")) return;
    dragRef.current = { sx: e.clientX, sy: e.clientY, x: rect.x, y: rect.y };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    document.body.style.userSelect = "none";
  }

  function startResize(e: React.PointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    if (drawMaximized || e.button !== 0) return;
    resizeRef.current = { sx: e.clientX, sy: e.clientY, w: rect.w, h: rect.h };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    document.body.style.userSelect = "none";
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const vw = window.innerWidth, vh = window.innerHeight;
    if (dragRef.current) {
      const d = dragRef.current;
      setRect((r) => ({
        ...r,
        x: clamp(d.x + e.clientX - d.sx, -r.w + 140, vw - 140),
        y: clamp(d.y + e.clientY - d.sy, 0, vh - 72),
      }));
    } else if (resizeRef.current) {
      const r = resizeRef.current;
      setRect((cur) => ({
        ...cur,
        w: clamp(r.w + e.clientX - r.sx, 480, vw - cur.x - 16),
        h: clamp(r.h + e.clientY - r.sy, 420, vh - cur.y - 16),
      }));
    }
  }

  function clearDragState() {
    dragRef.current = null;
    resizeRef.current = null;
    setDragging(false);
    document.body.style.userSelect = "";
  }

  function endPointer(e: React.PointerEvent<HTMLDivElement>) {
    if (dragRef.current || resizeRef.current) {
      clearDragState();
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    }
  }

  async function discard() {
    clearDragState();
    // A new note exists in the DB the moment it is opened; discarding always
    // abandons it, whatever the user typed in the editor.
    if (isNew) {
      try {
        await api.items.delete(item.id);
        undoStore.dropLast("create");
        onSaved();
      } catch { /* already deleted */ }
    }
    onClose();
  }

  async function save() {
    setSaving(true);
    try {
      const patch: ItemPatch = { body };
      if (!item.title.trim()) {
        patch.title = body.trim().split("\n")[0].trim().slice(0, 60) || "Untitled note";
      }
      if (colorDirty) patch.color = color || "";
      if (htmlDirtyRef.current) patch.bodyHtml = bodyHtmlRef.current || "";
      flushDrawing.current();
      const current = getDrawing.current?.();
      if (current) pendingDrawing.current = current;
      await api.items.update(item.id, patch);
      const pending = pendingDrawing.current;
      if (pending) {
        let empty = true;
        try { empty = (JSON.parse(pending.json).objects || []).length === 0; } catch { /* keep drawing */ }
        if (empty) await api.drawings.clear(item.id);
        else await api.drawings.save(item.id, pending.json, pending.thumb);
      }
      const fresh = await api.items.get(item.id);
      recordEdit(item, fresh);
      initialRef.current = body;
      htmlDirtyRef.current = false;
      setDirty(false);
      setDrawingDirty(false);
      pendingDrawing.current = null;
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function doDelete() {
    clearDragState();
    const [checks, tags] = await Promise.all([
      api.checklists.list(item.id), api.tags.forItem(item.id),
    ]);
    recordDelete(item, checks, tags);
    await api.items.delete(item.id);
    setConfirmDelete(false);
    onClose();
    onSaved();
  }

  return (
    <>
      <div
        className="note-veil fixed inset-0 z-50 bg-[rgba(26,22,16,0.55)] backdrop-blur-[3px]"
        onMouseDown={(e) => { if (e.target === e.currentTarget) void discard(); }}
      >
        <div
          ref={panelRef}
          className={`note-panel absolute ${dragging ? "cursor-grabbing" : ""}`}
          style={{
            background: color ?? cardColor(item),
            ["--card-tint" as string]: color ?? cardColor(item),
            zoom: drawMaximized ? 1 : scale,
            ...(drawMaximized
              ? { position: "fixed" as const, left: 0, top: 0, width: "100vw", height: "100vh" }
              : { left: rect.x, top: rect.y, width: rect.w, height: rect.h }),
          }}
          onPointerDown={startDrag}
          onPointerMove={onPointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
        >
          <div className="flex h-full flex-col text-black">
            <header className={`flex shrink-0 items-center gap-6 ${drawMaximized ? "px-6 pb-3 pt-4" : `px-10 pb-5 pt-8 ${dragging ? "" : "cursor-grab"}`}`}>
              {!drawMaximized && (
                <>
                  <span className="select-none font-hand text-[13px] italic tracking-wide text-black/50">
                    {item.kind === "note" ? "note" : item.status ?? "task"}
                  </span>
                  <nav className="flex items-center gap-1" aria-label="Editor sections">
                    {(["edit", "draw"] as const).map((t) => (
                      <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? "page" : undefined}
                        className={`note-tab relative px-2.5 py-1 text-[12px] capitalize tracking-wide transition-colors ${tab === t ? "text-black" : "text-black/45 hover:text-black/75"}`}>
                        {t}
                      </button>
                    ))}
                  </nav>
                </>
              )}
              {tab === "draw" && drawMaximized && (
                <button onClick={() => { setDrawMaximized(false); setTab("edit"); }}
                  title="Back to card" aria-label="Back to card"
                  className="rounded-full px-3 py-1.5 text-[11px] text-black/60 transition hover:bg-black/[0.07] hover:text-black">
                  ← Edit
                </button>
              )}
              {tab === "draw" && (
                <button onClick={() => setDrawMaximized((v) => !v)}
                  title={drawMaximized ? "Restore note size" : "Maximize drawing"}
                  aria-label={drawMaximized ? "Restore note size" : "Maximize drawing"}
                  className="ml-auto flex h-8 w-8 items-center justify-center rounded-full text-black/45 transition hover:bg-black/[0.07] hover:text-black">
                  {drawMaximized ? <RestoreIcon /> : <MaximizeIcon />}
                </button>
              )}
              <button onClick={() => void discard()} title="Close without saving" aria-label="Close without saving"
                className={`flex h-8 w-8 items-center justify-center rounded-full text-black/45 transition hover:bg-black/[0.07] hover:text-black ${tab === "draw" ? "" : "ml-auto"}`}>
                <CloseIcon />
              </button>
            </header>

            {tab === "edit" && (
              <div className="flex min-h-0 flex-1 flex-col px-10 pb-7">
                <RichEditor initialHtml={item.bodyHtml} initialPlain={item.body}
                  autoFocus={isNew}
                  onChange={(html, plain) => {
                    bodyHtmlRef.current = html;
                    htmlDirtyRef.current = true;
                    setBody(plain);
                    setDirty(true);
                  }} />
              </div>
            )}

            {tab === "draw" && (
              <div className="flex min-h-0 flex-1 flex-col px-10 pb-7">
                <DrawingEditor embedded itemTitle={item.title} initial={drawing}
                  registerFlush={registerFlush} registerGet={registerGet}
                  onDrawingChange={(json, thumb) => {
                    pendingDrawing.current = { json, thumb };
                    setDrawing(json);
                    setDrawingDirty(true);
                  }} />
              </div>
            )}

            {!drawMaximized && (
              <footer className="flex shrink-0 flex-wrap items-center gap-4 border-t border-black/10 px-10 py-4">
                <div className="flex items-center gap-4 text-[12px] text-black/55">
                  <button onClick={() => setConfirmDelete(true)} className="group flex items-center gap-1.5 transition hover:text-red-700" aria-label="Delete card" title="Delete card">
                    <TrashIcon /><span className="pointer-events-none max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-200 group-hover:max-w-[60px] group-hover:opacity-100">Delete</span>
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-black/45">Colour</span>
                  {CARD_PALETTE.map((c) => (
                    <button key={c} onClick={() => setColor(c)} title="Set card colour" aria-label={`Set card colour ${c}`}
                      className={`h-5 w-5 rounded-full border-2 transition ${(color ?? cardColor(item)) === c ? "border-black/70" : "border-transparent"}`}
                      style={{ background: c }} />
                  ))}
                </div>
                <div className="ml-auto flex items-center gap-4">
                  <span className="text-[11px] text-black/45">{dirty || drawingDirty || colorDirty ? "Unsaved changes" : "Saved"}</span>
                  <button onClick={() => void discard()} className="rounded-full px-3 py-2 text-[12px] text-black/60 transition hover:bg-black/[0.06] hover:text-black">Discard</button>
                  <button onClick={save} disabled={saving}
                    className="rounded-full bg-[var(--color-ink)] px-6 py-2 text-[12px] font-medium text-[var(--color-paper)] shadow-[0_2px_6px_rgba(0,0,0,0.18)] transition hover:brightness-110 disabled:opacity-50">
                    {saving ? "Saving…" : "Save"}
                  </button>
                </div>
              </footer>
            )}
          </div>

          {!drawMaximized && (
            <div data-no-drag onPointerDown={startResize} onPointerMove={onPointerMove} onPointerUp={endPointer} onPointerCancel={endPointer}
              title="Drag to resize" aria-label="Drag to resize"
              style={{ position: "absolute", right: 0, bottom: 0 }}
              className="flex h-7 w-7 cursor-nwse-resize items-end justify-end p-1 text-black/40 transition hover:text-black/80">
              <GripIcon />
            </div>
          )}
        </div>
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(26,22,16,0.5)] p-5 backdrop-blur-[2px]"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setConfirmDelete(false); }}>
          <div className="w-full max-w-sm bg-[var(--color-card)] p-7 shadow-2xl">
            <h2 className="mb-2 text-lg font-semibold">Delete this card?</h2>
            <p className="mb-5 text-sm text-[var(--color-ink-soft)]">“{item.title}” will be removed permanently.</p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setConfirmDelete(false)} className="rounded-full border border-[var(--color-line)] px-4 py-2 text-sm">Cancel</button>
              <button onClick={doDelete} className="rounded-full bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700">Delete</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
