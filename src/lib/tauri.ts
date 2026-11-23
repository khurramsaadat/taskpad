import { invoke } from "@tauri-apps/api/core";
import type {
  Item,
  ItemFilter,
  NewItem,
  ItemPatch,
  ChecklistItem,
  Tag,
} from "./types";

export const api = {
  drawings: {
    save: (id: number, drawingJson: string, thumbBase64: string) =>
      invoke<void>("save_drawing", { id, drawingJson, thumbBase64 }),
    clear: (id: number) => invoke<void>("clear_drawing", { id }),
  },
  items: {
    list: (filter?: ItemFilter) => invoke<Item[]>("list_items", { filter: filter ?? null }),
    get: (id: number) => invoke<Item>("get_item", { id }),
    create: (input: NewItem) => invoke<Item>("create_item", { input }),
    update: (id: number, patch: ItemPatch) => invoke<Item>("update_item", { id, patch }),
    setStatus: (id: number, status: Item["status"] & string) =>
      invoke<Item>("set_item_status", { id, status }),
    complete: (id: number) => invoke<Item>("complete_item", { id }),
    reopen: (id: number) => invoke<Item>("reopen_item", { id }),
    pin: (id: number, pinned: boolean) => invoke<Item>("pin_item", { id, pinned }),
    archive: (id: number) => invoke<Item>("archive_item", { id }),
    delete: (id: number) => invoke<void>("delete_item", { id }),
    reorder: (id: number, beforeId: number | null, status?: string) =>
      invoke<void>("reorder_item", { id, status: status ?? null, beforeId }),
  },
  checklists: {
    list: (itemId: number) => invoke<ChecklistItem[]>("list_checklist_items", { itemId }),
    add: (itemId: number, title: string) =>
      invoke<ChecklistItem>("add_checklist_item", { itemId, title }),
    toggle: (id: number) => invoke<void>("toggle_checklist_item", { id }),
    rename: (id: number, title: string) =>
      invoke<void>("rename_checklist_item", { id, title }),
    delete: (id: number) => invoke<void>("delete_checklist_item", { id }),
  },
  tags: {
    list: () => invoke<Tag[]>("list_tags"),
    create: (name: string, color?: string) =>
      invoke<Tag>("create_tag", { name, color: color ?? null }),
    setForItem: (itemId: number, tagIds: number[]) =>
      invoke<void>("set_item_tags", { itemId, tagIds }),
    forItem: (itemId: number) => invoke<Tag[]>("item_tags", { itemId }),
  },
};