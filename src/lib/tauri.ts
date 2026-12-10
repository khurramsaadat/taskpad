import { invoke } from "@tauri-apps/api/core";
import { browser } from "./browser-store";
import { CURATED_FONTS } from "./fonts";
import type {
  Item, ItemFilter, NewItem, ItemPatch, ChecklistItem, Tag, Template, NewTemplate, ItemEvent,
} from "./types";

const isTauri =
  typeof window !== "undefined" &&
  ("__TAURI_INTERNALS__" in window || "__TAURI__" in window);

function call<T>(name: string, args: Record<string, unknown>, fallback: () => T): Promise<T> {
  if (isTauri) return invoke<T>(name, args);
  return Promise.resolve().then(fallback);
}

export { isTauri };

export const api = {
  fonts: {
    list: () => call<string[]>("list_system_fonts", {}, () => CURATED_FONTS),
  },
  drawings: {
    save: (id: number, drawingJson: string, thumbBase64: string) =>
      call<void>("save_drawing", { id, drawingJson, thumbBase64 }, () => browser.drawings.save(id, drawingJson, thumbBase64)),
    clear: (id: number) =>
      call<void>("clear_drawing", { id }, () => browser.drawings.clear(id)),
  },
  items: {
    list: (filter?: ItemFilter) =>
      call<Item[]>("list_items", { filter: filter ?? null }, () => browser.items.list(filter)),
    get: (id: number) =>
      call<Item>("get_item", { id }, () => browser.items.get(id)),
    events: (itemId: number) =>
      call<ItemEvent[]>("list_item_events", { itemId }, () => browser.items.events(itemId)),
    create: (input: NewItem) =>
      call<Item>("create_item", { input }, () => browser.items.create(input)),
    update: (id: number, patch: ItemPatch) =>
      call<Item>("update_item", { id, patch }, () => browser.items.update(id, patch)),
    setStatus: (id: number, status: Item["status"] & string) =>
      call<Item>("set_item_status", { id, status }, () => browser.items.setStatus(id, status)),
    complete: (id: number) =>
      call<Item>("complete_item", { id }, () => browser.items.complete(id)),
    reopen: (id: number) =>
      call<Item>("reopen_item", { id }, () => browser.items.reopen(id)),
    archive: (id: number) =>
      call<Item>("archive_item", { id }, () => browser.items.archive(id)),
    delete: (id: number) =>
      call<void>("delete_item", { id }, () => browser.items.delete(id)),
    setPosition: (id: number, posX: number, posY: number, zIndex: number) =>
      call<void>("set_item_position", { id, posX, posY, zIndex }, () => browser.items.setPosition(id, posX, posY, zIndex)),
    reorder: (id: number, beforeId: number | null, status?: string) =>
      call<void>("reorder_item", { id, status: status ?? null, beforeId }, () => browser.items.reorder(id, beforeId, status)),
  },
  checklists: {
    list: (itemId: number) =>
      call<ChecklistItem[]>("list_checklist_items", { itemId }, () => browser.checklists.list(itemId)),
    add: (itemId: number, title: string) =>
      call<ChecklistItem>("add_checklist_item", { itemId, title }, () => browser.checklists.add(itemId, title)),
    toggle: (id: number) =>
      call<void>("toggle_checklist_item", { id }, () => browser.checklists.toggle(id)),
    rename: (id: number, title: string) =>
      call<void>("rename_checklist_item", { id, title }, () => browser.checklists.rename(id, title)),
    delete: (id: number) =>
      call<void>("delete_checklist_item", { id }, () => browser.checklists.delete(id)),
  },
  tags: {
    list: () => call<Tag[]>("list_tags", {}, () => browser.tags.list()),
    create: (name: string, color?: string) =>
      call<Tag>("create_tag", { name, color: color ?? null }, () => browser.tags.create(name, color)),
    setForItem: (itemId: number, tagIds: number[]) =>
      call<void>("set_item_tags", { itemId, tagIds }, () => browser.tags.setForItem(itemId, tagIds)),
    forItem: (itemId: number) =>
      call<Tag[]>("item_tags", { itemId }, () => browser.tags.forItem(itemId)),
  },
  templates: {
    list: () =>
      call<Template[]>("list_templates", {}, () => browser.templates.list()),
    upsert: (input: NewTemplate) =>
      call<Template>("upsert_template", { input }, () => browser.templates.upsert(input)),
    setActive: (id: number, active: boolean) =>
      call<void>("set_template_active", { id, active }, () => browser.templates.setActive(id, active)),
    delete: (id: number) =>
      call<void>("delete_template", { id }, () => browser.templates.delete(id)),
    generate: () =>
      call<number>("generate_recurring", {}, () => browser.templates.generate()),
  },
  settings: {
    all: () =>
      call<Record<string, string>>("get_settings", {}, () => browser.settings.all()),
    set: (key: string, value: string) =>
      call<void>("set_setting", { key, value }, () => browser.settings.set(key, value)),
    reset: () =>
      call<void>("reset_settings", {}, () => browser.settings.reset()),
  },
  data: {
    exportTo: (path: string) =>
      call<number>("export_json", { path }, () => { window.localStorage.setItem("taskpad.lastExport", browser.data.export()); return 0; }),
    importFrom: (path: string, mode: "merge" | "replace") =>
      call<number>("import_json", { path, mode }, () => 0),
    export: () =>
      call<string>("export_json", {}, () => browser.data.export()),
    import: (json: string, mode: "merge" | "replace") =>
      call<number>("import_json", { json, mode }, () => browser.data.import(json, mode)),
    backup: () =>
      call<string>("backup_now", {}, () => browser.data.backup()),
    openFolder: () =>
      call<void>("open_data_folder", {}, () => browser.data.openFolder()),
  },
};