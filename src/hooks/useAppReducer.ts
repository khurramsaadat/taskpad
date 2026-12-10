import type { Item, Tag } from "@/lib/types";
import { getSetting } from "@/lib/settings";

export type View = "wall" | "board" | "today" | "templates" | "settings";
export type Filter = "all" | "checklists" | "sketches";

export interface AppState {
  items: Item[];
  archived: Item[];
  tags: Tag[];
  loading: boolean;
  error: string | null;
  view: View;
  filter: Filter;
  search: string;
  editing: Item | null;
  newNoteId: number | null;
  captureKind: "note" | "task" | null;
  paletteOpen: boolean;
  toast: string | null;
  settingsVersion: number;
  whatsNew: boolean;
  uiScale: number;
}

export type AppAction =
  | { type: "SET_DATA"; items: Item[]; archived: Item[]; tags: Tag[] }
  | { type: "SET_ERROR"; error: string }
  | { type: "SET_VIEW"; view: View }
  | { type: "SET_FILTER"; filter: Filter }
  | { type: "SET_SEARCH"; search: string }
  | { type: "EDIT_ITEM"; item: Item | null; newNoteId?: number | null }
  | { type: "OPEN_CAPTURE"; kind: "note" | "task" }
  | { type: "CLOSE_CAPTURE" }
  | { type: "TOGGLE_PALETTE" }
  | { type: "SET_PALETTE"; open: boolean }
  | { type: "TOAST"; message: string | null }
  | { type: "BUMP_SETTINGS" }
  | { type: "SHOW_WHATS_NEW"; show: boolean }
  | { type: "SET_SCALE"; scale: number };

export function createInitialState(): AppState {
  return {
    items: [],
    archived: [],
    tags: [],
    loading: true,
    error: null,
    view: "wall",
    filter: "all",
    search: "",
    editing: null,
    newNoteId: null,
    captureKind: null,
    paletteOpen: false,
    toast: null,
    settingsVersion: 0,
    whatsNew: false,
    uiScale: Number(getSetting("uiScale", "1")) || 1,
  };
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "SET_DATA":
      return { ...state, items: action.items, archived: action.archived, tags: action.tags, error: null, loading: false };
    case "SET_ERROR":
      return { ...state, error: action.error, loading: false };
    case "SET_VIEW":
      return { ...state, view: action.view };
    case "SET_FILTER":
      return { ...state, filter: action.filter };
    case "SET_SEARCH":
      return { ...state, search: action.search };
    case "EDIT_ITEM":
      return {
        ...state,
        editing: action.item,
        newNoteId: action.item === null ? null : (action.newNoteId ?? state.newNoteId),
      };
    case "OPEN_CAPTURE":
      return { ...state, captureKind: action.kind };
    case "CLOSE_CAPTURE":
      return { ...state, captureKind: null };
    case "TOGGLE_PALETTE":
      return { ...state, paletteOpen: !state.paletteOpen };
    case "SET_PALETTE":
      return { ...state, paletteOpen: action.open };
    case "TOAST":
      return { ...state, toast: action.message };
    case "BUMP_SETTINGS":
      return { ...state, settingsVersion: state.settingsVersion + 1 };
    case "SHOW_WHATS_NEW":
      return { ...state, whatsNew: action.show };
    case "SET_SCALE":
      return { ...state, uiScale: action.scale };
    default:
      return state;
  }
}
