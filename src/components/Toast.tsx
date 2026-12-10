"use client";

export interface UndoSnapshot {
  canUndo: boolean;
  canRedo: boolean;
  lastLabel: string;
  redoLabel: string;
}

interface Props {
  message: string;
  undoState: UndoSnapshot;
  onUndoRedo: () => void;
}

export default function Toast({ message, undoState, onUndoRedo }: Props) {
  return (
    <div className="fixed bottom-4 left-1/2 z-[80] flex -translate-x-1/2 items-center gap-3 rounded-lg bg-[var(--color-ink)] px-4 py-2 text-sm text-[var(--color-paper)] shadow-lg">
      <span>{message}</span>
      {(undoState.canUndo || undoState.canRedo) && (
        <button
          onClick={onUndoRedo}
          className="rounded bg-[var(--color-paper)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink)]"
        >
          {undoState.canUndo ? "Undo" : "Redo"}
        </button>
      )}
    </div>
  );
}
