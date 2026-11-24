import { api } from "./tauri";

export interface NoteTemplate {
  id: string;
  title: string;
  body: string;
  tags: string[];
}

const KEY = "noteTemplates";

export const BUILTIN_TEMPLATES: NoteTemplate[] = [
  {
    id: "meeting", title: "Meeting notes",
    body: "# Meeting\n\n**Attendees:** \n\n## Agenda\n- \n\n## Notes\n- \n\n## Action items\n- [ ] ",
    tags: ["@work"],
  },
  {
    id: "one-on-one", title: "1:1",
    body: "# 1:1 with \n\n**Date:** \n\n## Wins since last time\n- \n\n## Blockers\n- \n\n## Discussion\n- \n\n## Next steps\n- [ ] ",
    tags: ["@work"],
  },
  {
    id: "weekly-review", title: "Weekly review",
    body: "# Weekly review\n\n## Done this week\n- \n\n## Carried over\n- \n\n## Top 3 next week\n1. \n2. \n3. \n\n## Notes\n- ",
    tags: [],
  },
  {
    id: "daily-standup", title: "Daily standup",
    body: "# Standup\n\n## Yesterday\n- \n\n## Today\n- \n\n## Blockers\n- ",
    tags: ["@work"],
  },
  {
    id: "blank", title: "Blank note",
    body: "", tags: [],
  },
];

export async function listNoteTemplates(): Promise<NoteTemplate[]> {
  const settings = await api.settings.all();
  const raw = settings[KEY];
  if (!raw) {
    await api.settings.set(KEY, JSON.stringify(BUILTIN_TEMPLATES));
    return BUILTIN_TEMPLATES;
  }
  try {
    const parsed = JSON.parse(raw) as NoteTemplate[];
    return Array.isArray(parsed) ? parsed : BUILTIN_TEMPLATES;
  } catch {
    return BUILTIN_TEMPLATES;
  }
}

export async function saveNoteTemplates(templates: NoteTemplate[]): Promise<void> {
  await api.settings.set(KEY, JSON.stringify(templates));
}

export async function addNoteTemplate(t: Omit<NoteTemplate, "id">): Promise<NoteTemplate[]> {
  const list = await listNoteTemplates();
  const next = [...list, { ...t, id: `custom-${Date.now()}` }];
  await saveNoteTemplates(next);
  return next;
}

export async function deleteNoteTemplate(id: string): Promise<NoteTemplate[]> {
  const next = (await listNoteTemplates()).filter((t) => t.id !== id);
  await saveNoteTemplates(next);
  return next;
}
