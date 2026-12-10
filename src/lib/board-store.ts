const KEY = "taskpad.board.cards";

export type BoardCardStatus = "todo" | "in_progress" | "waiting" | "done";

export interface BoardCard {
  id: number;
  title: string;
  body: string;
  status: BoardCardStatus;
  waitingOn: string | null;
  color: string | null;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

let _nextId = 1;

function now() { return Date.now(); }

export function loadBoard(): BoardCard[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const cards = JSON.parse(raw) as BoardCard[];
      if (cards.length > 0) {
        _nextId = Math.max(...cards.map((c) => c.id)) + 1;
      }
      return cards;
    }
  } catch { /* ignore corrupt data */ }
  return [];
}

export function saveBoard(cards: BoardCard[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, JSON.stringify(cards));
}

export function addCard(title: string, status: BoardCardStatus): BoardCard {
  const cards = loadBoard();
  const colCards = cards.filter((c) => c.status === status);
  const maxSort = colCards.length > 0 ? Math.max(...colCards.map((c) => c.sortOrder)) : 0;
  const card: BoardCard = {
    id: _nextId++,
    title,
    body: "",
    status,
    waitingOn: null,
    color: null,
    sortOrder: maxSort + 1,
    createdAt: now(),
    updatedAt: now(),
  };
  cards.push(card);
  saveBoard(cards);
  return card;
}

export function updateCard(id: number, patch: Partial<BoardCard>): void {
  const cards = loadBoard();
  const idx = cards.findIndex((c) => c.id === id);
  if (idx < 0) return;
  Object.assign(cards[idx], patch, { updatedAt: now() });
  saveBoard(cards);
}

export function deleteCard(id: number): void {
  const cards = loadBoard().filter((c) => c.id !== id);
  saveBoard(cards);
}

export function moveCard(id: number, newStatus: BoardCardStatus, beforeId: number | null): void {
  const cards = loadBoard();
  const card = cards.find((c) => c.id === id);
  if (!card) return;

  card.status = newStatus;
  card.updatedAt = now();

  const colCards = cards.filter((c) => c.status === newStatus && c.id !== id).sort((a, b) => a.sortOrder - b.sortOrder);

  if (beforeId) {
    const beforeIdx = colCards.findIndex((c) => c.id === beforeId);
    if (beforeIdx >= 0) {
      const beforeSort = colCards[beforeIdx].sortOrder;
      const prevSort = beforeIdx > 0 ? colCards[beforeIdx - 1].sortOrder : beforeSort - 1;
      card.sortOrder = (prevSort + beforeSort) / 2;
    } else {
      card.sortOrder = colCards.length > 0 ? Math.max(...colCards.map((c) => c.sortOrder)) + 1 : 0;
    }
  } else {
    card.sortOrder = colCards.length > 0 ? Math.max(...colCards.map((c) => c.sortOrder)) + 1 : 0;
  }

  saveBoard(cards);
}
