"use client";

import { useState, useEffect, useRef } from "react";
import { CARD_PALETTE } from "@/lib/card-colors";
import { updateCard, deleteCard, type BoardCard, type BoardCardStatus } from "@/lib/board-store";

const STATUS_OPTIONS: { value: BoardCardStatus; label: string }[] = [
  { value: "todo", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "waiting", label: "Waiting" },
  { value: "done", label: "Done" },
];

interface Props {
  card: BoardCard;
  onClose: () => void;
  onSaved: () => void;
}

export default function BoardCardDrawer({ card, onClose, onSaved }: Props) {
  const [title, setTitle] = useState(card.title);
  const [body, setBody] = useState(card.body);
  const [status, setStatus] = useState<BoardCardStatus>(card.status);
  const [waitingOn, setWaitingOn] = useState(card.waitingOn ?? "");
  const [color, setColor] = useState(card.color);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleSave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function handleSave() {
    updateCard(card.id, {
      title: title.trim() || "Untitled",
      body,
      status,
      waitingOn: status === "waiting" && waitingOn.trim() ? waitingOn.trim() : null,
      color,
    });
    onSaved();
    onClose();
  }

  function handleDelete() {
    deleteCard(card.id);
    onSaved();
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={handleSave} />
      <div className="relative z-10 flex h-full w-full max-w-md flex-col overflow-y-auto bg-[var(--color-paper)] shadow-xl">
        <div className="flex items-center justify-between border-b border-[var(--color-line)] p-4">
          <h2 className="text-sm font-semibold">Edit card</h2>
          <button onClick={handleSave} className="text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)]">
            Done
          </button>
        </div>

        <div className="flex-1 space-y-4 p-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--color-muted)]">Title</label>
            <input
              ref={titleRef}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-[var(--color-line)] bg-transparent px-3 py-2 text-sm outline-none focus:border-[var(--color-ink)]"
              placeholder="Card title"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--color-muted)]">Body</label>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={5}
              className="w-full resize-none rounded-lg border border-[var(--color-line)] bg-transparent px-3 py-2 font-hand text-sm leading-relaxed outline-none focus:border-[var(--color-ink)]"
              placeholder="Notes, details..."
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--color-muted)]">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as BoardCardStatus)}
              className="w-full rounded-lg border border-[var(--color-line)] bg-transparent px-3 py-2 text-sm outline-none focus:border-[var(--color-ink)]"
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          {status === "waiting" && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--color-muted)]">Waiting on</label>
              <input
                value={waitingOn}
                onChange={(e) => setWaitingOn(e.target.value)}
                className="w-full rounded-lg border border-[var(--color-line)] bg-transparent px-3 py-2 text-sm outline-none focus:border-[var(--color-ink)]"
                placeholder="Person or thing"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--color-muted)]">Color</label>
            <div className="flex gap-2">
              {CARD_PALETTE.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c === color ? null : c)}
                  className="h-7 w-7 rounded-full border-2 transition"
                  style={{
                    background: c,
                    borderColor: c === color ? "var(--color-ink)" : "transparent",
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="border-t border-[var(--color-line)] p-4">
          <button
            onClick={handleDelete}
            className="w-full rounded-lg bg-red-500/10 py-2 text-sm font-medium text-red-600 transition hover:bg-red-500/20"
          >
            Delete card
          </button>
        </div>
      </div>
    </div>
  );
}
