export type ItemKind = "task" | "note";

export type ItemStatus = "todo" | "in_progress" | "waiting" | "done";

export interface Item {
  id: number;
  kind: ItemKind;
  title: string;
  body: string;
  status: ItemStatus | null;
  stage: string | null;
  waitingOn: string | null;
  location: string | null;
  priority: number;
  dueOn: string | null;
  followUpOn: string | null;
  followUpNote: string | null;
  notifiedOn: string | null;
  pinned: boolean;
  drawing: string | null;
  drawingThumb: string | null;
  checklistCount: number;
  completedAt: number | null;
  archivedAt: number | null;
  templateId: number | null;
  occurrenceOn: string | null;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface NewItem {
  kind?: ItemKind;
  title: string;
  body?: string;
  status?: ItemStatus;
  stage?: string;
  waitingOn?: string;
  location?: string;
  priority?: number;
  dueOn?: string;
  followUpOn?: string;
  followUpNote?: string;
  pinned?: boolean;
}

export interface ItemPatch {
  title?: string;
  body?: string;
  kind?: "task" | "note";
  status?: ItemStatus;
  stage?: string | null;
  waitingOn?: string | null;
  location?: string | null;
  priority?: number;
  dueOn?: string | null;
  followUpOn?: string | null;
  followUpNote?: string | null;
  pinned?: boolean;
  archived?: boolean;
}

export interface ItemFilter {
  view?: "wall" | "board" | "today" | "archive";
  kind?: ItemKind;
  status?: ItemStatus;
  search?: string;
  tag?: string;
  pinned?: boolean;
}

export interface ChecklistItem {
  id: number;
  itemId: number;
  title: string;
  done: boolean;
  sortOrder: number;
}

export interface Tag {
  id: number;
  name: string;
  color: string | null;
}