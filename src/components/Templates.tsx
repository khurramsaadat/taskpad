"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/tauri";
import type { Template } from "@/lib/types";

export default function Templates({ onChanged }: { onChanged: () => void }) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("daily");
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    try {
      setTemplates(await api.templates.list());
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
    } catch (e) {
      setError(String(e));
    }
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

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-4 text-xl font-bold">Recurring tasks</h1>
      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}

      <div className="mb-6 flex flex-wrap gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") add(); }}
          placeholder="New recurring task title…"
          className="flex-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-2 text-sm outline-none"
        />
        <select value={kind} onChange={(e) => setKind(e.target.value)}
          className="rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-2 text-sm">
          <option value="daily">Daily</option>
          <option value="weekdays">Weekdays</option>
          <option value="weekly">Weekly (selected days)</option>
          <option value="every_n_days">Every N days</option>
        </select>
        <button onClick={add} className="rounded-lg bg-[var(--color-ink)] px-3 py-2 text-sm font-medium text-[var(--color-paper)]">
          Add
        </button>
        <button onClick={generate} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-2 text-sm">
          Generate today
        </button>
      </div>

      <div className="space-y-2">
        {templates.map((t) => (
          <div key={t.id} className="flex items-center justify-between rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-3">
            <div>
              <div className="font-medium">{t.title}</div>
              <div className="text-xs text-[var(--color-muted)]">
                {t.repeatKind} · {t.active ? "active" : "paused"}
                {t.lastGeneratedOn ? ` · last ${t.lastGeneratedOn}` : ""}
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => toggle(t)} className="text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)]">
                {t.active ? "Pause" : "Resume"}
              </button>
              <button onClick={() => remove(t.id)} className="text-xs text-[var(--color-muted)] hover:text-red-500">
                Delete
              </button>
            </div>
          </div>
        ))}
        {templates.length === 0 && <p className="text-[var(--color-muted)]">No recurring templates yet.</p>}
      </div>
    </div>
  );
}