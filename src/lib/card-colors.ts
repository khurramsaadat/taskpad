import type { Item } from "./types";

// Whole-card background tint. Notes use a sticky-note yellow; tasks use a
// color that matches their stage dot so the wall reads at a glance.
export function cardBg(item: Item): string {
  if (item.kind === "note") return "var(--color-card-note)";
  switch (item.status) {
    case "todo": return "var(--color-card-todo)";
    case "in_progress": return "var(--color-card-progress)";
    case "waiting": return "var(--color-card-waiting)";
    case "done": return "var(--color-card-done)";
    default: return "var(--color-card)";
  }
}
