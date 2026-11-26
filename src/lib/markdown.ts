// Minimal markdown renderer for note bodies. Bodies stay plain text.
// Supports headings, bullets, numbered lists, bold, italic, inline code,
// quotes, rules, links and GitHub-style tables.

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isDivider(line: string): boolean {
  if (!line.trim().startsWith("|")) return false;
  const cells = splitRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

export function renderMarkdown(text: string): string {
  const lines = escapeHtml(text).split("\n");
  const out: string[] = [];
  let inUl = false;
  let inOl = false;
  let inQuote = false;

  const inline = (s: string) =>
    s
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code class='rounded bg-[var(--color-paper)] px-1'>$1</code>")
      .replace(/\[\[([^\]]+)\]\]/g, "<a class='text-[var(--color-status-progress)] underline'>$1</a>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "<a href='$2' target='_blank' rel='noreferrer' class='text-[var(--color-status-progress)] underline'>$1</a>");

  function closeLists() {
    if (inUl) { out.push("</ul>"); inUl = false; }
    if (inOl) { out.push("</ol>"); inOl = false; }
    if (inQuote) { out.push("</blockquote>"); inQuote = false; }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) { closeLists(); continue; }

    if (line.trim().startsWith("|") && i + 1 < lines.length && isDivider(lines[i + 1])) {
      closeLists();
      const head = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      i--;
      const th = head.map((h) => `<th class="border border-black/25 px-1.5 py-0.5 text-left font-semibold">${inline(h)}</th>`).join("");
      const body = rows
        .map((r) => `<tr>${r.map((c) => `<td class="border border-black/25 px-1.5 py-0.5">${inline(c)}</td>`).join("")}</tr>`)
        .join("");
      out.push(`<table class="my-2 w-full border-collapse text-[13px]"><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table>`);
      continue;
    }

    const h = line.match(/^(#{1,3})\s+(.*)$/);
    if (h) {
      closeLists();
      const size = h[1].length;
      out.push(`<div class="font-semibold whitespace-pre-wrap ${size === 1 ? "text-base" : size === 2 ? "text-sm" : "text-xs"} mt-2">${inline(h[2])}</div>`);
      continue;
    }
    if (/^---+$/.test(line.trim())) { closeLists(); out.push("<hr class='my-2 border-[var(--color-line)]' />"); continue; }
    const ul = line.match(/^\s*[-*]\s+(.*)$/);
    if (ul) {
      if (inOl || inQuote) closeLists();
      if (!inUl) { out.push("<ul class='list-disc pl-4 text-sm'>"); inUl = true; }
      out.push(`<li class="whitespace-pre-wrap">${inline(ul[1])}</li>`);
      continue;
    }
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ol) {
      if (inUl || inQuote) closeLists();
      if (!inOl) { out.push("<ol class='list-decimal pl-4 text-sm'>"); inOl = true; }
      out.push(`<li class="whitespace-pre-wrap">${inline(ol[1])}</li>`);
      continue;
    }
    const q = line.match(/^&gt;\s?(.*)$/);
    if (q) {
      if (inUl || inOl) closeLists();
      if (!inQuote) { out.push("<blockquote class='border-l-2 border-[var(--color-line)] pl-3 italic text-sm'>"); inQuote = true; }
      out.push(`<div class="whitespace-pre-wrap">${inline(q[1])}</div>`);
      continue;
    }
    closeLists();
    out.push(`<p class="text-sm leading-relaxed whitespace-pre-wrap">${inline(line)}</p>`);
  }
  closeLists();
  return out.join("");
}
