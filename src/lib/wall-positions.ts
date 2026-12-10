const KEY = "taskpad.wall.positions";

export interface CardPos {
  x: number;
  y: number;
  z: number;
}

export type PositionMap = Record<number, CardPos>;

export function loadPositions(): PositionMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as PositionMap;
  } catch { /* ignore corrupt data */ }
  return {};
}

export function savePositions(positions: PositionMap): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, JSON.stringify(positions));
}

export function saveOne(id: number, x: number, y: number, z: number): void {
  const all = loadPositions();
  all[id] = { x, y, z };
  savePositions(all);
}
