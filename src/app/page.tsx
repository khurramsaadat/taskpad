"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { api } from "@/lib/tauri";
import type { Item, ItemStatus } from "@/lib/types";
import ItemDrawer from "@/components/ItemDrawer";
import Board from "@/components/Board";
import Today from "@/components/Today";
import Templates from "@/components/Templates";
import Settings from "@/components/Settings";

const STATUS_CYCLE: ItemStatus[] = ["todo", "in_progress", "waiting", "done"];
const STATUS_LABEL: Record<ItemStatus, string> = {
  todo: "Not started",
  in_progress: "In progress",
  waiting: "Waiting",
  done: "Done",
};

type Filter = "all" | "tracked" | "keep" | "dated" | "checklists" | "sketches";

export default function Home() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"wall" | "board" | "today" | "templates" | "settings">("wall");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Item | null>(null);
  const [archived, setArchived] = useState<Item[]>([]);
  const [captureKind, setCaptureKind] = useState<"note" | "task" | null>(null);
  const [captureTitle, setCaptureTitle] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Item | null>(null);

  const refresh = useCallback(async () => {
    try {
      const list = await api.items.list({ view: "wall" });
      setItems(list);
      const arc = await api.items.list({ view: "archive" });
      setArchived(arc);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    refresh();
  }, [refresh]);

  const filtered = useMemo(() => {
    let list = items;
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (i) => i.title.toLowerCase().includes(q) || i.body.toLowerCase().includes(q),
      );
    }
    switch (filter) {
      case "tracked":
        return list.filter((i) => i.kind === "task");
      case "keep":
        return list.filter((i) => i.pinned);
      case "dated":
        return list.filter((i) => !!i.dueOn || !!i.followUpOn);
      case "checklists":
        return list.filter((i) => i.checklistCount > 0);
      case "sketches":
        return list.filter((i) => !!i.drawing);
      default:
        return list;
    }
  }, [items, filter, search]);

  const pinnedItems = useMemo(() => items.filter((i) => i.pinned), [items]);

  const staleNotes = useMemo(() => {
    const cutoff = Date.now() - 60 * 24 * 60 * 60 * 1000;
    return items.filter((i) => i.kind === "note" && i.createdAt < cutoff);
  }, [items]);

  function openCapture(kind: "note" | "task") {
    setCaptureTitle("");
    setCaptureKind(kind);
  }

  async function submitCapture() {
    const title = captureTitle.trim();
    if (!title || !captureKind) return;
    await api.items.create({ kind: captureKind, title, body: "", status: captureKind === "task" ? "todo" : undefined });
    setCaptureKind(null);
    setCaptureTitle("");
    await refresh();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    await api.items.delete(deleteTarget.id);
    setDeleteTarget(null);
    await refresh();
  }

  async function cycleStatus(item: Item) {
    if (item.kind !== "task" || !item.status) return;
    const idx = STATUS_CYCLE.indexOf(item.status);
    const next = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length];
    await api.items.setStatus(item.id, next);
    await refresh();
  }

  async function togglePin(item: Item) {
    await api.items.pin(item.id, !item.pinned);
    await refresh();
  }

  function remove(item: Item) {
    setDeleteTarget(item);
  }

  async function unarchive(item: Item) {
    await api.items.update(item.id, { archived: false });
    await refresh();
  }

  return (
    <div className="flex h-screen flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-[var(--color-line)] px-5 py-3">
        <span className="text-lg font-bold tracking-tight">Taskpad</span>
        <nav className="flex gap-1 rounded-lg bg-[var(--color-card)] p-1 text-sm">
          {(["wall", "board", "today", "templates", "settings"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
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
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search…"
          className="ml-2 w-48 rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-1.5 text-sm outline-none focus:border-[var(--color-status-progress)]"
        />
        <div className="ml-auto flex gap-2">
          <button onClick={() => openCapture("note")} className="rounded-lg bg-[var(--color-ink)] px-3 py-1.5 text-sm font-medium text-[var(--color-paper)]">
            + Note
          </button>
          <button onClick={() => openCapture("task")} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-1.5 text-sm font-medium">
            + Task
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-auto p-5">
        {loading && <p className="text-[var(--color-muted)]">Loading…</p>}
        {error && <p className="rounded-lg bg-red-500/10 p-3 text-sm text-red-600">{error}</p>}

        {view === "wall" && (
          <>
            {staleNotes.length > 0 && (
              <div className="mb-4 rounded-lg border border-[var(--color-status-waiting)]/40 bg-[var(--color-status-waiting)]/10 p-3 text-sm">
                <strong>{staleNotes.length} note{staleNotes.length > 1 ? "s" : ""}</strong> untouched
                for over 60 days.{" "}
                <button
                  onClick={() => setFilter("all")}
                  className="underline"
                >
                  Review
                </button>
              </div>
            )}

            {pinnedItems.length > 0 && (
              <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-[var(--color-line)] bg-[var(--color-card)]/60 p-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-muted)]">Keep</span>
                {pinnedItems.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setEditing(item)}
                    className="rounded-md border border-[var(--color-line)] bg-[var(--color-paper)] px-2 py-1 text-xs hover:shadow-sm"
                    title={item.body || item.title}
                  >
                    {item.title}
                  </button>
                ))}
              </div>
            )}

            <div className="mb-4 flex flex-wrap gap-2">
              {(["all", "tracked", "keep", "dated", "checklists", "sketches"] as Filter[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    filter === f
                      ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
                      : "bg-[var(--color-card)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                  }`}
                >
                  {f === "all" ? "Everything" : f === "tracked" ? "Tracked" : f === "keep" ? "Keep" : f === "dated" ? "Dated" : f === "checklists" ? "Checklists" : "Sketches"}
                  {f === "all" ? ` · ${items.length}` : ""}
                </button>
              ))}
            </div>

            {filtered.length === 0 && !loading && (
              <p className="text-[var(--color-muted)]">Nothing matches this filter.</p>
            )}

            <div className="columns-2 gap-3 md:columns-3 lg:columns-4 xl:columns-5 2xl:columns-6">
              {filtered.map((item) => (
                <article
                  key={item.id}
                  onDoubleClick={() => setEditing(item)}
                  className="group mb-3 break-inside-avoid rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-card)] p-4 shadow-sm transition hover:shadow-md"
                >
                  <div className="mb-2 flex items-center gap-2">
                    <span
                      className={`inline-block h-2 w-2 rounded-full ${
                        item.kind === "note"
                          ? "bg-[var(--color-muted)]"
                          : item.status === "todo"
                            ? "bg-[var(--color-status-todo)]"
                            : item.status === "in_progress"
                              ? "bg-[var(--color-status-progress)]"
                              : item.status === "waiting"
                                ? "bg-[var(--color-status-waiting)]"
                                : "bg-[var(--color-status-done)]"
                      }`}
                    />
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                      {item.kind === "note" ? "Note" : STATUS_LABEL[item.status!]}
                    </span>
                    {item.pinned && <span className="text-[10px] text-[var(--color-status-waiting)]">pinned</span>}
                    {item.checklistCount > 0 && (
                      <span className="text-[10px] text-[var(--color-muted)]">
                        ☑ {item.checklistCount}
                      </span>
                    )}
                    <button onClick={() => togglePin(item)} className="ml-auto text-xs text-[var(--color-muted)] opacity-60 transition hover:text-[var(--color-ink)] group-hover:opacity-100 focus:opacity-100" title="Pin">
                      📌
                    </button>
                  </div>
                  <h3 className="mb-1 font-semibold leading-tight">{item.title}</h3>
                  {item.body && (
                    <p className="whitespace-pre-wrap text-sm text-[var(--color-ink-soft)]">{item.body}</p>
                  )}
                  {item.drawingThumb && (
                    <img
                      src={`data:image/webp;base64,${item.drawingThumb}`}
                      alt="sketch"
                      className="mt-2 w-full rounded-md border border-[var(--color-line)]"
                    />
                  )}
                  {item.stage && (
                    <p className="mt-1 text-xs italic text-[var(--color-muted)]">stage: {item.stage}</p>
                  )}
                  {item.waitingOn && (
                    <p className="mt-1 text-xs text-[var(--color-status-waiting)]">waiting on {item.waitingOn}</p>
                  )}
                  {(item.dueOn || item.followUpOn) && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {item.dueOn && <span className="rounded bg-[var(--color-paper)] px-1.5 py-0.5 text-[10px] text-[var(--color-ink-soft)]">due {item.dueOn}</span>}
                      {item.followUpOn && <span className="rounded bg-[var(--color-paper)] px-1.5 py-0.5 text-[10px] text-[var(--color-status-waiting)]">follow up {item.followUpOn}</span>}
                    </div>
                  )}
                  <div className="mt-3 flex items-center gap-2 text-xs">
                    {item.kind === "task" && (
                      <button onClick={() => cycleStatus(item)} className="rounded-md border border-[var(--color-line)] px-2 py-1 text-[var(--color-ink-soft)] hover:bg-[var(--color-paper)]">
                        Advance →
                      </button>
                    )}
                    <button onClick={() => remove(item)} className="ml-auto text-[var(--color-muted)] opacity-60 transition hover:text-red-500 group-hover:opacity-100 focus:opacity-100">
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}

        {view === "board" && (
          <Board items={items} onOpen={setEditing} onChanged={refresh} />
        )}

        {view === "today" && (
          <Today items={items} onOpen={setEditing} onChanged={refresh} />
        )}

        {view === "templates" && <Templates onChanged={refresh} />}

        {view === "settings" && <Settings onChanged={refresh} />}

        {archived.length > 0 && (
          <details className="mt-6">
            <summary className="cursor-pointer text-sm text-[var(--color-muted)]">
              Archive ({archived.length})
            </summary>
            <div className="mt-2 space-y-2">
              {archived.map((item) => (
                <div key={item.id} className="flex items-center justify-between rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] p-3 text-sm">
                  <span>{item.title}</span>
                  <button onClick={() => unarchive(item)} className="text-xs text-[var(--color-status-progress)]">Restore</button>
                </div>
              ))}
            </div>
          </details>
        )}
      </main>

      {editing && (
        <ItemDrawer
          item={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { refresh(); }}
        />
      )}

      {captureKind && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--color-card)] p-5 shadow-2xl">
            <h2 className="mb-3 font-semibold">New {captureKind}</h2>
            <input
              autoFocus
              value={captureTitle}
              onChange={(e) => setCaptureTitle(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") submitCapture(); }}
              placeholder="Title…"
              className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setCaptureKind(null)} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Cancel</button>
              <button onClick={submitCapture} disabled={!captureTitle.trim()} className="rounded-lg bg-[var(--color-ink)] px-3 py-1.5 text-sm font-medium text-[var(--color-paper)] disabled:opacity-50">Add</button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--color-card)] p-5 shadow-2xl">
            <h2 className="mb-2 font-semibold">Delete this card?</h2>
            <p className="mb-4 text-sm text-[var(--color-ink-soft)]">"{deleteTarget.title}" will be removed permanently.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Cancel</button>
              <button onClick={confirmDelete} className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}