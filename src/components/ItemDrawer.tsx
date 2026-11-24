"use client";

import { useEffect, useState, useRef } from "react";
import { api } from "@/lib/tauri";
import type { Item, ItemStatus, ChecklistItem, Tag, ItemEvent } from "@/lib/types";
import DrawingEditor from "@/components/DrawingEditor";
import { PRIORITY_LABEL, PRIORITY_COLOR, parsePriority, type Priority } from "@/lib/priority";
import { cardColor } from "@/lib/card-colors";
import { recordEdit, recordDelete, recordArchive, applyItemState } from "@/lib/undo";

const STATUSES: ItemStatus[] = ["todo", "in_progress", "waiting", "done"];
const STATUS_LABEL: Record<ItemStatus, string> = {
  todo: "Not started", in_progress: "In progress", waiting: "Waiting", done: "Done",
};

interface Props {
  item: Item;
  allItems?: Item[];
  onOpenItem?: (item: Item) => void;
  onClose: () => void;
  onSaved: () => void;
  scale?: number;
}

// Centered modal. Opens in the card's own sticky color. Esc / click outside
// discards edits; only the Save button writes to storage.
export default function ItemDrawer({ item, allItems = [], onOpenItem, onClose, onSaved, scale = 1 }: Props) {
  const [body, setBody] = useState(item.body);
  const [track, setTrack] = useState(item.kind === "task");
  const [status, setStatus] = useState<ItemStatus | null>(item.status ?? (item.kind === "task" ? "todo" : null));
  const [stage, setStage] = useState(item.stage ?? "");
  const [waitingOn, setWaitingOn] = useState(item.waitingOn ?? "");
  const [location, setLocation] = useState(item.location ?? "");
  const [dueOn, setDueOn] = useState(item.dueOn ?? "");
  const [followUpOn, setFollowUpOn] = useState(item.followUpOn ?? "");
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
    body: item.body, track: item.kind === "task", status: item.status,
    stage: item.stage ?? "", waitingOn: item.waitingOn ?? "", location: item.location ?? "",
    dueOn: item.dueOn ?? "", followUpOn: item.followUpOn ?? "", priority: parsePriority(item.priority),
  });

  useEffect(() => {
    let alive = true;
    (async () => {
      const [checks, tags, itemTagsResult, events] = await Promise.allSettled([
        api.checklists.list(item.id),
        api.tags.list(),
        api.tags.forItem(item.id),
        api.items.events(item.id),
      ]);
      if (!alive) return;
      // Optional secondary data — a failure here must never break editing.
      if (checks.status === "fulfilled") setChecklist(Array.isArray(checks.value) ? checks.value : []);
      if (tags.status === "fulfilled") setAllTags(Array.isArray(tags.value) ? tags.value : []);
      if (itemTagsResult.status === "fulfilled") setItemTags(Array.isArray(itemTagsResult.value) ? itemTagsResult.value : []);
      if (events.status === "fulfilled") setHistory(Array.isArray(events.value) ? events.value : []);
    })();
    return () => { alive = false; };
  }, [item.id]);

  useEffect(() => {
    const cur = { body, track, status, stage, waitingOn, location, dueOn, followUpOn, priority };
    const init = initialRef.current;
    setDirty(
      cur.body !== init.body || cur.track !== init.track || cur.status !== init.status ||
      cur.stage !== init.stage || cur.waitingOn !== init.waitingOn || cur.location !== init.location ||
      cur.dueOn !== init.dueOn || cur.followUpOn !== init.followUpOn || cur.priority !== init.priority,
    );
  }, [body, track, status, stage, waitingOn, location, dueOn, followUpOn, priority]);

  // Esc discards — never saves
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  async function save() {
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
        body,
        stage: stage ? stage : null,
        waitingOn: waitingOn ? waitingOn : null,
        location: location ? location : null,
        dueOn: dueOn ? dueOn : null,
        followUpOn: followUpOn ? followUpOn : null,
        priority,
      });
      const fresh = await api.items.get(item.id);
      recordEdit(item, fresh);
      initialRef.current = {
        body, track, status, stage, waitingOn, location, dueOn, followUpOn, priority,
      };
      setDirty(false);
      onSaved();
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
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
  async function doDelete() {
    const [checks, tags] = await Promise.all([
      api.checklists.list(item.id), api.tags.forItem(item.id),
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

  const inputClass = "w-full border border-black/20 bg-black/5 px-3 py-2 text-sm text-black outline-none focus:border-black/60";

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
        <div
          className="sticky max-h-[90vh] w-full max-w-3xl overflow-auto border border-black/10 p-6"
          style={{ background: cardColor(item), zoom: scale }}
          onClick={(e) => e.stopPropagation()}
        >
          <header className="mb-4 flex items-center justify-between text-black">
            <div className="flex gap-1">
              {(["edit", "draw", "history"] as const).map((t) => (
                <button key={t} onClick={() => setTab(t)}
                  className={`border px-3 py-1 text-xs capitalize ${tab === t ? "border-black bg-black/10 font-semibold" : "border-black/20"}`}>
                  {t}
                </button>
              ))}
            </div>
            <button onClick={onClose} className="px-2 text-sm" title="Close without saving">✕</button>
          </header>

          {tab === "draw" ? (
            <div className="max-h-[70vh] overflow-hidden">
              <DrawingEditor itemTitle={item.title} initial={drawing} onClose={() => setTab("edit")}
                onSaved={(json, thumb) => {
                  setDrawing(json);
                  api.drawings.save(item.id, json, thumb).then(() => onSaved()).catch((e) => setError(String(e)));
                }} />
            </div>
          ) : tab === "history" ? (
            <div className="space-y-2 text-black">
              <h3 className="text-sm font-semibold">Version history</h3>
              <p className="text-xs">Every change is recorded. Restore an edit to bring back an earlier body.</p>
              {history.length === 0 && <p className="text-sm">No history yet.</p>}
              {history.map((e) => (
                <div key={e.id} className="border border-black/20 bg-black/5 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider">{e.kind}</span>
                    <span className="text-[10px]">{new Date(e.at).toLocaleString()}</span>
                  </div>
                  {(e.fromValue || e.toValue) && <div className="mt-1 text-xs">{e.fromValue ?? "—"} → {e.toValue ?? "—"}</div>}
                  {e.body && <p className="mt-1 whitespace-pre-wrap text-xs">{e.body.slice(0, 200)}</p>}
                  {e.kind === "note" && e.body && (
                    <button onClick={async () => {
                      try {
                        const snapshot = JSON.parse(e.body!) as Item;
                        const current = await api.items.get(item.id);
                        await applyItemState(snapshot);
                        recordEdit(current, snapshot);
                        onSaved();
                        setTab("edit");
                      } catch { setError("Could not restore this version."); }
                    }} className="mt-2 border border-black/30 px-2 py-1 text-xs">Restore this version</button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-4 text-black">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wider">Body</span>
                <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={8}
                  className={`${inputClass} font-hand text-lg leading-relaxed`} />
              </label>

              <div className="flex flex-wrap items-center gap-3 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={track}
                    onChange={(e) => { setTrack(e.target.checked); if (e.target.checked && !status) setStatus("todo"); }}
                    className="h-4 w-4" />
                  Track as task
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider">Priority</span>
                {([0, 1, 2, 3] as Priority[]).map((p) => (
                  <button key={p} onClick={() => setPriority(p)} title={PRIORITY_LABEL[p]}
                    className={`flex items-center gap-1 border px-2 py-1 text-xs ${priority === p ? "border-black bg-black/10 font-semibold" : "border-black/20"}`}>
                    <span className="inline-block h-2 w-2 rounded-full" style={{ background: PRIORITY_COLOR[p] }} />
                    {PRIORITY_LABEL[p]}
                  </button>
                ))}
              </div>

              {track && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="block"><span className="mb-1 block text-xs font-semibold uppercase tracking-wider">Status</span>
                    <select value={status ?? "todo"} onChange={(e) => setStatus(e.target.value as ItemStatus)} className={inputClass}>
                      {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                    </select>
                  </label>
                  <label className="block"><span className="mb-1 block text-xs font-semibold uppercase tracking-wider">Stage</span>
                    <input value={stage} onChange={(e) => setStage(e.target.value)} placeholder="e.g. forms submitted" className={inputClass} />
                  </label>
                  <label className="block"><span className="mb-1 block text-xs font-semibold uppercase tracking-wider">Waiting on</span>
                    <input value={waitingOn} onChange={(e) => setWaitingOn(e.target.value)} placeholder="person or place" className={inputClass} />
                  </label>
                  <label className="block"><span className="mb-1 block text-xs font-semibold uppercase tracking-wider">Location</span>
                    <input value={location} onChange={(e) => setLocation(e.target.value)} className={inputClass} />
                  </label>
                  <label className="block"><span className="mb-1 block text-xs font-semibold uppercase tracking-wider">Due date</span>
                    <input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} className={inputClass} />
                  </label>
                  <label className="block"><span className="mb-1 block text-xs font-semibold uppercase tracking-wider">Follow-up date</span>
                    <input type="date" value={followUpOn} onChange={(e) => setFollowUpOn(e.target.value)} className={inputClass} />
                  </label>
                </div>
              )}

              {isDailyNote && (
                <div className="border border-black/20 bg-black/5 p-3">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider">Linked tasks · {linkedTasks.length}</div>
                  {linkedTasks.length === 0 ? <p className="text-xs">No tasks are due on this date.</p> : (
                    <div className="space-y-1">
                      {linkedTasks.map((t) => (
                        <button key={t.id} onClick={() => onOpenItem?.(t)} className="flex w-full items-center gap-2 bg-black/5 px-2 py-1.5 text-left text-xs">
                          <span className="h-2 w-2 rounded-full bg-black/50" />
                          <span className="flex-1">{t.title}</span>
                          <span>{t.status}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider">Checklist{checklist.length > 0 ? ` · ${doneCount}/${checklist.length}` : ""}</div>
                <div className="space-y-1">
                  {checklist.map((c) => (
                    <div key={c.id} className="flex items-center gap-2 border border-black/20 bg-black/5 px-2 py-1.5">
                      <input type="checkbox" checked={c.done} onChange={() => toggleCheck(c.id)} className="h-4 w-4" />
                      <input value={c.title} onChange={(e) => setChecklist((prev) => prev.map((x) => (x.id === c.id ? { ...x, title: e.target.value } : x)))}
                        onBlur={(e) => api.checklists.rename(c.id, e.target.value)} className="flex-1 bg-transparent text-sm outline-none" />
                      <button onClick={() => deleteCheck(c.id)} className="text-xs hover:text-red-600">×</button>
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex gap-2">
                  <input value={newCheck} onChange={(e) => setNewCheck(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addChecklist(); }}
                    placeholder="Add a step…" className="flex-1 border border-black/20 bg-black/5 px-2 py-1.5 text-sm outline-none" />
                  <button onClick={addChecklist} className="border border-black/30 px-3 py-1.5 text-sm">Add</button>
                </div>
              </div>

              <div>
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wider">Tags</span>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {itemTags.map((t) => (
                    <span key={t.id} className="inline-flex items-center gap-1 bg-black/5 px-2 py-0.5 text-xs">
                      {t.name}<button onClick={() => removeTag(t.id)} className="hover:text-red-600">×</button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input list="tag-suggestions" value={newTag} onChange={(e) => setNewTag(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addTag(); }}
                    placeholder="Add tag…" className="flex-1 border border-black/20 bg-black/5 px-2 py-1.5 text-sm outline-none" />
                  <datalist id="tag-suggestions">{allTags.map((t) => <option key={t.id} value={t.name} />)}</datalist>
                  <button onClick={addTag} className="border border-black/30 px-3 py-1.5 text-sm">Add</button>
                </div>
              </div>

              {error && <p className="bg-red-500/10 p-3 text-sm">{error}</p>}
            </div>
          )}

          <footer className="mt-4 flex items-center justify-between border-t border-black/20 pt-3 text-black">
            <div className="flex gap-2">
              <button onClick={archive} className="text-xs hover:underline">Archive</button>
              <button onClick={() => setConfirmDelete(true)} className="text-xs hover:text-red-600">Delete</button>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs">{dirty ? "Unsaved changes" : "Saved"}</span>
              <button onClick={onClose} className="border border-black/30 px-3 py-1.5 text-sm">Discard</button>
              <button onClick={save} disabled={saving} className="border border-black bg-black px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
          </footer>
        </div>
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onClick={() => setConfirmDelete(false)}>
          <div className="w-full max-w-sm bg-[var(--color-card)] p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-2 font-semibold">Delete this card?</h2>
            <p className="mb-4 text-sm text-[var(--color-ink-soft)]">"{item.title}" will be removed permanently.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirmDelete(false)} className="border border-[var(--color-line)] px-3 py-1.5 text-sm">Cancel</button>
              <button onClick={doDelete} className="bg-red-600 px-3 py-1.5 text-sm font-medium text-white">Delete</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
