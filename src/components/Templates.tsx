"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/tauri";
import type { Item } from "@/lib/types";

interface Template {
  id: number;
  title: string;
  body: string;
  repeatKind: string;
  repeatN: number;
  weekdayMask: number;
  dueTime: string | null;
  active: boolean;
  lastGeneratedOn: string | null;
  createdAt: number;
}

export default function Templates({ onChanged }: { onChanged: () => void }) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("daily");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const mod = await import("@tauri-apps/api/core");
        const t = await mod.invoke<Template[]>("list_templates");
        setTemplates(t);
      } catch (e) {
        setError(String(e));
      }
    })();
  }, []);

  async function add() {
    const t = title.trim();
    if (!t) return;
    try {
      const mod = await import("@tauri-apps/api/core");
      await mod.invoke("upsert_template", {
        input: { title: t, repeatKind: kind, repeatN: 1, weekdayMask: 127, active: true },
      });
      setTitle("");
      const list = await mod.invoke<Template[]>("list_templates");
      setTemplates(list);
      onChanged();
    } catch (e) {
      setError(String(e));
    }
  }

  async function toggle(id: number, active: boolean) {
    const mod = await import("@tauri-apps/api/core");
    await mod.invoke("set_template_active", { id, active });
    const list = await mod.invoke<Template[]>("list_templates");
    setTemplates(list);
  }

  async function remove(id: number) {
    if (!confirm("Delete this recurring template? Past tasks stay.")) return;
    const mod = await import("@tauri-apps/api/core");
    await mod.invoke("delete_template", { id });
    const list = await mod.invoke<Template[]>("list_templates");
    setTemplates(list);
  }

  async function generate() {
    const mod = await import("@tauri-apps/api/core");
    const n = await mod.invoke<number>("generate_recurring");
    onChanged();
    alert(`Generated ${n} recurring task(s) for today.`);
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
              <button onClick={() => toggle(t.id, !t.active)} className="text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)]">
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