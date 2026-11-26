// In-memory undo/redo stack for item mutations.
// Actions capture inverse operations, not full snapshots, so they stay cheap.

import { api } from "./tauri";
import type { Item, ChecklistItem, Tag } from "./types";

export interface UndoAction {
  kind: string;
  label: string;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  at: number;
}

const MAX = 50;
let stack: UndoAction[] = [];
let redoStack: UndoAction[] = [];
let enabled = true;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

export const undoStore = {
  push(action: Omit<UndoAction, "at">) {
    if (!enabled) return;
    stack.push({ ...action, at: Date.now() });
    if (stack.length > MAX) stack.shift();
    redoStack = [];
    emit();
  },
  canUndo: () => stack.length > 0,
  canRedo: () => redoStack.length > 0,
  lastLabel: () => stack[stack.length - 1]?.label ?? null,
  dropLast(kind?: string) {
    const last = stack[stack.length - 1];
    if (last && (!kind || last.kind === kind)) {
      stack.pop();
      emit();
    }
  },
  redoLabel: () => redoStack[redoStack.length - 1]?.label ?? null,
  async undo() {
    const a = stack.pop();
    if (!a) return;
    await a.undo();
    redoStack.push(a);
    emit();
  },
  async redo() {
    const a = redoStack.pop();
    if (!a) return;
    await a.redo();
    stack.push(a);
    emit();
  },
  setEnabled(value: boolean) {
    enabled = value;
    if (!value) {
      stack = [];
      redoStack = [];
      emit();
    }
  },
  clear() {
    stack = [];
    redoStack = [];
    emit();
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
};

// Restore an item to a previous field state. Used by edit undo/redo.
export async function applyItemState(s: Item) {
  const archived = !!s.archivedAt;
  if (s.kind === "note") {
    await api.items.update(s.id, {
      kind: "note", archived,
      title: s.title, body: s.body, bodyHtml: s.bodyHtml, stage: s.stage, waitingOn: s.waitingOn,
      location: s.location, priority: s.priority, dueOn: s.dueOn,
      followUpOn: s.followUpOn, pinned: s.pinned, color: s.color || "",
    });
  } else {
    await api.items.update(s.id, {
      kind: "task", archived,
      title: s.title, body: s.body, bodyHtml: s.bodyHtml, stage: s.stage, waitingOn: s.waitingOn,
      location: s.location, priority: s.priority, dueOn: s.dueOn,
      followUpOn: s.followUpOn, pinned: s.pinned, color: s.color || "",
    });
    if (s.status) await api.items.setStatus(s.id, s.status);
  }
}

export function recordStatus(before: Item, after: Item, label?: string) {
  undoStore.push({
    kind: "status",
    label: label ?? `Moved "${after.title}" to ${after.status}`,
    undo: () => applyItemState(before),
    redo: () => applyItemState(after),
  });
}

export function recordEdit(before: Item, after: Item) {
  undoStore.push({
    kind: "edit",
    label: `Edited "${after.title}"`,
    undo: () => applyItemState(before),
    redo: () => applyItemState(after),
  });
}

export function recordCreate(item: Item) {
  let currentId = item.id;
  undoStore.push({
    kind: "create",
    label: `Created "${item.title}"`,
    undo: async () => { await api.items.delete(currentId); },
    redo: async () => {
      const created = await api.items.create({
        kind: item.kind, title: item.title, body: item.body, bodyHtml: item.bodyHtml, status: item.status ?? undefined,
        stage: item.stage ?? undefined, waitingOn: item.waitingOn ?? undefined,
        location: item.location ?? undefined, priority: item.priority,
        dueOn: item.dueOn ?? undefined, followUpOn: item.followUpOn ?? undefined,
        pinned: item.pinned,
        color: item.color ?? undefined,
      });
      currentId = created.id;
    },
  });
}

export function recordDelete(
  item: Item,
  checklists: ChecklistItem[],
  tags: Tag[],
) {
  let currentId = item.id;
  undoStore.push({
    kind: "delete",
    label: `Deleted "${item.title}"`,
    undo: async () => {
      const created = await api.items.create({
        kind: item.kind, title: item.title, body: item.body, bodyHtml: item.bodyHtml, status: item.status ?? undefined,
        stage: item.stage ?? undefined, waitingOn: item.waitingOn ?? undefined,
        location: item.location ?? undefined, priority: item.priority,
        dueOn: item.dueOn ?? undefined, followUpOn: item.followUpOn ?? undefined,
        pinned: item.pinned,
        color: item.color ?? undefined,
      });
      currentId = created.id;
      for (const c of checklists) {
        const added = await api.checklists.add(currentId, c.title);
        if (c.done) await api.checklists.toggle(added.id);
      }
      if (tags.length) {
        const ids: number[] = [];
        for (const t of tags) ids.push((await api.tags.create(t.name, t.color ?? undefined)).id);
        await api.tags.setForItem(currentId, ids);
      }
    },
    redo: async () => { await api.items.delete(currentId); },
  });
}

export function recordArchive(before: Item, after: Item) {
  undoStore.push({
    kind: "archive",
    label: `${after.archivedAt ? "Archived" : "Restored"} "${after.title}"`,
    undo: () => applyItemState(before),
    redo: () => applyItemState(after),
  });
}
