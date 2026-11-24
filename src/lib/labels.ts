import type { ItemStatus } from "./types";

export const STATUS_LABEL: Record<ItemStatus, string> = {
  todo: "Not started",
  in_progress: "In progress",
  waiting: "Waiting",
  done: "Done",
};

export const STATUS_CYCLE: ItemStatus[] = ["todo", "in_progress", "waiting", "done"];
