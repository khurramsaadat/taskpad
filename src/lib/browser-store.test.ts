import { describe, it, expect, beforeEach } from "vitest";
import { browser, _resetCache } from "./browser-store";

describe("browser-store", () => {
  beforeEach(() => {
    _resetCache();
    localStorage.clear();
  });

  it("creates and lists items", async () => {
    const created = browser.items.create({ kind: "note", title: "Hello", body: "World" });
    expect(created.id).toBeTypeOf("number");
    expect(created.title).toBe("Hello");
    expect(created.kind).toBe("note");

    const list = browser.items.list({ view: "wall" });
    expect(list.some((i) => i.id === created.id)).toBe(true);
  });

  it("updates an item", () => {
    const created = browser.items.create({ kind: "task", title: "Old", body: "" });
    const updated = browser.items.update(created.id, { title: "New" });
    expect(updated.title).toBe("New");
  });

  it("archives and lists archived", () => {
    const item = browser.items.create({ kind: "note", title: "Archive me", body: "" });
    browser.items.update(item.id, { archived: true });
    const archived = browser.items.list({ view: "archive" });
    expect(archived.some((i) => i.id === item.id)).toBe(true);
    const wall = browser.items.list({ view: "wall" });
    expect(wall.some((i) => i.id === item.id)).toBe(false);
  });

  it("manages checklists", () => {
    const item = browser.items.create({ kind: "task", title: "Chk", body: "" });
    const added = browser.checklists.add(item.id, "Step one");
    expect(added.title).toBe("Step one");
    expect(added.done).toBe(false);

    browser.checklists.toggle(added.id);

    const list = browser.checklists.list(item.id);
    expect(list).toHaveLength(1);
    expect(list[0].done).toBe(true);

    browser.checklists.delete(added.id);
    expect(browser.checklists.list(item.id)).toHaveLength(0);
  });

  it("manages tags", () => {
    const tag = browser.tags.create("work");
    expect(tag.name).toBe("work");

    const tags = browser.tags.list();
    expect(tags.some((t) => t.name === "work")).toBe(true);

    const item = browser.items.create({ kind: "note", title: "Tagged", body: "" });
    browser.tags.setForItem(item.id, [tag.id]);
    const itemTags = browser.tags.forItem(item.id);
    expect(itemTags.some((t) => t.id === tag.id)).toBe(true);
  });

  it("exports and imports data", () => {
    browser.items.create({ kind: "note", title: "Export me", body: "content" });
    const json = browser.data.export();
    const bundle = JSON.parse(json);
    expect(bundle.items.length).toBeGreaterThanOrEqual(1);

    _resetCache();
    localStorage.clear();
    browser.data.import(json, "replace");
    const after = browser.items.list({ view: "wall" });
    expect(after.some((i) => i.title === "Export me")).toBe(true);
  });

  it("deletes an item", () => {
    const item = browser.items.create({ kind: "note", title: "Delete me", body: "" });
    browser.items.delete(item.id);
    const list = browser.items.list({ view: "wall" });
    expect(list.some((i) => i.id === item.id)).toBe(false);
  });
});
