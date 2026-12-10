// Browser fallback data layer — mirrors the Tauri/Rust command surface using localStorage.
// Used only when running in a plain browser (e.g. the Netlify site).

import type {
  Item, ItemFilter, NewItem, ItemPatch, ChecklistItem, Tag,
  Template, NewTemplate, ItemEvent,
} from "./types";

const KEY = "taskpad.browser.v1";

// In-memory cache — avoids re-parsing the full state from localStorage on
// every API call. Invalidated on cross-tab writes via the storage event.
let _cache: State | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => { if (e.key === KEY) _cache = null; });
}

/** Clear the in-memory cache (exposed for tests). */
export function _resetCache() { _cache = null; }

interface State {
  items: Item[];
  checklists: ChecklistItem[];
  tags: Tag[];
  itemTags: Array<[number, number]>;
  templates: Template[];
  settings: Record<string, string>;
  events: ItemEvent[];
  nextId: number;
}

function dateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const now = () => Date.now();

// Thumbnails are stored as raw base64 in both the browser store and the desktop
// DB; old browser saves may contain a full data: URL, so strip it on load.
function normalizeThumb(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  return value.startsWith("data:") ? (value.split(",")[1] || null) : value;
}

function makeItem(p: Partial<Item> & { title: string }): Item {
  return {
    id: 0, kind: p.kind ?? "note", title: p.title, body: p.body ?? "",
    bodyHtml: p.bodyHtml || null,
    status: p.kind === "task" ? (p.status ?? "todo") : null,
    stage: p.stage ?? null, waitingOn: p.waitingOn ?? null, location: p.location ?? null,
    priority: p.priority ?? 1, dueOn: p.dueOn ?? null, followUpOn: p.followUpOn ?? null,
    followUpNote: p.followUpNote ?? null, notifiedOn: p.notifiedOn ?? null,
    pinned: p.pinned ?? false, drawing: p.drawing ?? null, drawingThumb: normalizeThumb(p.drawingThumb),
    color: p.color || null,
    posX: p.posX ?? null, posY: p.posY ?? null, zIndex: p.zIndex ?? 0,
    checklistCount: p.checklistCount ?? 0, completedAt: p.completedAt ?? null,
    archivedAt: p.archivedAt ?? null, templateId: p.templateId ?? null,
    occurrenceOn: p.occurrenceOn ?? null, sortOrder: p.sortOrder ?? 0,
    createdAt: p.createdAt ?? now(), updatedAt: p.updatedAt ?? now(),
  };
}

