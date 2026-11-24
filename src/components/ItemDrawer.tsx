"use client";

import { useEffect, useState, useRef } from "react";
import { api } from "@/lib/tauri";
import type { Item, ItemEvent } from "@/lib/types";
import DrawingEditor from "@/components/DrawingEditor";
import { PRIORITY_LABEL, PRIORITY_COLOR, parsePriority, type Priority } from "@/lib/priority";
import { cardColor } from "@/lib/card-colors";
import { recordEdit, recordDelete, recordArchive, applyItemState } from "@/lib/undo";

interface Props {
  item: Item;
  onClose: () => void;
  onSaved: () => void;
  scale?: number;
}

type Rect = { x: number; y: number; w: number; h: number };
const RECT_KEY = "taskpad.editorRect";

function defaultRect(): Rect {
  const vw = typeof window === "undefined" ? 1200 : window.innerWidth;
  const vh = typeof window === "undefined" ? 800 : window.innerHeight;
  const w = Math.min(768, vw - 40);
  const h = Math.min(680, Math.round(vh * 0.88));
  return { x: Math.round((vw - w) / 2), y: Math.round((vh - h) / 2), w, h };
}

function loadRect(): Rect {
  if (typeof window === "undefined") return defaultRect();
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

// A lifted sticky note you can move and resize. Esc / outside click discard;
// only Save writes. Position and size are remembered between sessions.
export default function ItemDrawer({ item, onClose, onSaved, scale = 1 }: Props) {
  const [body, setBody] = useState(item.body);
  const [priority, setPriority] = useState<Priority>(parsePriority(item.priority));
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<"edit" | "draw" | "history">("edit");
  const [history, setHistory] = useState<ItemEvent[]>([]);
  const [drawing, setDrawing] = useState<string | null>(item.drawing);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [rect, setRect] = useState<Rect>(loadRect);
  const [dragging, setDragging] = useState(false);

  const panelRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ sx: number; sy: number; x: number; y: number } | null>(null);
  const resizeRef = useRef<{ sx: number; sy: number; w: number; h: number } | null>(null);
  const initialRef = useRef({ body: item.body, priority: parsePriority(item.priority) });

  useEffect(() => {
    let alive = true;
    api.items.events(item.id)
      .then((events) => { if (alive) setHistory(Array.isArray(events) ? events : []); })
      .catch(() => { /* history is optional */ });
    return () => { alive = false; };
  }, [item.id]);

  useEffect(() => {
    setDirty(body !== initialRef.current.body || priority !== initialRef.current.priority);
  }, [body, priority]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  useEffect(() => {
    try { window.localStorage.setItem(RECT_KEY, JSON.stringify(rect)); } catch { /* storage optional */ }
  }, [rect]);

  function startDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || resizeRef.current) return;
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, button, select, canvas, [contenteditable='true'], [data-no-drag]")) return;
    dragRef.current = { sx: e.clientX, sy: e.clientY, x: rect.x, y: rect.y };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    document.body.style.userSelect = "none";
  }

  function startResize(e: React.PointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    if (e.button !== 0) return;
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

  function endPointer(e: React.PointerEvent<HTMLDivElement>) {
    if (dragRef.current || resizeRef.current) {
      dragRef.current = null;
      resizeRef.current = null;
      setDragging(false);
      document.body.style.userSelect = "";
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    }
  }

  async function save() {
    setSaving(true);
    try {
      await api.items.update(item.id, { body, priority });
      const fresh = await api.items.get(item.id);
      recordEdit(item, fresh);
      initialRef.current = { body, priority };
      setDirty(false);
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function archive() {
    const after = await api.items.archive(item.id);
    recordArchive(item, after);
    onClose();
    onSaved();
  }

  async function doDelete() {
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
        onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      >
        <div
          ref={panelRef}
          className={`note-panel absolute ${dragging ? "cursor-grabbing" : ""}`}
          style={{ background: cardColor(item), zoom: scale, left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
          onPointerDown={startDrag}
          onPointerMove={onPointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
        >
          <div className="flex h-full flex-col text-black">
            <header className={`flex shrink-0 items-center gap-6 px-10 pb-5 pt-8 ${dragging ? "" : "cursor-grab"}`}>
              <span className="select-none font-hand text-[13px] italic tracking-wide text-black/50">
                {item.kind === "note" ? "note" : item.status ?? "task"}
              </span>
              <nav className="flex items-center gap-1" aria-label="Editor sections">
                {(["edit", "draw", "history"] as const).map((t) => (
                  <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? "page" : undefined}
                    className={`note-tab relative px-2.5 py-1 text-[12px] capitalize tracking-wide transition-colors ${tab === t ? "text-black" : "text-black/45 hover:text-black/75"}`}>
                    {t}
                  </button>
                ))}
              </nav>
              <button onClick={onClose} title="Close without saving" aria-label="Close without saving"
                className="ml-auto flex h-8 w-8 items-center justify-center rounded-full text-black/45 transition hover:bg-black/[0.07] hover:text-black">
                <CloseIcon />
              </button>
            </header>

            {tab === "edit" && (
              <div className="flex min-h-0 flex-1 flex-col px-10 pb-7">
                <div className="note-writing relative min-h-0 flex-1 overflow-hidden">
                  <textarea value={body} onChange={(e) => setBody(e.target.value)} autoFocus
                    aria-label="Note body" placeholder="Write anything…"
                    className="note-scroll absolute inset-0 h-full w-full resize-none bg-transparent px-7 py-[18px] font-hand text-[22px] leading-[38px] text-black outline-none placeholder:text-black/30" />
                </div>
                <div className="mt-7 flex shrink-0 flex-wrap items-center gap-3">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-black/45">Priority</span>
                  <div className="flex flex-wrap gap-2">
                    {([0, 1, 2, 3] as Priority[]).map((p) => (
                      <button key={p} onClick={() => setPriority(p)} title={PRIORITY_LABEL[p]} aria-pressed={priority === p}
                        className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-[12px] transition ${priority === p ? "bg-black/[0.13] font-medium text-black shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]" : "bg-black/[0.035] text-black/60 hover:bg-black/[0.07]"}`}>
                        <span className="h-2 w-2 rounded-full" style={{ background: PRIORITY_COLOR[p] }} />
                        {PRIORITY_LABEL[p]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === "draw" && (
              <div className="flex min-h-0 flex-1 flex-col px-10 pb-7">
                <DrawingEditor embedded itemTitle={item.title} initial={drawing} onClose={() => setTab("edit")}
                  onSaved={(json, thumb) => {
                    setDrawing(json);
                    api.drawings.save(item.id, json, thumb).then(() => onSaved()).catch(() => {});
                  }} />
              </div>
            )}

            {tab === "history" && (
              <div className="note-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto px-10 pb-7">
                <p className="mb-4 font-hand text-[15px] italic text-black/55">Every change is kept. Restore an earlier body any time.</p>
                {history.length === 0 && <p className="font-hand text-[16px] text-black/45">Nothing recorded yet.</p>}
                {history.map((e) => (
                  <div key={e.id} className="rounded-sm bg-black/[0.045] px-4 py-3 transition hover:bg-black/[0.07]">
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-black/55">{e.kind}</span>
                      <span className="text-[10px] text-black/40">{new Date(e.at).toLocaleString()}</span>
                    </div>
                    {(e.fromValue || e.toValue) && <p className="mt-1.5 text-[12px] text-black/70">{e.fromValue ?? "—"} → {e.toValue ?? "—"}</p>}
                    {e.body && <p className="mt-1.5 line-clamp-2 whitespace-pre-wrap font-hand text-[15px] leading-snug text-black/75">{e.body.slice(0, 200)}</p>}
                    {e.kind === "note" && e.body && (
                      <button onClick={async () => {
                        try {
                          const snapshot = JSON.parse(e.body!) as Item;
                          const current = await api.items.get(item.id);
                          await applyItemState(snapshot);
                          recordEdit(current, snapshot);
                          onSaved();
                          setTab("edit");
                        } catch { /* ignore malformed snapshots */ }
                      }} className="mt-3 rounded-full bg-black/[0.09] px-3 py-1 text-[11px] text-black/70 transition hover:bg-black/[0.15] hover:text-black">
                        Restore this version
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <footer className="flex shrink-0 flex-wrap items-center gap-4 border-t border-black/10 px-10 py-4">
              <div className="flex items-center gap-4 text-[12px] text-black/55">
                <button onClick={archive} className="transition hover:text-black">Archive</button>
                <button onClick={() => setConfirmDelete(true)} className="group flex items-center gap-1.5 transition hover:text-red-700" aria-label="Delete card" title="Delete card">
                  <TrashIcon /><span className="pointer-events-none max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-200 group-hover:max-w-[60px] group-hover:opacity-100">Delete</span>
                </button>
              </div>
              <div className="ml-auto flex items-center gap-4">
                <span className="text-[11px] text-black/45">{dirty ? "Unsaved changes" : "Saved"}</span>
                <button onClick={onClose} className="rounded-full px-3 py-2 text-[12px] text-black/60 transition hover:bg-black/[0.06] hover:text-black">Discard</button>
                <button onClick={save} disabled={saving}
                  className="rounded-full bg-[var(--color-ink)] px-6 py-2 text-[12px] font-medium text-[var(--color-paper)] shadow-[0_2px_6px_rgba(0,0,0,0.18)] transition hover:brightness-110 disabled:opacity-50">
                  {saving ? "Saving…" : "Save"}
                </button>
              </div>
            </footer>
          </div>

          <div data-no-drag onPointerDown={startResize} onPointerMove={onPointerMove} onPointerUp={endPointer} onPointerCancel={endPointer}
            title="Drag to resize" aria-label="Drag to resize"
            style={{ position: "absolute", right: 0, bottom: 0 }}
            className="flex h-7 w-7 cursor-nwse-resize items-end justify-end p-1 text-black/40 transition hover:text-black/80">
            <GripIcon />
          </div>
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
