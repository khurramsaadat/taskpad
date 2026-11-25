import type { Item } from "./types";

// Real sticky-note colors sampled from the reference image. Each card gets a
// stable color derived from its id, so the wall looks like a scattered desk of notes.
const STICKY = [
  "var(--sticky-yellow)",
  "var(--sticky-orange)",
  "var(--sticky-pink)",
  "var(--sticky-blue)",
  "var(--sticky-green)",
];

export const CARD_PALETTE = STICKY;

export function cardColor(item: Item): string {
  if (item.color) return item.color;
  const n = Math.abs(item.id) % STICKY.length;
  return STICKY[n];
}

// Slight, stable rotation so notes look hand-placed (max ±1.5deg).
export function cardRotation(item: Item): string {
  const n = ((item.id * 37) % 100) / 100; // 0..0.99
  return `${(n * 3 - 1.5).toFixed(2)}deg`;
}
