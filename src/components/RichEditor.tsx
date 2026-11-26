"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { TextStyle } from "@tiptap/extension-text-style";
import { FontFamily } from "@tiptap/extension-font-family";
import { TextAlign } from "@tiptap/extension-text-align";
import { Placeholder } from "@tiptap/extension-placeholder";
import { Extension, Mark, mergeAttributes } from "@tiptap/core";
import DOMPurify from "dompurify";
import { api } from "@/lib/tauri";
import { getSetting, setSetting } from "@/lib/settings";
import { CURATED_FONTS, DEFAULT_FONT, applyHandFont, cleanFontName, isTextFont } from "@/lib/fonts";

const FontSize = Mark.create({
  name: "fontSize",
  addAttributes() {
    return {
      size: {
        default: null,
        parseHTML: (el) => (el as HTMLElement).style.fontSize || null,
        renderHTML: (attrs) => (attrs.size ? { style: `font-size: ${attrs.size}` } : {}),
      },
    };
  },
  parseHTML() { return [{ style: "font-size" }]; },
  renderHTML({ HTMLAttributes }) { return ["span", mergeAttributes(HTMLAttributes), 0]; },
});

const LineHeight = Extension.create({
  name: "lineHeight",
  addGlobalAttributes() {
    return [{
      types: ["paragraph", "heading"],
      attributes: {
        lineHeight: {
          default: null,
          parseHTML: (el) => (el as HTMLElement).style.lineHeight || null,
          renderHTML: (attrs) => (attrs.lineHeight ? { style: `line-height: ${attrs.lineHeight}` } : {}),
        },
      },
    }];
  },
});

const SIZES = ["12px", "14px", "16px", "18px", "22px", "28px"];
const SPACING = ["1", "1.15", "1.5", "2"];

interface Props {
  initialHtml: string | null;
  initialPlain: string;
  onChange: (html: string, plain: string) => void;
}

function plainToHtml(text: string): string {
  const safe = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return safe.split("\n").map((line) => `<p>${line || "&nbsp;"}</p>`).join("") || "<p></p>";
}

