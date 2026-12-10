"use client";

import { api } from "@/lib/tauri";
import { recordStatus, recordEdit } from "@/lib/undo";
import type { Item } from "@/lib/types";

function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function daysBetween(a: string, b: string) {
  const da = new Date(a + "T00:00:00").getTime();
  const db = new Date(b + "T00:00:00").getTime();
  return Math.round((db - da) / (24 * 60 * 60 * 1000));
}

function Section({
  title, items, accent, onDone, onSnooze, onOpen,
}: {
  title: string;
  items: Item[];
  accent?: string;
  onDone: (i: Item) => void;
  onSnooze: (i: Item) => void;
  onOpen: (i: Item) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section className="mb-6">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <span className="h-2 w-2 rounded-full" style={{ background: accent ?? "var(--color-muted)" }} />
        {title}
        <span className="rounded-full bg-[var(--color-card)] px-2 py-0.5 text-xs text-[var(--color-muted)]">
          {items.length}
        </span>
      </h2>
      <div className="space-y-2">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center gap-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-card)] p-3"
          >
            <button
              onClick={() => onDone(item)}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--color-line)] hover:border-[var(--color-status-done)] hover:bg-[var(--color-status-done)]/10"
              title="Mark done"
            >
              {item.status === "done" ? "✓" : ""}
            </button>
            <div className="min-w-0 flex-1 cursor-pointer" onDoubleClick={() => onOpen(item)}>
              <div className="font-medium leading-tight">{item.title}</div>
              <div className="text-xs text-[var(--color-muted)]">
                {item.kind === "note" ? "note" : item.status}
                {item.dueOn ? ` · due ${item.dueOn}` : ""}
                {item.followUpOn ? ` · follow up ${item.followUpOn}` : ""}
                {item.waitingOn ? ` · waiting on ${item.waitingOn}` : ""}
              </div>
            </div>
            <button onClick={() => onSnooze(item)} className="text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)]" title="Snooze to tomorrow">
              Snooze
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

interface Props {
  items: Item[];
  onOpen: (i: Item) => void;
  onChanged: () => void;
  onCreateDailyNote: () => void;
}

export default function Today({ items, onOpen, onChanged, onCreateDailyNote }: Props) {
  const today = todayLocal();
  const lead = 14;

  const active = items.filter((i) => !i.archivedAt);
  const overdue = active.filter((i) => i.dueOn && i.dueOn < today && i.status !== "done");
  const dueToday = active.filter((i) => i.dueOn === today && i.status !== "done");
  const followUps = active.filter((i) => i.followUpOn === today);
  const comingUp = active.filter(
    (i) => i.dueOn && i.dueOn > today && daysBetween(today, i.dueOn) <= lead,
  );
  const waiting = active.filter((i) => i.status === "waiting");

  async function markDone(item: Item) {
    const after = await api.items.complete(item.id);
    recordStatus(item, after, `Completed "${item.title}"`);
    onChanged();
  }

  async function snooze(item: Item) {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const tomorrow = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const after = await api.items.update(item.id, { dueOn: tomorrow, followUpOn: null });
    recordEdit(item, after);
    onChanged();
  }

  const hasAnything = overdue.length || dueToday.length || followUps.length || comingUp.length || waiting.length;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold">Today</h1>
        <button onClick={onCreateDailyNote} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] px-3 py-1.5 text-sm">New daily note</button>
      </div>
      {!hasAnything && (
        <p className="text-[var(--color-muted)]">Nothing due or nudging. Enjoy the quiet.</p>
      )}
      <Section title="Overdue" items={overdue} accent="var(--color-status-waiting)" onDone={markDone} onSnooze={snooze} onOpen={onOpen} />
      <Section title="Due today" items={dueToday} accent="var(--color-status-progress)" onDone={markDone} onSnooze={snooze} onOpen={onOpen} />
      <Section title="Follow-ups today" items={followUps} accent="var(--color-status-waiting)" onDone={markDone} onSnooze={snooze} onOpen={onOpen} />
      <Section title="Coming up (next 14 days)" items={comingUp} accent="var(--color-muted)" onDone={markDone} onSnooze={snooze} onOpen={onOpen} />
      <Section title="Waiting on something" items={waiting} accent="var(--color-status-waiting)" onDone={markDone} onSnooze={snooze} onOpen={onOpen} />
    </div>
  );
}
