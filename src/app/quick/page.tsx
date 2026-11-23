"use client";

import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

export default function QuickCapture() {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"note" | "task">("note");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        getCurrentWindow().hide();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function save() {
    const t = text.trim();
    if (!t) {
      await getCurrentWindow().hide();
      return;
    }
    await invoke("create_item", {
      input: { kind: mode, title: t, status: mode === "task" ? "todo" : null },
    });
    setText("");
    await getCurrentWindow().hide();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      setMode("task");
      save();
    } else if (e.key === "Enter") {
      save();
    }
  }

  return (
    <div className="flex h-full flex-col justify-center gap-2 bg-[var(--color-paper)] p-3">
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
          {mode === "note" ? "Note" : "Task"}
        </span>
        <button
          onClick={() => setMode(mode === "note" ? "task" : "note")}
          className="rounded-md border border-[var(--color-line)] px-2 py-0.5 text-xs"
        >
          toggle (Ctrl+Enter = task)
        </button>
      </div>
      <input
        ref={inputRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Type and press Enter…"
        className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]"
      />
      <div className="text-[10px] text-[var(--color-muted)]">
        Enter = save as {mode} · Ctrl+Enter = save as task · Esc = hide
      </div>
    </div>
  );
}