export default function RichEditor({ initialHtml, initialPlain, onChange }: Props) {
  const [fonts, setFonts] = useState<string[]>(CURATED_FONTS);
  const [font, setFont] = useState(() => getSetting("handFont", DEFAULT_FONT));
  const [size, setSize] = useState("22px");
  const [spacing, setSpacing] = useState("1.15");
  const [custom, setCustom] = useState(false);
  const [tab, setTab] = useState<"home" | "insert">("home");
  const [grid, setGrid] = useState(false);
  const [hover, setHover] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      TableKit,
      TextStyle,
      FontFamily,
      FontSize,
      LineHeight,
      TextAlign.configure({ types: ["paragraph", "heading"] }),
      Placeholder.configure({ placeholder: "Write anything…" }),
    ],
    content: initialHtml ? DOMPurify.sanitize(initialHtml) : plainToHtml(initialPlain),
    editorProps: { attributes: { class: "tiptap note-scroll min-h-full outline-none" } },
    onUpdate: ({ editor }) => changeRef.current(editor.getHTML(), editor.getText()),
  });

  useEffect(() => {
    applyHandFont(font);
    api.fonts.list()
      .then((list) => setFonts(Array.from(new Set([DEFAULT_FONT, ...list.filter(isTextFont)]))))
      .catch(() => { /* curated fallback */ });
  }, [font]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("keydown", close);
    return () => { window.removeEventListener("click", close); window.removeEventListener("keydown", close); };
  }, [menu]);

  if (!editor) return <div className="min-h-0 flex-1" />;

  const e = editor;
  const run = (fn: () => void) => { fn(); e.commands.focus(); };
  const sizeIndex = Math.max(0, SIZES.indexOf(size));
  const btn = "flex min-w-[34px] flex-col items-center gap-0.5 rounded px-2 py-1 text-[11px] text-black/70 transition hover:bg-black/[0.10] hover:text-black active:scale-95";
  const onBtn = `${btn} bg-black/[0.12] font-semibold text-black`;
  const cmd = (name: string, value?: unknown) => (e.commands as unknown as Record<string, (v?: unknown) => void>)[name](value);

  function chooseFont(value: string) {
    if (value === "__custom") { setCustom(true); return; }
    setCustom(false);
    const name = cleanFontName(value);
    if (!name || !isTextFont(name)) return;
    setFont(name);
    setSetting("handFont", name);
    void api.settings.set("handFont", name).catch(() => {});
    e.chain().focus().setFontFamily(name).run();
  }

  function changeSize(value: string) {
    setSize(value);
    e.chain().focus().setMark("fontSize", { size: value }).run();
  }

  function insertTable(rows: number, cols: number) {
    run(() => e.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run());
    setGrid(false);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-black/15 pb-2 text-black">
        <div className="flex gap-1 pb-2">
          {(["home", "insert"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`rounded-t px-4 py-1 text-[12px] font-medium capitalize transition ${tab === t ? "bg-black/[0.10] text-black" : "text-black/50 hover:text-black"}`}>
              {t}
            </button>
          ))}
        </div>

        {tab === "home" ? (
          <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-1">
                <select value={custom ? "__custom" : font} onChange={(ev) => chooseFont(ev.target.value)} aria-label="Font family"
                  className="rounded border border-black/15 bg-black/[0.04] px-2 py-1 text-[11px] outline-none">
                  {fonts.map((f) => <option key={f} value={f}>{f}</option>)}
                  <option value="__custom">Custom…</option>
                </select>
                {custom && <input value={font} onChange={(ev) => {
                  const v = cleanFontName(ev.target.value);
                  if (!v || !isTextFont(v)) return;
                  setFont(v);
                  setSetting("handFont", v);
                  void api.settings.set("handFont", v).catch(() => {});
                  applyHandFont(v);
                  e.chain().focus().setFontFamily(v).run();
                }} aria-label="Custom font" placeholder="Font name"
                  className="w-24 rounded border border-black/15 bg-black/[0.04] px-2 py-1 text-[11px] outline-none" />}
                <select value={size} onChange={(ev) => changeSize(ev.target.value)} aria-label="Font size"
                  className="w-14 rounded border border-black/15 bg-black/[0.04] px-2 py-1 text-[11px] outline-none">
                  {SIZES.map((s) => <option key={s} value={s}>{s.replace("px", "")}</option>)}
                </select>
                <button className={btn} onClick={() => changeSize(SIZES[Math.min(sizeIndex + 1, SIZES.length - 1)])} title="Grow font">A↑</button>
                <button className={btn} onClick={() => changeSize(SIZES[Math.max(sizeIndex - 1, 0)])} title="Shrink font">A↓</button>
                <button className={e.isActive("bold") ? onBtn : btn} onClick={() => run(() => e.chain().focus().toggleBold().run())}><strong>B</strong></button>
                <button className={e.isActive("italic") ? onBtn : btn} onClick={() => run(() => e.chain().focus().toggleItalic().run())}><em>I</em></button>
                <button className={e.isActive("underline") ? onBtn : btn} onClick={() => run(() => e.chain().focus().toggleUnderline().run())}><u>U</u></button>
                <button className={e.isActive("strike") ? onBtn : btn} onClick={() => run(() => e.chain().focus().toggleStrike().run())}><s>S</s></button>
              </div>
              <span className="pl-1 text-[9px] uppercase tracking-wider text-black/40">Font</span>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-1">
                <button className={e.isActive("bulletList") ? onBtn : btn} onClick={() => run(() => e.chain().focus().toggleBulletList().run())}>• List</button>
                <button className={e.isActive("orderedList") ? onBtn : btn} onClick={() => run(() => e.chain().focus().toggleOrderedList().run())}>1. List</button>
                <button className={btn} onClick={() => run(() => e.chain().focus().sinkListItem("listItem").run())} title="Indent">→</button>
                <button className={btn} onClick={() => run(() => e.chain().focus().liftListItem("listItem").run())} title="Outdent">←</button>
                {(["left", "center", "right", "justify"] as const).map((a) => (
                  <button key={a} className={e.isActive({ textAlign: a }) ? onBtn : btn} onClick={() => run(() => cmd("setTextAlign", a))} title={a}>
                    {a === "left" ? "≡" : a === "center" ? "≡̅" : a === "right" ? "≡" : "☰"}
                  </button>
                ))}
                <select aria-label="Line spacing" value={spacing}
                  onChange={(ev) => {
                    const v = ev.target.value;
                    setSpacing(v);
                    run(() => e.chain().focus().updateAttributes("paragraph", { lineHeight: v }).updateAttributes("heading", { lineHeight: v }).run());
                  }}
                  className="rounded border border-black/15 bg-black/[0.04] px-1 py-1 text-[11px] outline-none">
                  {SPACING.map((s) => <option key={s} value={s}>{s} spacing</option>)}
                </select>
              </div>
              <span className="pl-1 text-[9px] uppercase tracking-wider text-black/40">Paragraph</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <div className="relative flex items-center gap-2">
              <button className={`${btn} min-w-[56px]`} onClick={() => setGrid((v) => !v)}>▦ Table</button>
              {grid && (
                <div className="absolute left-0 top-full z-30 mt-1 rounded border border-black/20 bg-[var(--color-card)] p-2 shadow-lg">
                  <div className="grid grid-cols-8 gap-0.5">
                    {Array.from({ length: 48 }, (_, i) => {
                      const r = Math.floor(i / 8), c = i % 8;
                      const on = r <= hover.r && c <= hover.c;
                      return <button key={i}
                        onMouseEnter={() => setHover({ r, c })}
                        onClick={() => insertTable(hover.r + 1, hover.c + 1)}
                        className={`h-5 w-5 rounded-sm border ${on ? "border-black/70 bg-black/20" : "border-black/25 bg-white"}`} />;
                    })}
                  </div>
                  <p className="mt-1 text-center text-[10px] text-black/60">{hover.r + 1} × {hover.c + 1} Table</p>
                </div>
              )}
            </div>
            <span className="pl-1 text-[9px] uppercase tracking-wider text-black/40">Tables</span>
          </div>
        )}
      </div>

      <div className="note-writing relative min-h-0 flex-1 overflow-auto"
        onContextMenu={(ev) => {
          const cell = (ev.target as HTMLElement).closest("td, th");
          if (!cell) return;
          ev.preventDefault();
          setMenu({ x: ev.clientX, y: ev.clientY });
        }}>
        <EditorContent editor={e} className="px-7 py-[18px] font-hand text-[22px] leading-[38px] text-black" />
      </div>

      {menu && (
        <div className="fixed z-50 min-w-[180px] rounded border border-black/20 bg-[var(--color-card)] p-1 text-[12px] text-black shadow-xl"
          style={{ left: menu.x, top: menu.y }}
          onClick={(ev) => ev.stopPropagation()}>
          {[
            ["Insert row above", "addRowBefore"],
            ["Insert row below", "addRowAfter"],
            ["Insert column left", "addColumnBefore"],
            ["Insert column right", "addColumnAfter"],
            ["Delete row", "deleteRow"],
            ["Delete column", "deleteColumn"],
            ["Delete table", "deleteTable"],
            ["Merge cells", "mergeCells"],
            ["Split cell", "splitCell"],
            ["Toggle header row", "toggleHeaderRow"],
          ].map(([label, command]) => (
            <button key={command} className="block w-full rounded px-2 py-1 text-left hover:bg-black/[0.08]"
              onClick={() => { run(() => cmd(command)); setMenu(null); }}>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
