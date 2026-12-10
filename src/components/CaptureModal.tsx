"use client";

import { useState, useMemo } from "react";
import { parseCapture, type ParsedCapture } from "@/lib/priority";
import { setSetting } from "@/lib/settings";

interface Props {
  initialKind: "note" | "task";
  onClose: () => void;
  onSubmit: (parsed: ParsedCapture, kind: "note" | "task") => Promise<void>;
}

export default function CaptureModal({ initialKind, onClose, onSubmit }: Props) {
  const [kind, setKind] = useState(initialKind);
  const [title, setTitle] = useState("");

  const parsed = useMemo(() => parseCapture(title), [title]);

  function changeKind(k: "note" | "task") {
    setKind(k);
    setSetting("captureDefault", k);
  }

  async function submit() {
    if (!title.trim()) return;
    await onSubmit(parsed, kind);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-[var(--color-card)] p-5 shadow-2xl">
        <h2 className="mb-3 font-semibold">New {kind}</h2>
        <div className="mb-3 flex gap-2" aria-label="Card type">
          {(["note", "task"] as const).map((k) => (
            <button key={k}
              onClick={() => changeKind(k)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                kind === k
                  ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
                  : "bg-[var(--color-card)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
              }`}>
              {k === "note" ? "Note" : "Task"}
            </button>
          ))}
        </div>
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void submit(); }}
          placeholder="e.g. laundry Friday @home"
          className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]"
        />
        {title.trim() && (
          <div className="mt-3 rounded-lg bg-[var(--color-paper)] p-2 text-xs">
            <div className="font-medium">{parsed.title || "…"}</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {parsed.dueOn && <span className="rounded bg-[var(--color-card)] px-1.5 py-0.5">due {parsed.dueOn}</span>}
              {parsed.followUpOn && <span className="rounded bg-[var(--color-card)] px-1.5 py-0.5">check {parsed.followUpOn}</span>}
              {parsed.waitingOn && <span className="rounded bg-[var(--color-card)] px-1.5 py-0.5">~{parsed.waitingOn}</span>}
              {parsed.tags.map((t) => <span key={t} className="rounded bg-[var(--color-card)] px-1.5 py-0.5">{t}</span>)}
            </div>
          </div>
        )}
        <p className="mt-2 text-[10px] text-[var(--color-muted)]">
          @context · +project · #tag · ~waiting · Friday · +3d · due:today · check:tomorrow
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Cancel</button>
          <button onClick={() => void submit()} disabled={!title.trim()} className="rounded-lg bg-[var(--color-ink)] px-3 py-1.5 text-sm font-medium text-[var(--color-paper)] disabled:opacity-50">Add</button>
        </div>
      </div>
    </div>
  );
}
