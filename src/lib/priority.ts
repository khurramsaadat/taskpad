export type Priority = 0 | 1 | 2 | 3;

export const PRIORITY_LABEL: Record<Priority, string> = {
  0: "Low",
  1: "Normal",
  2: "High",
  3: "Urgent",
};

export const PRIORITY_COLOR: Record<Priority, string> = {
  0: "var(--color-muted)",
  1: "var(--color-status-todo)",
  2: "var(--color-status-waiting)",
  3: "#c0392b",
};

export function parsePriority(value: unknown): Priority {
  const n = Number(value);
  if (n === 0 || n === 1 || n === 2 || n === 3) return n;
  return 1;
}

// Natural-language capture: extracts title, priority, tags, contexts, projects,
// due date, follow-up date, and waiting-on from a single line.
export interface ParsedCapture {
  title: string;
  priority: Priority;
  tags: string[];
  dueOn: string | null;
  followUpOn: string | null;
  waitingOn: string | null;
}

const PRIORITY_TOKENS: Record<string, Priority> = {
  "!low": 0, "!normal": 1, "!high": 2, "!urgent": 3,
  "!!": 3, "!": 2,
};

function dateFromToken(token: string): string | null {
  const t = token.toLowerCase();
  const d = new Date();
  const fmt = (x: Date) =>
    `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;

  if (t === "today") return fmt(d);
  if (t === "tomorrow" || t === "tmr") {
    d.setDate(d.getDate() + 1);
    return fmt(d);
  }
  const rel = t.match(/^\+(\d+)d$/);
  if (rel) {
    d.setDate(d.getDate() + Number(rel[1]));
    return fmt(d);
  }
  // weekday name, next occurrence
  const weekdays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const wd = weekdays.findIndex((w) => t.startsWith(w));
  if (wd >= 0) {
    const target = wd === 0 ? 0 : wd; // JS getDay(): 0=Sun
    let delta = (target - d.getDay() + 7) % 7;
    if (delta === 0) delta = 7;
    d.setDate(d.getDate() + delta);
    return fmt(d);
  }
  // explicit YYYY-MM-DD or M/D
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return token;
  const md = t.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (md) {
    d.setMonth(Number(md[1]) - 1, Number(md[2]));
    return fmt(d);
  }
  return null;
}

export function parseCapture(input: string): ParsedCapture {
  const result: ParsedCapture = {
    title: "", priority: 1, tags: [], dueOn: null, followUpOn: null, waitingOn: null,
  };
  const words = input.trim().split(/\s+/);
  const kept: string[] = [];

  for (const w of words) {
    const low = w.toLowerCase();
    if (low in PRIORITY_TOKENS) {
      result.priority = PRIORITY_TOKENS[low];
      continue;
    }
    if (low.startsWith("#") && w.length > 1) {
      result.tags.push(w.slice(1));
      continue;
    }
    if (low.startsWith("@") && w.length > 1) {
      result.tags.push(`@${w.slice(1)}`);
      continue;
    }
    if (low.startsWith("+") && w.length > 1 && !/^\+\d+d$/.test(low)) {
      result.tags.push(`+${w.slice(1)}`);
      continue;
    }
    if (low.startsWith("~") && w.length > 1) {
      result.waitingOn = w.slice(1);
      continue;
    }
    if (low.startsWith("due:") || low.startsWith("on:")) {
      const d = dateFromToken(w.slice(w.indexOf(":") + 1));
      if (d) result.dueOn = d;
      continue;
    }
    if (low.startsWith("follow:") || low.startsWith("check:")) {
      const d = dateFromToken(w.slice(w.indexOf(":") + 1));
      if (d) result.followUpOn = d;
      continue;
    }
    if (/^(today|tomorrow|tmr|mon|tue|wed|thu|fri|sat|sun|\+\d+d|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2})$/.test(low)) {
      const d = dateFromToken(w);
      if (d) {
        if (!result.dueOn) result.dueOn = d;
        else if (!result.followUpOn) result.followUpOn = d;
        continue;
      }
    }
    kept.push(w);
  }

  result.title = kept.join(" ").trim();
  return result;
}
