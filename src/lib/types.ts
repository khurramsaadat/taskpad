export type ItemKind = "task" | "note";

export type ItemStatus = "todo" | "in_progress" | "waiting" | "done";

export interface Item {
  id: number;
  kind: ItemKind;
  title: string;
  body: string;
  bodyHtml: string | null;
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
  color: string | null;
  checklistCount: number;
  completedAt: number | null;
  archivedAt: number | null;
  templateId: number | null;
  occurrenceOn: string | null;
  posX: number | null;
  posY: number | null;
  zIndex: number;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface NewItem {
  kind?: ItemKind;
  title: string;
  body?: string;
  bodyHtml?: string | null;
  status?: ItemStatus;
  stage?: string;
  waitingOn?: string;
  location?: string;
  priority?: number;
  dueOn?: string;
  followUpOn?: string;
  followUpNote?: string;
  pinned?: boolean;
  color?: string | null;
  posX?: number | null;
  posY?: number | null;
  zIndex?: number;
}

export interface ItemPatch {
  title?: string;
  body?: string;
  bodyHtml?: string | null;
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
  color?: string | null;
  posX?: number | null;
  posY?: number | null;
  zIndex?: number;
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

export interface Template {
  id: number;
  title: string;
  body: string;
  repeatKind: string;
  repeatN: number;
  weekdayMask: number;
  dueTime: string | null;
  active: boolean;
  lastGeneratedOn: string | null;
  createdAt: number;
}

export interface NewTemplate {
  id?: number;
  title: string;
  body?: string;
  repeatKind: string;
  repeatN?: number;
  weekdayMask?: number;
  dueTime?: string;
  active?: boolean;
}

export interface ItemEvent {
  id: number;
  itemId: number;
  kind: string;
  fromValue: string | null;
  toValue: string | null;
  body: string | null;
  at: number;
}

export interface ExportBundle {
  version: number;
  exportedAt: number;
  items: Item[];
  checklists: ChecklistItem[];
  tags: Tag[];
  itemTags: Array<[number, number]>;
  templates: Template[];
  settings: Array<[string, string]>;
}