"use client";

import { useMemo, useState, useRef, useCallback, useEffect } from "react";
import DOMPurify from "dompurify";
import { cardColor, cardRotation } from "@/lib/card-colors";
import { renderMarkdown } from "@/lib/markdown";
import { loadPositions, savePositions, saveOne, type PositionMap } from "@/lib/wall-positions";
import type { Item, Tag } from "@/lib/types";
import type { Filter } from "@/hooks/useAppReducer";

const CARD_W = 200;
const CARD_H = 160;
const GAP_X = 220;
const GAP_Y = 180;
const COLS = 5;
const CANVAS_PAD = 300;

interface Props {
  items: Item[];
  tags: Tag[];
  search: string;
  filter: Filter;
  archiveNudge: boolean;
  onFilterChange: (f: Filter) => void;
  onSearchChange: (s: string) => void;
  onEdit: (item: Item) => void;
}

interface DragState {
  id: number;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  moved: boolean;
}

function initPositions(items: Item[]): PositionMap {
  const saved = loadPositions();
  const positions: PositionMap = {};
  let col = 0;
  let row = 0;
  const usedSlots = new Set<string>();

  // First pass: place items that already have saved positions
  for (const item of items) {
    if (saved[item.id]) {
      positions[item.id] = saved[item.id];
      const c = Math.round(saved[item.id].x / GAP_X);
      const r = Math.round(saved[item.id].y / GAP_Y);
      usedSlots.add(`${c},${r}`);
    }
  }

  // Second pass: auto-layout items without saved positions
  let needsSave = false;
  for (const item of items) {
    if (!positions[item.id]) {
      while (usedSlots.has(`${col},${row}`)) {
        col++;
        if (col >= COLS) { col = 0; row++; }
      }
      positions[item.id] = { x: col * GAP_X, y: row * GAP_Y, z: 0 };
      usedSlots.add(`${col},${row}`);
      col++;
      if (col >= COLS) { col = 0; row++; }
      needsSave = true;
    }
  }

  if (needsSave) savePositions(positions);
  return positions;
}

function canvasBounds(positions: PositionMap): { width: number; height: number } {
  let maxX = 0;
  let maxY = 0;
  for (const p of Object.values(positions)) {
    if (p.x + CARD_W > maxX) maxX = p.x + CARD_W;
    if (p.y + CARD_H > maxY) maxY = p.y + CARD_H;
  }
  return {
    width: maxX + CANVAS_PAD,
    height: maxY + CANVAS_PAD,
  };
}