function seed(): State {
  const s: State = {
    items: [], checklists: [], tags: [], itemTags: [], templates: [], settings: {}, events: [], nextId: 100,
  };
  const add = (p: Partial<Item> & { title: string }) => {
    const it = makeItem(p);
    it.id = s.nextId++;
    s.items.push(it);
    return it;
  };

  add({ kind: "note", title: "Labels to look up", body: "OpenCode\nToken Router · OpenRouter\nfreebuff", pinned: false });
  add({ kind: "note", title: "After Effects shortcuts", body: "Scale layer to comp size: Alt+F\nFit to comp: Ctrl+Alt+F\nPre-compose: Ctrl+Shift+C", pinned: false });
  const leave = add({ kind: "task", title: "Apply for annual leave", body: "Forms submitted, waiting on manager approval.", status: "in_progress", stage: "Forms submitted", waitingOn: "Manager", followUpOn: dateOffset(3), dueOn: dateOffset(7) });
  const laundry = add({ kind: "task", title: "Clothes at laundry", body: "Sparkle Laundry, ready Friday.", status: "waiting", waitingOn: "Sparkle Laundry", followUpOn: dateOffset(3) });
  const money = add({ kind: "note", title: "Money for Ahmed", body: "Save 200 THB from Oct, Nov and Dec salary. Give 600 when we meet.", dueOn: dateOffset(30) });
  add({ kind: "note", title: "Gemini subscription", body: "Yearly renewal · 1,999 THB", dueOn: dateOffset(19), followUpOn: dateOffset(14) });
  add({ kind: "task", title: "Renew car insurance", body: "Check quotes online.", status: "todo", dueOn: dateOffset(7) });
  add({ kind: "task", title: "Book dentist", status: "todo" });
  const tax = add({ kind: "task", title: "Sort tax papers", status: "in_progress" });
  add({ kind: "note", title: "Weekend ideas", body: "Museum, new ramen place" });
  add({ kind: "note", title: "Desk sketch", body: "Quick layout sketch", drawing: JSON.stringify({ v: 1, w: 1600, h: 1000, objects: [
    { id: "a", type: "stroke", tool: "pen", color: "#3b73c9", size: 5, points: [[100, 120, 0.5], [300, 160, 0.6], [500, 120, 0.5]] },
    { id: "b", type: "shape", shape: "arrow", x1: 200, y1: 200, x2: 500, y2: 250, color: "#c58a20", size: 4 },
  ] }) });
  add({ kind: "task", title: "Pay electricity bill", status: "done", completedAt: now() - 86400000 });

  const cl = (itemId: number, title: string, done: boolean) => {
    s.checklists.push({ id: s.nextId++, itemId, title, done, sortOrder: s.checklists.length });
  };
  cl(laundry.id, "Drop off bag", true);
  cl(laundry.id, "Pick up Friday", false);
  cl(money.id, "Oct salary — 200 THB", true);
  cl(money.id, "Nov salary — 200 THB", true);
  cl(money.id, "Dec salary — 200 THB", false);
  cl(tax.id, "Collect receipts", true);
  cl(tax.id, "Fill online form", false);
  s.items.forEach((it) => (it.checklistCount = s.checklists.filter((c) => c.itemId === it.id).length));

  const tagNames = ["home", "work", "money", "reference"];
  tagNames.forEach((name, i) => s.tags.push({ id: i + 1, name, color: null }));
  s.itemTags.push([leave.id, 2], [money.id, 3], [s.items[1].id, 4], [laundry.id, 1]);

  s.templates.push({
    id: 1, title: "Water the plants", body: "", repeatKind: "daily", repeatN: 1,
    weekdayMask: 127, dueTime: null, active: true, lastGeneratedOn: null, createdAt: now(),
  });
  s.settings = { theme: "system", noteReviewDays: "60", dueLeadDays: "14", captureDefault: "note" };
  return s;
}

function load(): State {
  if (_cache) return _cache;
  if (typeof window === "undefined") return seed();
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<State>;
      _cache = {
        items: Array.isArray(parsed.items)
          ? parsed.items.map((it) => ({
              ...it,
              drawingThumb: normalizeThumb(it.drawingThumb),
              color: it.color || null,
              bodyHtml: it.bodyHtml || null,
              posX: typeof it.posX === "number" ? it.posX : null,
              posY: typeof it.posY === "number" ? it.posY : null,
              zIndex: typeof it.zIndex === "number" ? it.zIndex : 0,
            }))
          : [],
        checklists: Array.isArray(parsed.checklists) ? parsed.checklists : [],
        tags: Array.isArray(parsed.tags) ? parsed.tags : [],
        itemTags: Array.isArray(parsed.itemTags) ? parsed.itemTags : [],
        templates: Array.isArray(parsed.templates) ? parsed.templates : [],
        settings: parsed.settings && typeof parsed.settings === "object" ? parsed.settings : {},
        events: Array.isArray(parsed.events) ? parsed.events : [],
        nextId: Number(parsed.nextId) || 100,
      } as State;
      return _cache;
    }
  } catch {
    // ignore corrupt storage and reseed
  }
  const s = seed();
  save(s);
  return s;
}

function save(s: State) {
  _cache = s;
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, JSON.stringify(s));
}

function uid(s: State) { return s.nextId++; }
function touch(it: Item) { it.updatedAt = now(); return it; }
function log(s: State, itemId: number, kind: string, from?: string | null, to?: string | null, body?: string | null) {
  s.events.push({ id: s.nextId++, itemId, kind, fromValue: from ?? null, toValue: to ?? null, body: body ?? null, at: now() });
  if (s.events.length > 2000) s.events.splice(0, s.events.length - 2000);
}
function withCounts(s: State, it: Item): Item {
  it.checklistCount = s.checklists.filter((c) => c.itemId === it.id).length;
  return it;
}

