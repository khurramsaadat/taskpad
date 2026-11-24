"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/tauri";
import type { Item, Template } from "@/lib/types";
import {
  listNoteTemplates, addNoteTemplate, deleteNoteTemplate, type NoteTemplate,
} from "@/lib/note-templates";

interface Props {
  onChanged: () => void;
  onOpenItem: (item: Item) => void;
}

export default function Templates({ onChanged, onOpenItem }: Props) {
  const [tab, setTab] = useState<"recurring" | "notes">("recurring");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [noteTemplates, setNoteTemplates] = useState<NoteTemplate[]>([]);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("daily");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    try {
      setTemplates(await api.templates.list());
      setNoteTemplates(await listNoteTemplates());
    } catch (e) {
      setError(String(e));
    }
  }

  useEffect(() => { refresh(); }, []);

  async function add() {
    const t = title.trim();
    if (!t) return;
    try {
      await api.templates.upsert({ title: t, repeatKind: kind, repeatN: 1, weekdayMask: 127, active: true });
      setTitle("");
      await refresh();
      onChanged();
    } catch (e) { setError(String(e)); }
  }

  async function toggle(t: Template) {
    await api.templates.setActive(t.id, !t.active);
    await refresh();
  }

  async function remove(id: number) {
    await api.templates.delete(id);
    await refresh();
  }

  async function generate() {
    const n = await api.templates.generate();
    setError(`Generated ${n} recurring task(s) for today.`);
    onChanged();
  }

  async function addNoteTemplateNow() {
    const t = noteTitle.trim();
    if (!t) return;
    setNoteTemplates(await addNoteTemplate({ title: t, body: noteBody, tags: [] }));
    setNoteTitle("");
    setNoteBody("");
  }

  async function removeNoteTemplate(id: string) {
    setNoteTemplates(await deleteNoteTemplate(id));
  }

  async function useNoteTemplate(t: NoteTemplate) {
    const created = await api.items.create({ kind: "note", title: t.title, body: t.body });
    if (t.tags.length) {
      const ids: number[] = [];
      for (const name of t.tags) ids.push((await api.tags.create(name)).id);
      await api.tags.setForItem(created.id, ids);
    }
    onChanged();
    onOpenItem(created);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Templates</h1>
        <div className="flex gap-1 rounded-lg bg-[var(--color-card)] p-1 text-sm">
          <button onClick={() => setTab("recurring")} className={`rounded-md px-3 py-1 ${tab === "recurring" ? "bg-[var(--color-paper)] font-semibold" : "text-[var(--color-muted)]"}`}>Recurring tasks</button>
          <button onClick={() => setTab("notes")} className={`rounded-md px-3 py-1 ${tab === "notes" ? "bg-[var(--color-paper)] font-semibold" : "text-[var(--color-muted)]"}`}>Note templates</button>
        </div>
      </div>
      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}

      {tab === "recurring" ? (
        <>
          <div className="mb-6 flex flex-wrap gap-2">
            <input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }}
              placeholder="New recurring task title…" className="flex-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-2 text-sm outline-none" />
            <select value={kind} onChange={(e) => setKind(e.target.value)} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-2 text-sm">
              <option value="daily">Daily</option>
              <option value="weekdays">Weekdays</option>
              <option value="weekly">Weekly</option>
              <option value="every_n_days">Every N days</option>
            </select>
            <button onClick={add} className="rounded-lg bg-[var(--color-ink)] px-3 py-2 text-sm font-medium text-[var(--color-paper)]">Add</button>
            <button onClick={generate} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-2 text-sm">Generate today</button>
          </div>
          <div className="space-y-2">
            {templates.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-3">
                <div>
                  <div className="font-medium">{t.title}</div>
                  <div className="text-xs text-[var(--color-muted)]">{t.repeatKind} · {t.active ? "active" : "paused"}{t.lastGeneratedOn ? ` · last ${t.lastGeneratedOn}` : ""}</div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => toggle(t)} className="text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)]">{t.active ? "Pause" : "Resume"}</button>
                  <button onClick={() => remove(t.id)} className="text-xs text-[var(--color-muted)] hover:text-red-500">Delete</button>
                </div>
              </div>
            ))}
            {templates.length === 0 && <p className="text-[var(--color-muted)]">No recurring templates yet.</p>}
          </div>
        </>
      ) : (
        <>
          <p className="mb-3 text-xs text-[var(--color-muted)]">Click a template to create a note pre-filled with its content. Five built-ins ship with Taskpad.</p>
          <div className="mb-6 space-y-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-3">
            <input value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="New template title…" className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none" />
            <textarea value={noteBody} onChange={(e) => setNoteBody(e.target.value)} rows={3} placeholder="Template body…" className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none" />
            <button onClick={addNoteTemplateNow} disabled={!noteTitle.trim()} className="rounded-lg bg-[var(--color-ink)] px-3 py-1.5 text-sm font-medium text-[var(--color-paper)] disabled:opacity-50">Add template</button>
          </div>
          <div className="space-y-2">
            {noteTemplates.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-3">
                <div>
                  <div className="font-medium">{t.title}</div>
                  <div className="line-clamp-1 text-xs text-[var(--color-muted)]">{t.body.replace(/\n/g, " ").slice(0, 80) || "Empty"}</div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => useNoteTemplate(t)} className="rounded-md bg-[var(--color-paper)] px-2 py-1 text-xs">Use</button>
                  <button onClick={() => removeNoteTemplate(t.id)} className="text-xs text-[var(--color-muted)] hover:text-red-500">Delete</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
