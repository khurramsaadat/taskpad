"use client";

import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
  useDroppable,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { recordStatus } from "@/lib/undo";
import { api } from "@/lib/tauri";
import type { Item, ItemStatus } from "@/lib/types";

const COLUMNS: { status: ItemStatus; label: string; color: string }[] = [
  { status: "todo", label: "Not started", color: "var(--color-status-todo)" },
  { status: "in_progress", label: "In progress", color: "var(--color-status-progress)" },
  { status: "waiting", label: "Waiting", color: "var(--color-status-waiting)" },
  { status: "done", label: "Done", color: "var(--color-status-done)" },
];

function SortableCard({ item, onOpen }: { item: Item; onOpen: (i: Item) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };
  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <div
        onDoubleClick={() => onOpen(item)}
        className="mb-2 cursor-grab rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-card)] p-3 shadow-sm active:cursor-grabbing"
      >
        <div className="mb-1 flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ background: colorFor(item.status) }} />
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
            {item.status ?? "task"}
          </span>
          {item.pinned && <span className="text-[10px] text-[var(--color-status-waiting)]">pinned</span>}
        </div>
        <h3 className="font-semibold leading-tight">{item.title}</h3>
        {item.body && <p className="mt-1 line-clamp-2 text-xs text-[var(--color-ink-soft)]">{item.body}</p>}
        {item.waitingOn && <p className="mt-1 text-xs text-[var(--color-status-waiting)]">waiting on {item.waitingOn}</p>}
        {item.followUpOn && <p className="mt-1 text-xs text-[var(--color-muted)]">follow up {item.followUpOn}</p>}
      </div>
    </div>
  );
}

function colorFor(status: Item["status"]) {
  switch (status) {
    case "todo": return "var(--color-status-todo)";
    case "in_progress": return "var(--color-status-progress)";
    case "waiting": return "var(--color-status-waiting)";
    case "done": return "var(--color-status-done)";
    default: return "var(--color-muted)";
  }
}

function DroppableColumn({ id, children }: { id: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col rounded-xl border p-3 transition ${
        isOver
          ? "border-[var(--color-status-progress)] bg-[var(--color-status-progress)]/5"
          : "border-[var(--color-line)] bg-[var(--color-card)]/40"
      }`}
    >
      {children}
    </div>
  );
}

interface Props {
  items: Item[];
  onOpen: (i: Item) => void;
  onChanged: () => void;
}

export default function Board({ items, onOpen, onChanged }: Props) {
  const [activeId, setActiveId] = useState<number | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const tasks = items.filter((i) => i.kind === "task" && !i.archivedAt);

  function itemsFor(status: ItemStatus) {
    return tasks.filter((i) => i.status === status);
  }

  async function handleDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const { active, over } = e;
    if (!over) return;
    const activeItem = tasks.find((i) => i.id === active.id);
    if (!activeItem) return;
    // determine target status: over.id may be a column status string or an item id
    let targetStatus: ItemStatus | null = null;
    const overItem = tasks.find((i) => i.id === over.id);
    if (overItem) targetStatus = overItem.status;
    else if (COLUMNS.some((c) => c.status === over.id)) targetStatus = over.id as ItemStatus;
    if (!targetStatus) return;
    if (targetStatus === activeItem.status) {
      // reorder within same column
      const beforeId = overItem ? overItem.id : null;
      await api.items.reorder(activeItem.id, beforeId, targetStatus);
      onChanged();
      return;
    }
    const after = await api.items.setStatus(activeItem.id, targetStatus);
    recordStatus(activeItem, after);
    onChanged();
  }

  function handleDragStart(e: DragStartEvent) {
    setActiveId(e.active.id as number);
  }

  const activeItem = activeId ? tasks.find((i) => i.id === activeId) : null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const colItems = itemsFor(col.status);
          return (
            <DroppableColumn key={col.status} id={col.status}>
              <div className="mb-3 flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: col.color }} />
                <span className="text-sm font-semibold">{col.label}</span>
                <span className="ml-auto rounded-full bg-[var(--color-paper)] px-2 py-0.5 text-xs text-[var(--color-muted)]">
                  {colItems.length}
                </span>
              </div>
              <SortableContext items={colItems.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                <div className="min-h-[120px] flex-1 space-y-2">
                  {colItems.map((item) => (
                    <SortableCard key={item.id} item={item} onOpen={onOpen} />
                  ))}
                </div>
              </SortableContext>
            </DroppableColumn>
          );
        })}
      </div>
      <DragOverlay>
        {activeItem ? (
          <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-card)] p-3 shadow-lg">
            <h3 className="font-semibold leading-tight">{activeItem.title}</h3>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}