function matchesToday(it: Item, today: string): boolean {
  const notDone = it.status !== "done" && !it.archivedAt;
  if (it.kind === "task" && notDone && (it.dueOn === null || it.dueOn <= today)) return true;
  if (it.dueOn && it.dueOn <= today && it.dueOn >= dateOffset(-14) && it.status !== "done" && !it.archivedAt) return true;
  if (it.followUpOn && it.followUpOn <= today && !it.archivedAt) return true;
  return false;
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const browser = {
  isBrowser: typeof window !== "undefined" && !("__TAURI_INTERNALS__" in window) && !("__TAURI__" in window),

  items: {
    list(filter?: ItemFilter): Item[] {
      const s = load();
      let list = s.items.slice();
      const v = filter?.view ?? "wall";
      if (v === "archive") list = list.filter((i) => !!i.archivedAt);
      else if (v === "board") list = list.filter((i) => i.kind === "task" && !i.archivedAt);
      else if (v === "today") list = list.filter((i) => matchesToday(i, todayStr()));
      else list = list.filter((i) => !i.archivedAt);
      if (filter?.kind) list = list.filter((i) => i.kind === filter.kind);
      if (filter?.status) list = list.filter((i) => i.status === filter.status);
      if (filter?.search) {
        const q = filter.search.toLowerCase();
        list = list.filter((i) => i.title.toLowerCase().includes(q) || i.body.toLowerCase().includes(q));
      }
      if (filter?.tag) {
        const tag = s.tags.find((t) => t.name === filter.tag);
        list = list.filter((i) => tag && s.itemTags.some(([a, b]) => a === i.id && b === tag.id));
      }
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
      return list.map((i) => withCounts(s, i));
    },
    get(id: number): Item {
      const s = load();
      const it = s.items.find((i) => i.id === id);
      if (!it) throw new Error(`item ${id} not found`);
      return withCounts(s, it);
    },
    events(itemId: number): ItemEvent[] {
      return load().events.filter((e) => e.itemId === itemId).sort((a, b) => b.at - a.at);
    },
    create(input: NewItem): Item {
      const s = load();
      const it = makeItem({ ...input, kind: input.kind ?? "note" } as Partial<Item> & { title: string });
      it.id = uid(s);
      s.items.push(it);
      log(s, it.id, "created", null, it.title);
      save(s);
      return withCounts(s, it);
    },
    update(id: number, patch: ItemPatch): Item {
      const s = load();
      const it = s.items.find((i) => i.id === id);
      if (!it) throw new Error(`item ${id} not found`);
      const beforeJson = JSON.stringify(it);
      (Object.keys(patch) as Array<keyof ItemPatch>).forEach((k) => {
        const v: unknown = patch[k];
        if (k === "archived") {
          it.archivedAt = v ? now() : null;
          return;
        }
        if (k === "status") it.status = v as Item["status"];
        else if (k === "color") it.color = (v as string) || null;
        else if (k === "bodyHtml") it.bodyHtml = (v as string) || null;
        else if (k === "kind") {
          it.kind = v as Item["kind"];
          if (it.kind === "note") { it.status = null; it.completedAt = null; }
          else if (!it.status) it.status = "todo";
        } else (it as unknown as Record<string, unknown>)[k === "waitingOn" ? "waitingOn" : k] = v;
      });
      log(s, id, "note", "edited", beforeJson);
      touch(it);
      save(s);
      return withCounts(s, it);
    },
    setStatus(id: number, status: Item["status"]): Item {
      const s = load();
      const it = s.items.find((i) => i.id === id)!;
      const old = it.status;
      if (it.kind === "note") it.kind = "task";
      it.status = status;
      it.completedAt = status === "done" ? now() : null;
      if (status === "done") it.followUpOn = null;
      log(s, id, status === "done" ? "completed" : "status", old, status);
      touch(it);
      save(s);
      return withCounts(s, it);
    },
    complete(id: number) { return this.setStatus(id, "done"); },
    reopen(id: number) { return this.setStatus(id, "todo"); },
    archive(id: number): Item { return this.update(id, { archived: true }); },
    delete(id: number): void {
      const s = load();
      s.items = s.items.filter((i) => i.id !== id);
      s.checklists = s.checklists.filter((c) => c.itemId !== id);
      s.itemTags = s.itemTags.filter(([a]) => a !== id);
      save(s);
    },
    setPosition(id: number, posX: number, posY: number, zIndex: number): void {
      const s = load();
      const it = s.items.find((i) => i.id === id);
      if (!it) return;
      it.posX = posX;
      it.posY = posY;
      it.zIndex = zIndex;
      save(s);
    },
    reorder(id: number, beforeId: number | null, _status?: string): void { void _status;
      const s = load();
      const before = beforeId ? s.items.find((i) => i.id === beforeId) : undefined;
      const it = s.items.find((i) => i.id === id)!;
      it.sortOrder = before ? before.sortOrder - 1 : Math.max(0, ...s.items.map((i) => i.sortOrder)) + 1;
      save(s);
    },
  },

  checklists: {
    list(itemId: number): ChecklistItem[] {
      return load().checklists.filter((c) => c.itemId === itemId).sort((a, b) => a.sortOrder - b.sortOrder);
    },
    add(itemId: number, title: string): ChecklistItem {
      const s = load();
      const c: ChecklistItem = { id: uid(s), itemId, title, done: false, sortOrder: s.checklists.filter((x) => x.itemId === itemId).length };
      s.checklists.push(c); save(s); return c;
    },
    toggle(id: number): void {
      const s = load(); const c = s.checklists.find((x) => x.id === id); if (c) c.done = !c.done; save(s);
    },
    rename(id: number, title: string): void {
      const s = load(); const c = s.checklists.find((x) => x.id === id); if (c) c.title = title; save(s);
    },
    delete(id: number): void {
      const s = load(); s.checklists = s.checklists.filter((c) => c.id !== id); save(s);
    },
  },

  tags: {
    list(): Tag[] { return load().tags.slice(); },
    create(name: string, color?: string): Tag {
      const s = load();
      let t = s.tags.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!t) { t = { id: uid(s), name, color: color ?? null }; s.tags.push(t); save(s); }
      return t;
    },
    setForItem(itemId: number, tagIds: number[]): void {
      const s = load();
      s.itemTags = s.itemTags.filter(([a]) => a !== itemId);
      tagIds.forEach((b) => s.itemTags.push([itemId, b]));
      save(s);
    },
    forItem(itemId: number): Tag[] {
      const s = load();
      return s.itemTags.filter(([a]) => a === itemId).map(([, b]) => s.tags.find((t) => t.id === b)).filter(Boolean) as Tag[];
    },
  },

  drawings: {
    save(id: number, drawingJson: string, thumbBase64: string): void {
      const s = load(); const it = s.items.find((i) => i.id === id)!;
      it.drawing = drawingJson;
      it.drawingThumb = thumbBase64 || null;
      touch(it); save(s);
    },
    clear(id: number): void {
      const s = load(); const it = s.items.find((i) => i.id === id)!;
      it.drawing = null; it.drawingThumb = null; touch(it); save(s);
    },
  },

  templates: {
    list(): Template[] { return load().templates.slice(); },
    upsert(input: NewTemplate): Template {
      const s = load();
      let t: Template;
      if (input.id) {
        const old = s.templates.find((x) => x.id === input.id)!;
        t = { ...old, title: input.title, body: input.body ?? old.body, repeatKind: input.repeatKind,
          repeatN: input.repeatN ?? 1, weekdayMask: input.weekdayMask ?? 127, dueTime: input.dueTime ?? null,
          active: input.active ?? true };
        s.templates = s.templates.map((x) => (x.id === t.id ? t : x));
      } else {
        t = { id: uid(s), title: input.title, body: input.body ?? "", repeatKind: input.repeatKind,
          repeatN: input.repeatN ?? 1, weekdayMask: input.weekdayMask ?? 127, dueTime: input.dueTime ?? null,
          active: input.active ?? true, lastGeneratedOn: null, createdAt: now() };
        s.templates.push(t);
      }
      save(s); return t;
    },
    setActive(id: number, active: boolean): void {
      const s = load(); const t = s.templates.find((x) => x.id === id); if (t) t.active = active; save(s);
    },
    delete(id: number): void { const s = load(); s.templates = s.templates.filter((t) => t.id !== id); save(s); },
    generate(): number {
      const s = load(); const today = todayStr(); let changed = 0;
      const wd = 1 << ((new Date().getDay() + 6) % 7);
      s.templates.filter((t) => t.active).forEach((t) => {
        let fire = true;
        if (t.repeatKind === "weekly") fire = (t.weekdayMask & wd) !== 0;
        if (t.repeatKind === "weekdays") fire = (t.weekdayMask & wd) !== 0 && (t.weekdayMask & 31) !== 0;
        if (!fire) return;
        const existing = s.items.filter((i) => i.templateId === t.id).sort((a, b) => (b.occurrenceOn ?? "").localeCompare(a.occurrenceOn ?? ""))[0];
        if (!existing || existing.occurrenceOn === today) {
          if (!existing) {
            const it = makeItem({ title: t.title, body: t.body, kind: "task", status: "todo", templateId: t.id, occurrenceOn: today, dueOn: t.dueTime ?? undefined } as never);
            it.id = uid(s); s.items.push(it); changed++;
          }
        } else if (existing.status !== "done") {
          existing.occurrenceOn = today; touch(existing); changed++;
        } else {
          const it = makeItem({ title: t.title, body: t.body, kind: "task", status: "todo", templateId: t.id, occurrenceOn: today, dueOn: t.dueTime ?? undefined } as never);
          it.id = uid(s); s.items.push(it); changed++;
        }
        t.lastGeneratedOn = today;
      });
      save(s); return changed;
    },
  },

  settings: {
    all(): Record<string, string> {
      return { ...load().settings };
    },
    set(key: string, value: string): void {
      const s = load();
      s.settings[key] = value;
      save(s);
    },
    reset(): void {
      const s = load();
      s.settings = {
        close_to_tray: "true", start_with_windows: "false", notifications: "true",
        archiveNudge: "true", autoUpdateCheck: "true", showWhatsNew: "true",
        globalHotkey: "true", undoEnabled: "true",
        dailyNotes: "false", openDailyNote: "false", dueLeadDays: "14", noteReviewDays: "60",
      };
      save(s);
    },
  },

  data: {
    // Export in the SAME snake_case shape the Rust/desktop app uses.
    export(): string {
      const s = load();
      const snakeItem = (i: Item) => ({
        id: i.id, kind: i.kind, title: i.title, body: i.body, body_html: i.bodyHtml, status: i.status,
        stage: i.stage, waiting_on: i.waitingOn, location: i.location, priority: i.priority,
        due_on: i.dueOn, follow_up_on: i.followUpOn, follow_up_note: i.followUpNote,
        notified_on: i.notifiedOn, pinned: i.pinned ? 1 : 0, drawing: i.drawing,
        color: i.color,
        pos_x: i.posX, pos_y: i.posY, z_index: i.zIndex,
        completed_at: i.completedAt, archived_at: i.archivedAt, template_id: i.templateId,
        occurrence_on: i.occurrenceOn, sort_order: i.sortOrder,
        created_at: i.createdAt, updated_at: i.updatedAt,
      });
      const snakeCheck = (c: ChecklistItem) => ({
        id: c.id, item_id: c.itemId, title: c.title, done: c.done ? 1 : 0, sort_order: c.sortOrder,
      });
      const snakeTemplate = (t: Template) => ({
        id: t.id, title: t.title, body: t.body, repeat_kind: t.repeatKind, repeat_n: t.repeatN,
        weekday_mask: t.weekdayMask, due_time: t.dueTime, active: t.active ? 1 : 0,
        last_generated_on: t.lastGeneratedOn, created_at: t.createdAt,
      });
      const bundle = {
        version: 1,
        exported_at: now(),
        items: s.items.map(snakeItem),
        checklists: s.checklists.map(snakeCheck),
        tags: s.tags,
        item_tags: s.itemTags,
        templates: s.templates.map(snakeTemplate),
        settings: Object.entries(s.settings).map(([k, v]) => [k, v] as [string, string]),
      };
      return JSON.stringify(bundle, null, 2);
    },

    // Accept BOTH the desktop snake_case format and our own camelCase format.
    import(json: string, mode: "merge" | "replace"): number {
      const raw = JSON.parse(json) as Record<string, unknown>;
      const arr = (k: string) => (Array.isArray(raw[k]) ? raw[k] as Array<Record<string, unknown>> : []);
      const camel = (v: Record<string, unknown>) => {
        const g = (a: string, b: string) => v[a] !== undefined ? v[a] : v[b];
        return {
          id: Number(g("id", "id")), kind: (g("kind", "kind") as Item["kind"]) ?? "note",
          title: String(g("title", "title") ?? ""), body: String(g("body", "body") ?? ""),
          bodyHtml: (g("body_html", "bodyHtml") as string) || null,
          status: (g("status", "status") as Item["status"]) ?? null,
          stage: (g("stage", "stage") as string) ?? null,
          waitingOn: (g("waiting_on", "waitingOn") as string) ?? null,
          location: (g("location", "location") as string) ?? null,
          priority: Number(g("priority", "priority") ?? 1),
          dueOn: (g("due_on", "dueOn") as string) ?? null,
          followUpOn: (g("follow_up_on", "followUpOn") as string) ?? null,
          followUpNote: (g("follow_up_note", "followUpNote") as string) ?? null,
          notifiedOn: (g("notified_on", "notifiedOn") as string) ?? null,
          pinned: Boolean(g("pinned", "pinned")),
          drawing: (g("drawing", "drawing") as string) ?? null,
          color: (g("color", "color") as string) || null,
          drawingThumb: normalizeThumb(g("drawing_thumb", "drawingThumb")),
          posX: typeof g("pos_x", "posX") === "number" ? (g("pos_x", "posX") as number) : null,
          posY: typeof g("pos_y", "posY") === "number" ? (g("pos_y", "posY") as number) : null,
          zIndex: Number(g("z_index", "zIndex") ?? 0),
          completedAt: (g("completed_at", "completedAt") as number) ?? null,
          archivedAt: (g("archived_at", "archivedAt") as number) ?? null,
          templateId: (g("template_id", "templateId") as number) ?? null,
          occurrenceOn: (g("occurrence_on", "occurrenceOn") as string) ?? null,
          sortOrder: Number(g("sort_order", "sortOrder") ?? 0),
          createdAt: Number(g("created_at", "createdAt") ?? now()),
          updatedAt: Number(g("updated_at", "updatedAt") ?? now()),
          checklistCount: 0,
        } as Item;
      };
      const camelCheck = (v: Record<string, unknown>): ChecklistItem => ({
        id: Number(v.id), itemId: Number(v.item_id ?? v.itemId),
        title: String(v.title ?? ""), done: Boolean(v.done), sortOrder: Number(v.sort_order ?? v.sortOrder ?? 0),
      });
      const camelTemplate = (v: Record<string, unknown>): Template => ({
        id: Number(v.id), title: String(v.title ?? ""), body: String(v.body ?? ""),
        repeatKind: String(v.repeat_kind ?? v.repeatKind ?? "daily"),
        repeatN: Number(v.repeat_n ?? v.repeatN ?? 1),
        weekdayMask: Number(v.weekday_mask ?? v.weekdayMask ?? 127),
        dueTime: (v.due_time ?? v.dueTime ?? null) as string | null,
        active: Boolean(v.active),
        lastGeneratedOn: (v.last_generated_on ?? v.lastGeneratedOn ?? null) as string | null,
        createdAt: Number(v.created_at ?? v.createdAt ?? now()),
      });

      const s = mode === "replace"
        ? { items: [], checklists: [], tags: [], itemTags: [], templates: [], settings: {}, events: [], nextId: 100 } as State
        : load();
      arr("tags").forEach((t) => {
        const tag: Tag = { id: Number(t.id), name: String(t.name), color: (t.color as string) ?? null };
        if (!s.tags.some((x) => x.id === tag.id)) s.tags.push(tag);
      });
      arr("items").forEach((it) => {
        const item = camel(it);
        const idx = s.items.findIndex((x) => x.id === item.id);
        if (idx >= 0) s.items[idx] = item; else s.items.push(item);
      });
      arr("checklists").forEach((c) => {
        const check = camelCheck(c);
        if (!s.checklists.some((x) => x.id === check.id)) s.checklists.push(check);
      });
      const pairs = (Array.isArray(raw.item_tags) ? raw.item_tags : Array.isArray(raw.itemTags) ? raw.itemTags : []) as Array<[number, number]>;
      pairs.forEach(([a, b]) => { if (!s.itemTags.some(([x, y]) => x === a && y === b)) s.itemTags.push([a, b]); });
      arr("templates").forEach((t) => {
        const tmpl = camelTemplate(t);
        if (!s.templates.some((x) => x.id === tmpl.id)) s.templates.push(tmpl);
      });
      const settingsArr = (Array.isArray(raw.settings) ? raw.settings : []) as Array<[string, string]>;
      settingsArr.forEach(([k, v]) => { s.settings[k] = String(v); });
      s.items.forEach((it) => (it.checklistCount = s.checklists.filter((c) => c.itemId === it.id).length));
      s.nextId = Math.max(s.nextId, ...s.items.map((i) => i.id), ...s.checklists.map((c) => c.id), 100) + 1;
      save(s);
      return arr("items").length;
    },
    backup(): string { return "Browser data is stored in this browser's localStorage."; },
    openFolder(): void { /* not available in browser */ },
  },
};