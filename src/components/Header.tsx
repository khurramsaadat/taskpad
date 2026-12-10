"use client";

import { useEffect, useState } from "react";
import { isTauri } from "@/lib/tauri";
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
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  return (
    <header className="flex flex-wrap items-center gap-3 border-b border-[var(--color-line)] px-5 py-3">
      <span className="flex items-center gap-2" title="Taskpad — your notes, your machine">
        <img src="/favicon-32x32.png" alt="" className="h-7 w-7 rounded-md" />
        <span className="text-lg font-bold tracking-tight">Taskpad</span>
      </span>

      <nav className="flex gap-1 rounded-lg bg-[var(--color-card)] p-1 text-sm">
        {VIEWS.map((v) => (
          <button
            key={v}
            onClick={() => onViewChange(v)}
            title={
              v === "wall" ? "Sticky notes wall" :
              v === "board" ? "Kanban task board" :
              v === "today" ? "Due today and upcoming" :
              v === "templates" ? "Recurring note templates" :
              "Preferences and data"
            }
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

      <div className="flex items-center gap-2">
        <input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search…"
          title="Search notes and tasks (press /)"
          className="w-48 rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-1.5 text-sm outline-none focus:border-[var(--color-status-progress)]"
        />
        <button
          onClick={onNewNote}
          title="Create a new note (press N)"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--color-ink)] text-lg leading-none text-[var(--color-paper)] shadow-sm transition hover:opacity-90 active:scale-95"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
      </div>

      {mounted && !isTauri && (
        <a
          href="/site/index.html"
          className="ml-auto hidden items-center gap-1.5 rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm text-[var(--color-ink-soft)] transition hover:border-[var(--color-ink)] hover:text-[var(--color-ink)] sm:inline-flex"
          title="Get the desktop app — faster, offline, auto-updates"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>Download app</span>
        </a>
      )}
    </header>
  );
}
