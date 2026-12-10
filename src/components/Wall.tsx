"use client";

import { useMemo, useState } from "react";
import DOMPurify from "dompurify";
import { cardColor, cardRotation } from "@/lib/card-colors";
import { renderMarkdown } from "@/lib/markdown";
import type { Item, Tag } from "@/lib/types";
import type { Filter } from "@/hooks/useAppReducer";

interface Props {
  items: Item[];
  tags: Tag[];
  search: string;
  filter: Filter;
  archiveNudge: boolean;
  onFilterChange: (f: Filter) => void;
  onSearchChange: (s: string) => void;
  onEdit: (item: Item) => void;
}

export default function Wall({ items, tags, search, filter, archiveNudge, onFilterChange, onSearchChange, onEdit }: Props) {
  const filtered = useMemo(() => {
    let list = items;
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (i) => i.title.toLowerCase().includes(q) || i.body.toLowerCase().includes(q),
      );
    }
    switch (filter) {
      case "checklists":
        return list.filter((i) => i.checklistCount > 0);
      case "sketches":
        return list.filter((i) => !!i.drawing);
      default:
        return list;
    }
  }, [items, filter, search]);

  const [mountedAt] = useState(() => Date.now());
  const staleNotes = useMemo(() => {
    if (!archiveNudge) return [];
    const cutoff = mountedAt - 60 * 24 * 60 * 60 * 1000;
    return items.filter((i) => i.kind === "note" && i.createdAt < cutoff);
  }, [items, archiveNudge, mountedAt]);

  return (
    <>
      {staleNotes.length > 0 && (
        <div className="mb-4 rounded-lg border border-[var(--color-status-waiting)]/40 bg-[var(--color-status-waiting)]/10 p-3 text-sm">
          <strong>{staleNotes.length} note{staleNotes.length > 1 ? "s" : ""}</strong> untouched
          for over 60 days.{" "}
          <button onClick={() => onFilterChange("all")} className="underline">
            Review
          </button>
        </div>
      )}

      {(tags.some((t) => t.name.startsWith("@")) || tags.some((t) => t.name.startsWith("+"))) && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg bg-[var(--color-card)]/60 p-2 text-xs">
          {(["@", "+"] as const).map((prefix) => {
            const group = tags.filter((t) => t.name.startsWith(prefix));
            if (group.length === 0) return null;
            return (
              <div key={prefix} className="flex flex-wrap items-center gap-1">
                <span className="font-bold uppercase tracking-wider text-[var(--color-muted)]">
                  {prefix === "@" ? "Contexts" : "Spaces"}
                </span>
                {group.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => onSearchChange(t.name)}
                    className={`rounded-full border px-2 py-0.5 ${search === t.name ? "border-[var(--color-status-progress)]" : "border-[var(--color-line)]"}`}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {(["all", "checklists", "sketches"] as Filter[]).map((f) => (
          <button
            key={f}
            onClick={() => onFilterChange(f)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              filter === f
                ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
                : "bg-[var(--color-card)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
            }`}
          >
            {f === "all" ? "All" : f === "checklists" ? "Checklists" : "Sketches"}
            {f === "all" ? ` · ${items.length}` : ""}
          </button>
        ))}
      </div>

      {filtered.length === 0 && (
        <p className="text-[var(--color-muted)]">Nothing matches this filter.</p>
      )}

      <div className="columns-2 gap-3 md:columns-3 lg:columns-4 xl:columns-5 2xl:columns-6">
        {filtered.map((item) => (
          <article
            key={item.id}
            onDoubleClick={() => onEdit(item)}
            className="sticky group mb-4 break-inside-avoid border border-black/10 p-4"
            style={{ background: cardColor(item), transform: `rotate(${cardRotation(item)})` }}
          >
            <div className="mb-2 flex items-start justify-end text-black">
              <span className="text-[10px]" title={`Edited ${new Date(item.updatedAt).toLocaleString()}`}>
                {new Date(item.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
              </span>
            </div>
            {item.bodyHtml ? (
              <div className="card-body font-hand text-[15px] leading-relaxed text-black"
                dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(item.bodyHtml) }} />
            ) : item.body ? (
              <div className="card-body font-hand text-[15px] leading-relaxed text-black"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(item.body) }} />
            ) : null}
            {item.drawingThumb && (
              <img
                src={`data:image/webp;base64,${item.drawingThumb}`}
                alt="sketch"
                className="mt-2 w-full rounded-md border border-[var(--color-line)]"
              />
            )}
          </article>
        ))}
      </div>
    </>
  );
}
