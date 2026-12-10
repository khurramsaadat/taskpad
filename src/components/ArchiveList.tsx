"use client";

import type { Item } from "@/lib/types";

interface Props {
  items: Item[];
  onUnarchive: (item: Item) => void;
}

export default function ArchiveList({ items, onUnarchive }: Props) {
  if (items.length === 0) return null;
  return (
    <details className="mt-6">
      <summary className="cursor-pointer text-sm text-[var(--color-muted)]">
        Archive ({items.length})
      </summary>
      <div className="mt-2 space-y-2">
        {items.map((item) => (
          <div key={item.id} className="flex items-center justify-between rounded-lg border border-[var(--color-line)] bg-[var(--color-card)] p-3 text-sm">
            <span>{item.title}</span>
            <button onClick={() => onUnarchive(item)} className="text-xs text-[var(--color-status-progress)]">Restore</button>
          </div>
        ))}
      </div>
    </details>
  );
}
