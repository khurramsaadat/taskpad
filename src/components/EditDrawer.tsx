"use client";

import { useEffect, useState, useRef } from "react";
import { api } from "@/lib/tauri";
import type { Item, ItemStatus } from "@/lib/types";

const STATUSES: ItemStatus[] = ["todo", "in_progress", "waiting", "done"];
const STATUS_LABEL: Record<ItemStatus, string> = {
  todo: "Not started",
  in_progress: "In progress",
  waiting: "Waiting",
  done: "Done",
};

interface Props {
  item: Item;
  onClose: () => void;
  onSaved: () => void;
}

export default function EditDrawer({ item, onClose, onSaved }: Props) {
  const [title, setTitle] = useState(item.title);
  const [body, setBody] = useState(item.body);
  const [status, setStatus] = useState<ItemStatus | null>(item.status);
  const [pinned, setPinned] = useState(item.pinned);
  const [track, setTrack] = useState(item.kind === "task");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initialRef = useRef({ title: item.title, body: item.body, status: item.status, pinned: item.pinned, track: item.kind === "task" });

  useEffect(() => {
    const cur = { title, body, status, pinned, track };
    const init = initialRef.current;
    setDirty(
      cur.title !== init.title ||
        cur.body !== init.body ||
        cur.status !== init.status ||
        cur.pinned !== init.pinned ||
        cur.track !== init.track,
    );
  }, [title, body, status, pinned, track]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      // promote / demote
      if (track && item.kind === "note" && status) {
        await api.items.setStatus(item.id, status);
      } else if (!track && item.kind === "task") {
        // demote: clear status via update (status null not in patch type; use archive? no)
        // For quick edit we keep it tracked; demote is a separate action. So if user unchecks, ignore for now.
      }
      // status change for tracked items
      if (track && item.kind === "task" && status && status !== item.status) {
        await api.items.setStatus(item.id, status);
      }
      await api.items.update(item.id, { title, body, pinned });
      initialRef.current = { title, body, status, pinned, track };
      setDirty(false);
      onSaved();
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  }

  async function autoSave() {
    if (!dirty) return;
    await save();
  }

  function requestClose() {
    if (dirty && !confirm("You have unsaved changes. Close anyway?")) return;
    onClose();
  }

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/30 backdrop-blur-sm"
        onClick={requestClose}
      />
      <aside className="fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col border-l border-[var(--color-line)] bg-[var(--color-card)] shadow-2xl">
        <header className="flex items-center justify-between border-b border-[var(--color-line)] px-5 py-3">
          <h2 className="text-base font-semibold">Edit item</h2>
          <button
            onClick={requestClose}
            className="rounded-md px-2 py-1 text-[var(--color-muted)] hover:bg-[var(--color-paper)]"
          >
            ✕
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-auto p-5">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
              Title
            </span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={autoSave}
              className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
              Body
            </span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onBlur={autoSave}
              rows={6}
              className="w-full resize-y rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]"
            />
          </label>

          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={track}
                onChange={(e) => setTrack(e.target.checked)}
                className="h-4 w-4"
              />
              Track as task
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="h-4 w-4"
              />
              Pinned
            </label>
          </div>

          {track && (
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                Status
              </span>
              <select
                value={status ?? "todo"}
                onChange={(e) => setStatus(e.target.value as ItemStatus)}
                onBlur={autoSave}
                className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
          )}

          {error && (
            <p className="rounded-lg bg-red-500/10 p-3 text-sm text-red-600">{error}</p>
          )}
        </div>

        <footer className="flex items-center justify-between border-t border-[var(--color-line)] px-5 py-3">
          <span className="text-xs text-[var(--color-muted)]">
            {dirty ? "Unsaved changes" : "Saved"}
          </span>
          <div className="flex gap-2">
            <button
              onClick={requestClose}
              className="rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-1.5 text-sm"
            >
              Cancel
            </button>
            <button
              onClick={save}
              disabled={saving || !dirty}
              className="rounded-lg bg-[var(--color-ink)] px-3 py-1.5 text-sm font-medium text-[var(--color-paper)] disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </footer>
      </aside>
    </>
  );
}