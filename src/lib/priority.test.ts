import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { parseCapture, parsePriority } from "./priority";

describe("parsePriority", () => {
  it("returns valid priorities as-is", () => {
    expect(parsePriority(0)).toBe(0);
    expect(parsePriority(1)).toBe(1);
    expect(parsePriority(2)).toBe(2);
    expect(parsePriority(3)).toBe(3);
  });
  it("defaults invalid input to 1", () => {
    expect(parsePriority(5)).toBe(1);
    expect(parsePriority("abc")).toBe(1);
    expect(parsePriority(null)).toBe(0); // Number(null) === 0, a valid priority
  });
});

describe("parseCapture", () => {
  const fakeNow = new Date("2026-06-15T12:00:00");

  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(fakeNow); });
  afterEach(() => { vi.useRealTimers(); });

  it("extracts a plain title", () => {
    const r = parseCapture("Buy milk");
    expect(r.title).toBe("Buy milk");
    expect(r.priority).toBe(1);
    expect(r.tags).toEqual([]);
  });

  it("extracts priority tokens", () => {
    expect(parseCapture("Fix bug !high").priority).toBe(2);
    expect(parseCapture("ASAP !!").priority).toBe(3);
    expect(parseCapture("!low someday cleanup").priority).toBe(0);
  });

  it("strips priority tokens from title", () => {
    expect(parseCapture("Fix bug !high").title).toBe("Fix bug");
  });

  it("extracts #tags", () => {
    const r = parseCapture("Review PR #frontend #urgent");
    expect(r.tags).toEqual(["frontend", "urgent"]);
    expect(r.title).toBe("Review PR");
  });

  it("extracts @context tags", () => {
    const r = parseCapture("Call dentist @phone");
    expect(r.tags).toEqual(["@phone"]);
    expect(r.title).toBe("Call dentist");
  });

  it("extracts +project tags", () => {
    const r = parseCapture("Write tests +taskpad");
    expect(r.tags).toEqual(["+taskpad"]);
  });

  it("extracts ~waitingOn", () => {
    const r = parseCapture("Waiting for review ~Ali");
    expect(r.waitingOn).toBe("Ali");
    expect(r.title).toBe("Waiting for review");
  });

  it("extracts due:today", () => {
    const r = parseCapture("Submit report due:today");
    expect(r.dueOn).toBe("2026-06-15");
  });

  it("extracts due:tomorrow", () => {
    const r = parseCapture("Call bank due:tomorrow");
    expect(r.dueOn).toBe("2026-06-16");
  });

  it("extracts due:tmr as tomorrow", () => {
    const r = parseCapture("Groceries due:tmr");
    expect(r.dueOn).toBe("2026-06-16");
  });

  it("extracts relative +Nd dates", () => {
    const r = parseCapture("Review doc due:+3d");
    expect(r.dueOn).toBe("2026-06-18");
  });

  it("extracts weekday names (next occurrence)", () => {
    // 2026-06-15 is a Monday, so next Friday is +4 days
    const r = parseCapture("Team meeting due:fri");
    expect(r.dueOn).toBe("2026-06-19");
  });

  it("extracts explicit YYYY-MM-DD dates", () => {
    const r = parseCapture("Launch due:2026-07-01");
    expect(r.dueOn).toBe("2026-07-01");
  });

  it("extracts M/D dates", () => {
    const r = parseCapture("Party due:7/4");
    expect(r.dueOn).toBe("2026-07-04");
  });

  it("extracts follow: dates", () => {
    const r = parseCapture("Send proposal follow:tomorrow");
    expect(r.followUpOn).toBe("2026-06-16");
  });

  it("bare date tokens fill dueOn first, then followUpOn", () => {
    const r = parseCapture("Review today tomorrow");
    expect(r.dueOn).toBe("2026-06-15");
    expect(r.followUpOn).toBe("2026-06-16");
  });

  it("handles combined tokens", () => {
    const r = parseCapture("Fix login #auth !urgent due:+2d ~Sarah");
    expect(r.title).toBe("Fix login");
    expect(r.tags).toEqual(["auth"]);
    expect(r.priority).toBe(3);
    expect(r.dueOn).toBe("2026-06-17");
    expect(r.waitingOn).toBe("Sarah");
  });

  it("returns empty title for token-only input", () => {
    const r = parseCapture("#tag !high");
    expect(r.title).toBe("");
  });
});
