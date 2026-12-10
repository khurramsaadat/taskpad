"use client";

import { useState, useRef, useCallback } from "react";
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
import { CARD_PALETTE } from "@/lib/card-colors";
import {
  loadBoard, addCard, moveCard,
  type BoardCard, type BoardCardStatus,
} from "@/lib/board-store";
import BoardCardDrawer from "./BoardCardDrawer";

const COLUMNS: { status: BoardCardStatus; label: string; color: string }[] = [
  { status: "todo", label: "Not started", color: "var(--color-status-todo)" },
  { status: "in_progress", label: "In progress", color: "var(--color-status-progress)" },
  { status: "waiting", label: "Waiting", color: "var(--color-status-waiting)" },
  { status: "done", label: "Done", color: "var(--color-status-done)" },
];

function boardCardColor(card: BoardCard): string {
  if (card.color) return card.color;
  return CARD_PALETTE[Math.abs(card.id) % CARD_PALETTE.length];
}

function boardCardRotation(id: number): string {
  const n = ((id * 37) % 100) / 100;
  return `${(n * 3 - 1.5).toFixed(2)}deg`;
}

function SortableCard({ card, onOpen }: { card: BoardCard; onOpen: (c: BoardCard) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };
  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <div
        onDoubleClick={() => onOpen(card)}
        className="sticky mb-3 cursor-grab border border-black/10 p-3 active:cursor-grabbing"
        style={{ background: boardCardColor(card), transform: `rotate(${boardCardRotation(card.id)})` }}
      >
        <div className="mb-1 flex items-center justify-between text-black">
          <span className="line-clamp-1 font-hand text-base font-semibold leading-tight">
            {card.title || "Untitled"}
          </span>
          <span className="ml-2 shrink-0 text-[10px] opacity-60">
            {new Date(card.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
          </span>
        </div>
        {card.body && (
          <p className="mt-1 line-clamp-2 font-hand text-[14px] leading-relaxed text-black/80">{card.body}</p>
        )}
        {card.waitingOn && (
          <p className="mt-1 font-hand text-[13px] italic text-black/60">waiting on {card.waitingOn}</p>
        )}
      </div>
    </div>
  );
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

function InlineAdd({ status, onAdd }: { status: BoardCardStatus; onAdd: (title: string, status: BoardCardStatus) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleOpen = () => {
    setOpen(true);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const handleSubmit = () => {
    const trimmed = text.trim();
    if (trimmed) {
      onAdd(trimmed, status);
      setText("");
    }
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSubmit();
    } else if (e.key === "Escape") {
      setText("");
      setOpen(false);
    }
  };

  if (!open) {
    return (
      <button
        onClick={handleOpen}
        className="mt-2 w-full rounded-lg py-1.5 text-xs font-medium text-[var(--color-muted)] transition hover:bg-[var(--color-card)] hover:text-[var(--color-ink)]"
      >
        + Add card
      </button>
    );
  }

  return (
    <div className="mt-2">
      <input
        ref={inputRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => { if (!text.trim()) setOpen(false); }}
        placeholder="Card title..."
        className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm outline-none focus:border-[var(--color-ink)]"
      />
      <div className="mt-1 flex gap-2">
        <button
          onClick={handleSubmit}
          className="rounded-md bg-[var(--color-ink)] px-3 py-1 text-xs font-medium text-[var(--color-paper)] transition hover:opacity-90"
        >
          Add
        </button>
        <button
          onClick={() => { setText(""); setOpen(false); }}
          className="rounded-md px-3 py-1 text-xs text-[var(--color-muted)] transition hover:text-[var(--color-ink)]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function Board() {
  const [cards, setCards] = useState<BoardCard[]>(() => loadBoard());
  const [activeId, setActiveId] = useState<number | null>(null);
  const [editing, setEditing] = useState<BoardCard | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const reload = useCallback(() => setCards(loadBoard()), []);

  function cardsFor(status: BoardCardStatus) {
    return cards.filter((c) => c.status === status).sort((a, b) => a.sortOrder - b.sortOrder);
  }

  function handleAdd(title: string, status: BoardCardStatus) {
    addCard(title, status);
    reload();
  }

  function handleDragStart(e: DragStartEvent) {
    setActiveId(e.active.id as number);
  }

  function handleDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const { active, over } = e;
    if (!over) return;
    const activeCard = cards.find((c) => c.id === active.id);
    if (!activeCard) return;

    let targetStatus: BoardCardStatus | null = null;
    const overCard = cards.find((c) => c.id === over.id);
    if (overCard) targetStatus = overCard.status;
    else if (COLUMNS.some((col) => col.status === over.id)) targetStatus = over.id as BoardCardStatus;
    if (!targetStatus) return;

    const beforeId = overCard ? overCard.id : null;
    moveCard(activeCard.id, targetStatus, beforeId);
    reload();
  }

  const activeCard = activeId ? cards.find((c) => c.id === activeId) : null;

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((col) => {
            const colCards = cardsFor(col.status);
            return (
              <DroppableColumn key={col.status} id={col.status}>
                <div className="mb-3 flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: col.color }} />
                  <span className="text-sm font-semibold">{col.label}</span>
                  <span className="ml-auto rounded-full bg-[var(--color-paper)] px-2 py-0.5 text-xs text-[var(--color-muted)]">
                    {colCards.length}
                  </span>
                </div>
                <SortableContext items={colCards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
                  <div className="min-h-[120px] flex-1 space-y-2">
                    {colCards.map((card) => (
                      <SortableCard key={card.id} card={card} onOpen={setEditing} />
                    ))}
                  </div>
                </SortableContext>
                <InlineAdd status={col.status} onAdd={handleAdd} />
              </DroppableColumn>
            );
          })}
        </div>
        <DragOverlay>
          {activeCard ? (
            <div className="sticky border border-black/10 p-3" style={{ background: boardCardColor(activeCard) }}>
              <span className="font-hand text-base font-semibold text-black">{activeCard.title || "Untitled"}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {editing && (
        <BoardCardDrawer
          key={editing.id}
          card={editing}
          onClose={() => setEditing(null)}
          onSaved={reload}
        />
      )}
    </>
  );
}
