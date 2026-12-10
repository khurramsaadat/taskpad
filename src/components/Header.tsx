"use client";

import type { View } from "@/hooks/useAppReducer";

const VIEWS: View[] = ["wall", "board", "today", "templates", "settings"];

interface Props {
  view: View;
  search: string;
  onViewChange: (v: View) => void;
  onSearchChange: (s: string) => void;
  onNewNote: () => void;
}

export default function Header({ view, search, onViewChange, onSearchChange, onNewNote }: Props) {
  return (
    <header className="flex flex-wrap items-center gap-3 border-b border-[var(--color-line)] px-5 py-3">
      <span className="flex items-center gap-2">
        <img src="/favicon-32x32.png" alt="" className="h-7 w-7 rounded-md" />
        <span className="text-lg font-bold tracking-tight">Taskpad</span>
      </span>
      <nav className="flex gap-1 rounded-lg bg-[var(--color-card)] p-1 text-sm">
        {VIEWS.map((v) => (
          <button
            key={v}
            onClick={() => onViewChange(v)}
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
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder="Search…"
        className="ml-2 w-48 rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-1.5 text-sm outline-none focus:border-[var(--color-status-progress)]"
      />
      <div className="ml-auto flex gap-2">
        <button onClick={onNewNote} className="rounded-lg bg-[var(--color-ink)] px-3 py-1.5 text-sm font-medium text-[var(--color-paper)]">
          + Add
        </button>
      </div>
    </header>
  );
}
