"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Item } from "@/lib/types";
import { PRIORITY_LABEL, parsePriority } from "@/lib/priority";
import { STATUS_LABEL } from "@/lib/labels";

export type View = "wall" | "board" | "today" | "templates" | "settings";

interface Props {
  items: Item[];
  onClose: () => void;
  onOpenItem: (item: Item) => void;
  onNew: (kind: "note" | "task") => void;
  onSetView: (view: View) => void;
  onCheckUpdates: () => void;
}

interface Action {
  id: string;
  label: string;
  hint?: string;
  group: string;
  run: () => void;
}

export default function CommandPalette({ items, onClose, onOpenItem, onNew, onSetView, onCheckUpdates }: Props) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const actions = useMemo<Action[]>(() => {
    const base: Action[] = [
      { id: "new-note", label: "New note", hint: "N", group: "Create", run: () => onNew("note") },
      { id: "new-task", label: "New task", group: "Create", run: () => onNew("task") },
      { id: "view-wall", label: "Go to Wall", group: "Navigate", run: () => onSetView("wall") },
      { id: "view-board", label: "Go to Board", group: "Navigate", run: () => onSetView("board") },
      { id: "view-today", label: "Go to Today", group: "Navigate", run: () => onSetView("today") },
      { id: "view-templates", label: "Go to Templates", group: "Navigate", run: () => onSetView("templates") },
      { id: "view-settings", label: "Go to Settings", group: "Navigate", run: () => onSetView("settings") },
      { id: "updates", label: "Check for updates", group: "App", run: onCheckUpdates },
    ];
    const cards: Action[] = items.map((item) => ({
      id: `item-${item.id}`,
      label: item.title,
      hint: item.kind === "note" ? "note" : `${item.status}${parsePriority(item.priority) >= 2 ? ` · ${PRIORITY_LABEL[parsePriority(item.priority)]}` : ""}`,
      group: "Cards",
      run: () => onOpenItem(item),
    }));
    return [...base, ...cards];
  }, [items, onNew, onSetView, onOpenItem, onCheckUpdates]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((a) =>
      `${a.label} ${a.hint ?? ""} ${a.group}`.toLowerCase().includes(q),
    );
  }, [actions, query]);

  useEffect(() => { setSelected(0); }, [query]);

  function run(action: Action) {
    action.run();
    onClose();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((s) => Math.min(s + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filtered[selected]) run(filtered[selected]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  }

  let lastGroup = "";

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/40 p-4 pt-16" onClick={onClose}>
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl bg-[var(--color-card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-[var(--color-line)] px-4">
          <span className="text-[var(--color-muted)]">⌕</span>
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Type a command or card name…"
            className="w-full bg-transparent py-3 text-sm outline-none"
          />
          <kbd className="rounded border border-[var(--color-line)] px-1.5 py-0.5 text-[10px] text-[var(--color-muted)]">Esc</kbd>
        </div>
        <div ref={listRef} className="max-h-80 overflow-auto p-2">
          {filtered.length === 0 && (
            <p className="p-4 text-center text-sm text-[var(--color-muted)]">No matches.</p>
          )}
          {filtered.map((a, i) => {
            const showGroup = a.group !== lastGroup;
            lastGroup = a.group;
            return (
              <div key={a.id}>
                {showGroup && (
                  <div className="px-2 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-[var(--color-muted)]">
                    {a.group}
                  </div>
                )}
                <button
                  onMouseEnter={() => setSelected(i)}
                  onClick={() => run(a)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${
                    i === selected ? "bg-[var(--color-paper)]" : "hover:bg-[var(--color-paper)]"
                  }`}
                >
                  <span>{a.label}</span>
                  {a.hint && <span className="text-[10px] text-[var(--color-muted)]">{a.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>
        <div className="border-t border-[var(--color-line)] px-4 py-2 text-[10px] text-[var(--color-muted)]">
          ↑↓ navigate · Enter run · Esc close
        </div>
      </div>
    </div>
  );
}