export default function Wall({
  items, tags, search, filter, archiveNudge,
  onFilterChange, onSearchChange, onEdit,
}: Props) {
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

  const [mountedAt] = useState(() => Date.now());
  const staleNotes = useMemo(() => {
    if (!archiveNudge) return [];
    const cutoff = mountedAt - 60 * 24 * 60 * 60 * 1000;
    return items.filter((i) => i.kind === "note" && i.createdAt < cutoff);
  }, [items, archiveNudge, mountedAt]);

  const [positions, setPositions] = useState<PositionMap>(() => initPositions(filtered));
  const [drag, setDrag] = useState<DragState | null>(null);
  const maxZRef = useRef(0);

  // Keep maxZ in sync
  useEffect(() => {
    let max = 0;
    for (const p of Object.values(positions)) {
      if (p.z > max) max = p.z;
    }
    maxZRef.current = max;
  }, [positions]);

  // When filtered items change, merge new cards into positions
  useEffect(() => {
    setPositions((prev) => {
      let col = 0;
      let row = 0;
      const usedSlots = new Set<string>();
      for (const p of Object.values(prev)) {
        const c = Math.round(p.x / GAP_X);
        const r = Math.round(p.y / GAP_Y);
        usedSlots.add(`${c},${r}`);
      }

      let changed = false;
      const next = { ...prev };
      for (const item of filtered) {
        if (!next[item.id]) {
          while (usedSlots.has(`${col},${row}`)) {
            col++;
            if (col >= COLS) { col = 0; row++; }
          }
          next[item.id] = { x: col * GAP_X, y: row * GAP_Y, z: 0 };
          usedSlots.add(`${col},${row}`);
          col++;
          if (col >= COLS) { col = 0; row++; }
          changed = true;
        }
      }
      if (changed) savePositions(next);
      return changed ? next : prev;
    });
  }, [filtered]);

  // ---- Drag handlers ----

  const handlePointerDown = useCallback((e: React.PointerEvent, item: Item) => {
    if (e.button !== 0) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const pos = positions[item.id];
    if (!pos) return;

    const newZ = maxZRef.current + 1;
    maxZRef.current = newZ;

    setPositions((prev) => ({
      ...prev,
      [item.id]: { ...prev[item.id], z: newZ },
    }));

    setDrag({
      id: item.id,
      startX: pos.x,
      startY: pos.y,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      moved: false,
    });

    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  }, [positions]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!drag) return;
    const canvas = (e.currentTarget as HTMLElement).closest("[data-wall-canvas]") as HTMLElement | null;
    if (!canvas) return;
    const canvasRect = canvas.getBoundingClientRect();
    const scrollLeft = canvas.parentElement?.scrollLeft ?? 0;
    const scrollTop = canvas.parentElement?.scrollTop ?? 0;

    const newX = Math.max(0, e.clientX - canvasRect.left + scrollLeft - drag.offsetX);
    const newY = Math.max(0, e.clientY - canvasRect.top + scrollTop - drag.offsetY);

    const hasMoved = !drag.moved && (Math.abs(newX - drag.startX) > 3 || Math.abs(newY - drag.startY) > 3);

    setDrag((prev) => prev ? { ...prev, moved: prev.moved || hasMoved } : null);
    setPositions((prev) => ({
      ...prev,
      [drag.id]: { ...prev[drag.id], x: newX, y: newY },
    }));
  }, [drag]);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    if (!drag) return;
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);

    const pos = positions[drag.id];
    if (pos) {
      saveOne(drag.id, pos.x, pos.y, pos.z);
    }

    setDrag(null);
  }, [drag, positions]);

  const bounds = useMemo(() => canvasBounds(positions), [positions]);

  return (
    <>
      {staleNotes.length > 0 && (
        <div className="mb-4 rounded-lg border border-[var(--color-status-waiting)]/40 bg-[var(--color-status-waiting)]/10 p-3 text-sm">
          <strong>{staleNotes.length} note{staleNotes.length > 1 ? "s" : ""}</strong> untouched
          for over 60 days.{" "}
          <button onClick={() => onFilterChange("all")} className="underline">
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
                    onClick={() => onSearchChange(t.name)}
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
            onClick={() => onFilterChange(f)}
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

      {filtered.length === 0 && (
        <p className="text-[var(--color-muted)]">Nothing matches this filter.</p>
      )}

      <div
        className="relative"
        data-wall-canvas
        style={{
          minWidth: "100%",
          minHeight: "calc(100vh - 180px)",
          width: bounds.width,
          height: bounds.height,
        }}
      >
        {filtered.map((item) => {
          const pos = positions[item.id];
          if (!pos) return null;
          const isDragging = drag?.id === item.id && drag.moved;
          return (
            <article
              key={item.id}
              onPointerDown={(e) => handlePointerDown(e, item)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onDoubleClick={() => { if (!drag?.moved) onEdit(item); }}
              className="group absolute select-none border border-black/10 p-4"
              style={{
                left: pos.x,
                top: pos.y,
                zIndex: pos.z,
                width: CARD_W,
                background: cardColor(item),
                transform: `rotate(${cardRotation(item)})${isDragging ? " scale(1.04)" : ""}`,
                boxShadow: isDragging
                  ? "0 12px 28px rgba(0,0,0,0.25), 0 4px 10px rgba(0,0,0,0.12)"
                  : "0 1px 3px rgba(0,0,0,0.08)",
                cursor: isDragging ? "grabbing" : "grab",
                touchAction: "none",
                transition: isDragging ? "none" : "box-shadow 0.2s, transform 0.2s",
              }}
            >
              <div className="mb-2 flex items-start justify-end text-black">
                <span className="text-[10px]" title={`Edited ${new Date(item.updatedAt).toLocaleString()}`}>
                  {new Date(item.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                </span>
              </div>
              {item.bodyHtml ? (
                <div className="card-body font-hand text-[15px] leading-relaxed text-black"
                  dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(item.bodyHtml) }} />
              ) : item.body ? (
                <div className="card-body font-hand text-[15px] leading-relaxed text-black"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(item.body) }} />
              ) : null}
              {item.drawingThumb && (
                <img
                  src={`data:image/webp;base64,${item.drawingThumb}`}
                  alt="sketch"
                  className="mt-2 w-full rounded-md border border-[var(--color-line)]"
                />
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}
