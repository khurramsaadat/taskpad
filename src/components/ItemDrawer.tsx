"use client";

import { useEffect, useState, useRef } from "react";
import { api } from "@/lib/tauri";
import type { Item, ItemStatus, ChecklistItem, Tag, ItemEvent } from "@/lib/types";
import DrawingEditor from "@/components/DrawingEditor";
import { PRIORITY_LABEL, PRIORITY_COLOR, parsePriority, type Priority } from "@/lib/priority";
import { recordEdit, recordDelete, recordArchive, applyItemState } from "@/lib/undo";

const STATUSES: ItemStatus[] = ["todo", "in_progress", "waiting", "done"];
const STATUS_LABEL: Record<ItemStatus, string> = {
  todo: "Not started",
  in_progress: "In progress",
  waiting: "Waiting",
  done: "Done",
};

interface Props {
  item: Item;
  allItems?: Item[];
  onOpenItem?: (item: Item) => void;
  onClose: () => void;
  onSaved: () => void;
}

export default function ItemDrawer({ item, allItems = [], onOpenItem, onClose, onSaved }: Props) {
  const [title, setTitle] = useState(item.title);
  const [body, setBody] = useState(item.body);
  const [track, setTrack] = useState(item.kind === "task");
  const [status, setStatus] = useState<ItemStatus | null>(item.status ?? (item.kind === "task" ? "todo" : null));
  const [stage, setStage] = useState(item.stage ?? "");
  const [waitingOn, setWaitingOn] = useState(item.waitingOn ?? "");
  const [location, setLocation] = useState(item.location ?? "");
  const [dueOn, setDueOn] = useState(item.dueOn ?? "");
  const [followUpOn, setFollowUpOn] = useState(item.followUpOn ?? "");
  const [pinned, setPinned] = useState(item.pinned);
  const [priority, setPriority] = useState<Priority>(parsePriority(item.priority));
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [newCheck, setNewCheck] = useState("");
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [itemTags, setItemTags] = useState<Tag[]>([]);
  const [newTag, setNewTag] = useState("");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"edit" | "draw" | "history">("edit");
  const [history, setHistory] = useState<ItemEvent[]>([]);
  const [drawing, setDrawing] = useState<string | null>(item.drawing);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const initialRef = useRef({
    title: item.title, body: item.body, track: item.kind === "task", status: item.status,
    stage: item.stage ?? "", waitingOn: item.waitingOn ?? "", location: item.location ?? "",
    dueOn: item.dueOn ?? "", followUpOn: item.followUpOn ?? "", pinned: item.pinned,
    priority: parsePriority(item.priority),
  });

  useEffect(() => {
    (async () => {
      try {
        setChecklist(await api.checklists.list(item.id));
        setAllTags(await api.tags.list());
        setItemTags(await api.tags.forItem(item.id));
        setHistory(await api.items.events(item.id));
      } catch (e) {
        setError(String(e));
      }
    })();
  }, [item.id]);

  useEffect(() => {
    const cur = { title, body, track, status, stage, waitingOn, location, dueOn, followUpOn, pinned, priority };
    const init = initialRef.current;
    setDirty(
      cur.title !== init.title || cur.body !== init.body || cur.track !== init.track ||
      cur.status !== init.status || cur.stage !== init.stage || cur.waitingOn !== init.waitingOn ||
      cur.location !== init.location || cur.dueOn !== init.dueOn ||
      cur.followUpOn !== init.followUpOn || cur.pinned !== init.pinned || cur.priority !== init.priority,
    );
  }, [title, body, track, status, stage, waitingOn, location, dueOn, followUpOn, pinned, priority]);

  async function save(close = false) {
    setSaving(true);
    setError(null);
    try {
      if (track && item.kind === "note") {
        await api.items.setStatus(item.id, status ?? "todo");
      } else if (track && item.kind === "task" && status && status !== item.status) {
        await api.items.setStatus(item.id, status);
      } else if (!track && item.kind === "task") {
        await api.items.update(item.id, { kind: "note" });
      }
      await api.items.update(item.id, {
        title,
        body,
        pinned,
        stage: stage ? stage : null,
        waitingOn: waitingOn ? waitingOn : null,
        location: location ? location : null,
        dueOn: dueOn ? dueOn : null,
        followUpOn: followUpOn ? followUpOn : null,
        priority,
      });
      const fresh = await api.items.get(item.id);
      recordEdit(item, fresh);
      initialRef.current = { title, body, track, status, stage, waitingOn, location, dueOn, followUpOn, pinned, priority };
      setDirty(false);
      onSaved();
      if (close) onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  }

  async function autoSave() {
    if (dirty) await save(false);
  }

  function requestClose() {
    // changes auto-save on blur; just close
    onClose();
  }

  async function addChecklist() {
    const t = newCheck.trim();
    if (!t) return;
    const c = await api.checklists.add(item.id, t);
    setChecklist((prev) => [...prev, c]);
    setNewCheck("");
  }

  async function toggleCheck(id: number) {
    await api.checklists.toggle(id);
    setChecklist((prev) => prev.map((c) => (c.id === id ? { ...c, done: !c.done } : c)));
  }

  async function deleteCheck(id: number) {
    await api.checklists.delete(id);
    setChecklist((prev) => prev.filter((c) => c.id !== id));
  }

  async function addTag() {
    const name = newTag.trim();
    if (!name) return;
    const t = await api.tags.create(name);
    if (!allTags.find((x) => x.id === t.id)) setAllTags((prev) => [...prev, t]);
    await api.tags.setForItem(item.id, [...itemTags.map((x) => x.id), t.id]);
    setItemTags((prev) => (prev.find((x) => x.id === t.id) ? prev : [...prev, t]));
    setNewTag("");
  }

  async function removeTag(tagId: number) {
    await api.tags.setForItem(item.id, itemTags.filter((t) => t.id !== tagId).map((t) => t.id));
    setItemTags((prev) => prev.filter((t) => t.id !== tagId));
  }

  async function archive() {
    const after = await api.items.archive(item.id);
    recordArchive(item, after);
    onClose();
    onSaved();
  }

  function removeItem() {
    setConfirmDelete(true);
  }

  async function doDelete() {
    const [checks, tags] = await Promise.all([
      api.checklists.list(item.id),
      api.tags.forItem(item.id),
    ]);
    recordDelete(item, checks, tags);
    await api.items.delete(item.id);
    setConfirmDelete(false);
    onClose();
    onSaved();
  }

  const doneCount = checklist.filter((c) => c.done).length;
  const isDailyNote = /^\d{4}-\d{2}-\d{2}$/.test(item.title);
  const linkedTasks = isDailyNote
    ? allItems.filter((i) => i.kind === "task" && i.dueOn === item.title && !i.archivedAt)
    : [];

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/30 backdrop-blur-sm" onClick={requestClose} />
      <aside className="fixed right-0 top-0 z-50 flex h-full w-full max-w-lg flex-col border-l border-[var(--color-line)] bg-[var(--color-card)] shadow-2xl">
        <header className="flex items-center justify-between border-b border-[var(--color-line)] px-5 py-3">
          <div className="flex gap-1 rounded-lg bg-[var(--color-paper)] p-1 text-sm">
            <button onClick={() => setTab("edit")} className={`rounded-md px-3 py-1 ${tab === "edit" ? "bg-[var(--color-card)] font-semibold shadow-sm" : "text-[var(--color-ink-soft)]"}`}>Edit</button>
            <button onClick={() => setTab("draw")} className={`rounded-md px-3 py-1 ${tab === "draw" ? "bg-[var(--color-card)] font-semibold shadow-sm" : "text-[var(--color-ink-soft)]"}`}>Draw</button>
            <button onClick={() => setTab("history")} className={`rounded-md px-3 py-1 ${tab === "history" ? "bg-[var(--color-card)] font-semibold shadow-sm" : "text-[var(--color-ink-soft)]"}`}>History</button>
          </div>
          <button onClick={requestClose} className="rounded-md px-2 py-1 text-[var(--color-muted)] hover:bg-[var(--color-paper)]">✕</button>
        </header>

        {tab === "draw" ? (
          <div className="flex-1 overflow-hidden p-2">
            <DrawingEditor
              itemTitle={item.title}
              initial={drawing}
              onClose={() => setTab("edit")}
              onSaved={(json, thumb) => {
                setDrawing(json);
                api.drawings.save(item.id, json, thumb).then(() => onSaved()).catch((e) => setError(String(e)));
              }}
            />
          </div>
        ) : tab === "history" ? (
          <div className="flex-1 space-y-2 overflow-auto p-5">
            <h3 className="text-sm font-semibold">Version history</h3>
            <p className="text-xs text-[var(--color-muted)]">Every change is recorded. Restore an edit to bring back an earlier body.</p>
            {history.length === 0 && <p className="text-sm text-[var(--color-muted)]">No history yet.</p>}
            {history.map((e) => (
              <div key={e.id} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider">{e.kind}</span>
                  <span className="text-[10px] text-[var(--color-muted)]">{new Date(e.at).toLocaleString()}</span>
                </div>
                {(e.fromValue || e.toValue) && (
                  <div className="mt-1 text-xs text-[var(--color-ink-soft)]">{e.fromValue ?? "—"} → {e.toValue ?? "—"}</div>
                )}
                {e.body && <p className="mt-1 whitespace-pre-wrap text-xs text-[var(--color-ink-soft)]">{e.body.slice(0, 200)}</p>}
                {e.kind === "note" && e.body && (
                  <button
                    onClick={async () => {
                      try {
                        const snapshot = JSON.parse(e.body!) as Item;
                        const current = await api.items.get(item.id);
                        await applyItemState(snapshot);
                        recordEdit(current, snapshot);
                        onSaved();
                        setTab("edit");
                      } catch {
                        setError("Could not restore this version.");
                      }
                    }}
                    className="mt-2 rounded-md border border-[var(--color-line)] px-2 py-1 text-xs"
                  >
                    Restore this version
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="flex-1 space-y-4 overflow-auto p-5">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">Title</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={autoSave}
                className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]" />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">Body</span>
              <textarea value={body} onChange={(e) => setBody(e.target.value)} onBlur={autoSave} rows={5}
                className="w-full resize-y rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]" />
            </label>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={track} onChange={(e) => { setTrack(e.target.checked); if (e.target.checked && !status) setStatus("todo"); }} className="h-4 w-4" />
                Track as task
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="h-4 w-4" />
                Pinned
              </label>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">Priority</span>
              {([0, 1, 2, 3] as Priority[]).map((p) => (
                <button
                  key={p}
                  onClick={() => setPriority(p)}
                  title={PRIORITY_LABEL[p]}
                  className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs ${priority === p ? "bg-[var(--color-ink)] text-[var(--color-paper)]" : "bg-[var(--color-paper)] text-[var(--color-ink-soft)]"}`}
                >
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: PRIORITY_COLOR[p] }} />
                  {PRIORITY_LABEL[p]}
                </button>
              ))}
            </div>

            {track && (
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">Status</span>
                  <select value={status ?? "todo"} onChange={(e) => setStatus(e.target.value as ItemStatus)} onBlur={autoSave}
                    className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]">
                    {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">Stage</span>
                  <input value={stage} onChange={(e) => setStage(e.target.value)} onBlur={autoSave} placeholder="e.g. forms submitted"
                    className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">Waiting on</span>
                  <input value={waitingOn} onChange={(e) => setWaitingOn(e.target.value)} onBlur={autoSave} placeholder="person or place"
                    className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">Location</span>
                  <input value={location} onChange={(e) => setLocation(e.target.value)} onBlur={autoSave}
                    className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">Due date</span>
                  <input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} onBlur={autoSave}
                    className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">Follow-up date</span>
                  <input type="date" value={followUpOn} onChange={(e) => setFollowUpOn(e.target.value)} onBlur={autoSave}
                    className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-status-progress)]" />
                </label>
              </div>
            )}

            {isDailyNote && (
              <div className="rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] p-3">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                  Linked tasks · {linkedTasks.length}
                </div>
                {linkedTasks.length === 0 ? (
                  <p className="text-xs text-[var(--color-muted)]">No tasks are due on this date.</p>
                ) : (
                  <div className="space-y-1">
                    {linkedTasks.map((t) => (
                      <button key={t.id} onClick={() => onOpenItem?.(t)} className="flex w-full items-center gap-2 rounded-md bg-[var(--color-card)] px-2 py-1.5 text-left text-xs hover:shadow-sm">
                        <span className="h-2 w-2 rounded-full" style={{ background: t.status === "done" ? "var(--color-status-done)" : "var(--color-status-progress)" }} />
                        <span className="flex-1">{t.title}</span>
                        <span className="text-[var(--color-muted)]">{t.status}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                  Checklist{checklist.length > 0 ? ` · ${doneCount}/${checklist.length}` : ""}
                </span>
              </div>
              <div className="space-y-1">
                {checklist.map((c) => (
                  <div key={c.id} className="flex items-center gap-2 rounded-md border border-[var(--color-line)] bg-[var(--color-paper)] px-2 py-1.5">
                    <input type="checkbox" checked={c.done} onChange={() => toggleCheck(c.id)} className="h-4 w-4" />
                    <input value={c.title}
                      onChange={(e) => setChecklist((prev) => prev.map((x) => (x.id === c.id ? { ...x, title: e.target.value } : x)))}
                      onBlur={(e) => api.checklists.rename(c.id, e.target.value)}
                      className="flex-1 bg-transparent text-sm outline-none" />
                    <button onClick={() => deleteCheck(c.id)} className="text-xs text-[var(--color-muted)] hover:text-red-500">×</button>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                <input value={newCheck} onChange={(e) => setNewCheck(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") addChecklist(); }}
                  placeholder="Add a step…"
                  className="flex-1 rounded-md border border-[var(--color-line)] bg-[var(--color-paper)] px-2 py-1.5 text-sm outline-none" />
                <button onClick={addChecklist} className="rounded-md border border-[var(--color-line)] px-3 py-1.5 text-sm">Add</button>
              </div>
            </div>

            <div>
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">Tags</span>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {itemTags.map((t) => (
                  <span key={t.id} className="inline-flex items-center gap-1 rounded-full bg-[var(--color-paper)] px-2 py-0.5 text-xs">
                    {t.name}
                    <button onClick={() => removeTag(t.id)} className="text-[var(--color-muted)] hover:text-red-500">×</button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input list="tag-suggestions" value={newTag} onChange={(e) => setNewTag(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") addTag(); }}
                  placeholder="Add tag…"
                  className="flex-1 rounded-md border border-[var(--color-line)] bg-[var(--color-paper)] px-2 py-1.5 text-sm outline-none" />
                <datalist id="tag-suggestions">
                  {allTags.map((t) => <option key={t.id} value={t.name} />)}
                </datalist>
                <button onClick={addTag} className="rounded-md border border-[var(--color-line)] px-3 py-1.5 text-sm">Add</button>
              </div>
            </div>

            {error && <p className="rounded-lg bg-red-500/10 p-3 text-sm text-red-600">{error}</p>}
          </div>
        )}

        <footer className="flex items-center justify-between border-t border-[var(--color-line)] px-5 py-3">
          <div className="flex gap-2">
            <button onClick={archive} className="text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)]">Archive</button>
            <button onClick={removeItem} className="text-xs text-[var(--color-muted)] hover:text-red-500">Delete</button>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-[var(--color-muted)]">{dirty ? "Unsaved changes" : "Saved"}</span>
            <button onClick={requestClose} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-1.5 text-sm">
              Close
            </button>
            <button onClick={() => save(true)} disabled={saving}
              className="rounded-lg bg-[var(--color-ink)] px-3 py-1.5 text-sm font-medium text-[var(--color-paper)] disabled:opacity-50">
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </footer>
      </aside>

      {confirmDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--color-card)] p-5 shadow-2xl">
            <h2 className="mb-2 font-semibold">Delete this card?</h2>
            <p className="mb-4 text-sm text-[var(--color-ink-soft)]">"{item.title}" will be removed permanently.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirmDelete(false)} className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-sm">Cancel</button>
              <button onClick={doDelete} className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white">Delete</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}