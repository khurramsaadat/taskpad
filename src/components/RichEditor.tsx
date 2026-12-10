"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import Image from "@tiptap/extension-image";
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
const MAX_IMAGE_EDGE = 1600;

type CropRect = { x: number; y: number; w: number; h: number };
type CropState = {
  src: string;
  rect: CropRect;
  naturalW: number;
  naturalH: number;
  aspect: number | null;
};
type CropDragMode = "move" | "nw" | "ne" | "sw" | "se";

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read image"));
    reader.readAsDataURL(file);
  });
}

function imageFilesFrom(data: DataTransfer | null): File[] {
  if (!data) return [];
  const out: File[] = [];
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
    const file = item.getAsFile();
    if (file) out.push(file);
  }
  if (!out.length) {
    for (const file of Array.from(data.files ?? [])) {
      if (file.type.startsWith("image/")) out.push(file);
    }
  }
  return out;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image"));
    img.src = src;
  });
}

async function normalizeImage(src: string): Promise<{ src: string; width: number; height: number }> {
  const img = await loadImage(src);
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  if (scale === 1) return { src, width: img.naturalWidth, height: img.naturalHeight };
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { src: canvas.toDataURL("image/webp", 0.85), width: canvas.width, height: canvas.height };
}

function clamp(n: number, lo: number, hi: number) { return Math.min(Math.max(n, lo), hi); }

function fitAspect(rect: CropRect, aspect: number | null, dispW: number, dispH: number): CropRect {
  if (!aspect || !dispW || !dispH) return rect;
  const k = (aspect * dispH) / dispW;
  let { w, h } = rect;
  if (w / h > k) w = h * k; else h = w / k;
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const x = Math.max(0, Math.min(cx - w / 2, 1 - w));
  const y = Math.max(0, Math.min(cy - h / 2, 1 - h));
  return { x, y, w, h };
}

interface Props {
  initialHtml: string | null;
  initialPlain: string;
  onChange: (html: string, plain: string) => void;
  autoFocus?: boolean;
}

function plainToHtml(text: string): string {
  const safe = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return safe.split("\n").map((line) => `<p>${line || "&nbsp;"}</p>`).join("") || "<p></p>";
}

export default function RichEditor({ initialHtml, initialPlain, onChange, autoFocus = false }: Props) {
  const [fonts, setFonts] = useState<string[]>(CURATED_FONTS);
  const [font, setFont] = useState(() => getSetting("handFont", DEFAULT_FONT));
  const [size, setSize] = useState("22px");
  const [spacing, setSpacing] = useState("1.15");
  const [custom, setCustom] = useState(false);
  const [fontDraft, setFontDraft] = useState(font);
  const [tab, setTab] = useState<"home" | "insert">("home");
  const [grid, setGrid] = useState(false);
  const [hover, setHover] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [imageNotice, setImageNotice] = useState("");
  const [crop, setCrop] = useState<CropState | null>(null);
  const changeRef = useRef(onChange);
  useEffect(() => { changeRef.current = onChange; });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const insertImagesRef = useRef<(files: File[]) => void>(() => {});
  const selectImageRef = useRef<(pos: number) => void>(() => {});
  const cropImageRef = useRef<HTMLImageElement>(null);
  const cropDragRef = useRef<{ mode: CropDragMode; sx: number; sy: number; start: CropRect } | null>(null);

  const editor = useEditor({
    immediatelyRender: false,
    autofocus: autoFocus ? "end" : false,
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit,
      TableKit,
      Image.configure({
        allowBase64: true,
        HTMLAttributes: { class: "card-image" },
        resize: {
          enabled: true,
          directions: ["top-left", "top-right", "bottom-left", "bottom-right"],
          minWidth: 80,
          minHeight: 60,
          alwaysPreserveAspectRatio: true,
        },
      }),
      TextStyle,
      FontFamily,
      FontSize,
      LineHeight,
      TextAlign.configure({ types: ["paragraph", "heading"] }),
      Placeholder.configure({ placeholder: "Write anything…" }),
    ],
    content: initialHtml ? DOMPurify.sanitize(initialHtml) : plainToHtml(initialPlain),
    editorProps: {
      attributes: { class: "tiptap note-scroll min-h-full outline-none" },
      handlePaste: (_view, event) => {
        const files = imageFilesFrom(event.clipboardData);
        if (!files.length) return false;
        event.preventDefault();
        insertImagesRef.current(files);
        return true;
      },
      handleDrop: (_view, event) => {
        const files = imageFilesFrom((event as DragEvent).dataTransfer);
        if (!files.length) return false;
        event.preventDefault();
        insertImagesRef.current(files);
        return true;
      },
      handleClickOn: (_view, _pos, node, nodePos) => {
        if (node.type.name !== "image") return false;
        selectImageRef.current(nodePos);
        return true;
      },
    },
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

  useEffect(() => {
    if (!editor) return;
    selectImageRef.current = (pos) => { editor.chain().focus().setNodeSelection(pos).run(); };
    insertImagesRef.current = (files) => {
      void (async () => {
        const nodes: Record<string, unknown>[] = [];
        for (const file of files.filter((f) => f.type.startsWith("image/"))) {
          try {
            const image = await normalizeImage(await readFileAsDataUrl(file));
            const width = Math.min(360, image.width);
            const height = Math.max(1, Math.round((image.height / image.width) * width));
            nodes.push({ type: "image", attrs: { src: image.src, alt: file.name, width, height } });
          } catch { /* skip unreadable files */ }
        }
        if (!nodes.length) {
          setImageNotice("Could not read that image");
          return;
        }
        // A selected image would be replaced by the new one; drop the selection first.
        const selected = editor.state.selection as unknown as { node?: { type: { name: string } } };
        if (selected.node?.type.name === "image") {
          editor.commands.setTextSelection(editor.state.selection.to);
        }
        // One command for the whole batch: a second setImage would replace the
        // first because a freshly inserted image stays node-selected.
        editor.chain().focus().insertContent(nodes).run();
        const lastPos = editor.state.selection.from - 1;
        try {
          const node = editor.state.doc.resolve(lastPos).nodeAfter;
          if (node?.type.name === "image") editor.chain().setNodeSelection(lastPos).run();
        } catch { /* selection is best effort */ }
        setImageNotice(`Inserted ${nodes.length} image${nodes.length > 1 ? "s" : ""}`);
      })();
    };
  }, [editor]);

  if (!editor) return <div className="min-h-0 flex-1" />;

  const e = editor;
  const run = (fn: () => void) => { fn(); e.commands.focus(); };
  const sizeIndex = Math.max(0, SIZES.indexOf(size));
  const btn = "flex min-w-[34px] flex-col items-center gap-0.5 rounded px-2 py-1 text-[11px] text-black/70 transition hover:bg-black/[0.10] hover:text-black active:scale-95";
  const onBtn = `${btn} bg-black/[0.12] font-semibold text-black`;
  const cmd = (name: string, value?: unknown) => (e.commands as unknown as Record<string, (v?: unknown) => void>)[name](value);

  function setImageSize(width: number, height: number) {
    e.chain().focus().updateAttributes("image", { width, height }).run();
    const node = e.view.nodeDOM(e.state.selection.from);
    const img = node instanceof HTMLImageElement ? node : node instanceof HTMLElement ? node.querySelector("img") : null;
    if (img) {
      img.style.width = `${width}px`;
      img.style.height = `${height}px`;
    }
  }

  function scaleImage(delta: number) {
    const attrs = e.getAttributes("image");
    const w = Number(attrs.width) || 360;
    const h = Number(attrs.height) || Math.round(w * 0.6);
    const nextW = clamp(w + delta, 80, 1200);
    const nextH = Math.max(40, Math.round((h / w) * nextW));
    setImageSize(nextW, nextH);
  }

  async function rotateImage() {
    const src = e.getAttributes("image").src as string | null;
    if (!src) return;
    try {
      const img = await loadImage(src);
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalHeight;
      canvas.height = img.naturalWidth;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      const next = canvas.toDataURL("image/webp", 0.88);
      const w = Number(e.getAttributes("image").width) || 360;
      const h = Number(e.getAttributes("image").height) || Math.round((w * img.naturalHeight) / img.naturalWidth);
      e.chain().focus().updateAttributes("image", { src: next }).run();
      setImageSize(h, w);
      setImageNotice("Rotated 90°");
    } catch { setImageNotice("Could not rotate image"); }
  }

  async function openCrop() {
    const src = e.getAttributes("image").src as string | null;
    if (!src) return;
    try {
      const img = await loadImage(src);
      setCrop({
        src,
        naturalW: img.naturalWidth,
        naturalH: img.naturalHeight,
        rect: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
        aspect: null,
      });
      setImageNotice("");
    } catch { setImageNotice("Could not crop image"); }
  }

  function chooseAspect(aspect: number | null) {
    if (!crop || !cropImageRef.current) return;
    const img = cropImageRef.current;
    setCrop({ ...crop, aspect, rect: fitAspect(crop.rect, aspect, img.clientWidth, img.clientHeight) });
  }

  function cropPoint(ev: React.PointerEvent) {
    const r = cropImageRef.current!.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
  }

  function onCropPointerDown(ev: React.PointerEvent<HTMLDivElement>) {
    if (!crop || !cropImageRef.current) return;
    ev.preventDefault();
    ev.currentTarget.setPointerCapture(ev.pointerId);
    const p = cropPoint(ev);
    const r = crop.rect;
    const img = cropImageRef.current;
    const corners: { mode: CropDragMode; x: number; y: number }[] = [
      { mode: "nw", x: r.x, y: r.y },
      { mode: "ne", x: r.x + r.w, y: r.y },
      { mode: "sw", x: r.x, y: r.y + r.h },
      { mode: "se", x: r.x + r.w, y: r.y + r.h },
    ];
    const near = corners.find((c) =>
      Math.hypot((p.x - c.x) * img.clientWidth, (p.y - c.y) * img.clientHeight) < 16,
    );
    if (near) {
      cropDragRef.current = { mode: near.mode, sx: p.x, sy: p.y, start: { ...r } };
    } else if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) {
      cropDragRef.current = { mode: "move", sx: p.x, sy: p.y, start: { ...r } };
    } else {
      const start = { x: p.x, y: p.y, w: 0.01, h: 0.01 };
      setCrop({ ...crop, rect: start });
      cropDragRef.current = { mode: "se", sx: p.x, sy: p.y, start };
    }
  }

  function onCropPointerMove(ev: React.PointerEvent<HTMLDivElement>) {
    const drag = cropDragRef.current;
    if (!drag || !crop || !cropImageRef.current) return;
    const p = cropPoint(ev);
    const s = drag.start;
    let rect: CropRect;
    if (drag.mode === "move") {
      rect = {
        x: clamp(s.x + p.x - drag.sx, 0, 1 - s.w),
        y: clamp(s.y + p.y - drag.sy, 0, 1 - s.h),
        w: s.w,
        h: s.h,
      };
    } else if (drag.mode === "se") {
      rect = { x: s.x, y: s.y, w: clamp(p.x - s.x, 0.05, 1 - s.x), h: clamp(p.y - s.y, 0.05, 1 - s.y) };
    } else if (drag.mode === "nw") {
      const x = clamp(p.x, 0, s.x + s.w - 0.05);
      const y = clamp(p.y, 0, s.y + s.h - 0.05);
      rect = { x, y, w: s.x + s.w - x, h: s.y + s.h - y };
    } else if (drag.mode === "ne") {
      const y = clamp(p.y, 0, s.y + s.h - 0.05);
      rect = { x: s.x, y, w: clamp(p.x - s.x, 0.05, 1 - s.x), h: s.y + s.h - y };
    } else {
      const x = clamp(p.x, 0, s.x + s.w - 0.05);
      rect = { x, y: s.y, w: s.x + s.w - x, h: clamp(p.y - s.y, 0.05, 1 - s.y) };
    }
    const img = cropImageRef.current;
    setCrop({ ...crop, rect: fitAspect(rect, crop.aspect, img.clientWidth, img.clientHeight) });
  }

  function onCropPointerUp(ev: React.PointerEvent<HTMLDivElement>) {
    cropDragRef.current = null;
    try { ev.currentTarget.releasePointerCapture(ev.pointerId); } catch { /* already released */ }
  }

  function applyCrop() {
    if (!crop || !cropImageRef.current) return;
    const img = cropImageRef.current;
    const sx = crop.rect.x * crop.naturalW;
    const sy = crop.rect.y * crop.naturalH;
    const sw = Math.max(1, crop.rect.w * crop.naturalW);
    const sh = Math.max(1, crop.rect.h * crop.naturalH);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(sw));
    canvas.height = Math.max(1, Math.round(sh));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    const src = canvas.toDataURL("image/webp", 0.88);
    const width = Math.min(360, canvas.width);
    const height = Math.round((canvas.height / canvas.width) * width);
    e.chain().focus().updateAttributes("image", { src }).run();
    setImageSize(width, height);
    setCrop(null);
    setImageNotice("Cropped image");
  }

  function chooseFont(value: string) {
    if (value === "__custom") { setCustom(true); setFontDraft(font); return; }
    setCustom(false);
    const name = cleanFontName(value);
    if (!name || !isTextFont(name)) return;
    setFont(name);
    setFontDraft(name);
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

  const tabs = (
    <div className="flex shrink-0 items-center gap-1">
      {(["home", "insert"] as const).map((t) => (
        <button key={t} onClick={() => setTab(t)}
          className={`rounded px-2.5 py-1 text-[11px] font-medium capitalize transition ${tab === t ? "bg-black/[0.12] text-black" : "text-black/50 hover:text-black"}`}>
          {t}
        </button>
      ))}
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-black/15 pb-2 text-black">
        {tab === "home" ? (
          <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
            {tabs}
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-1">
                <select value={custom ? "__custom" : font} onChange={(ev) => chooseFont(ev.target.value)} aria-label="Font family"
                  className="rounded border border-black/15 bg-black/[0.04] px-2 py-1 text-[11px] outline-none">
                  {fonts.map((f) => <option key={f} value={f}>{f}</option>)}
                  <option value="__custom">Custom…</option>
                </select>
                {custom && <input value={fontDraft} onChange={(ev) => {
                  const raw = ev.target.value;
                  setFontDraft(raw);
                  const v = cleanFontName(raw);
                  if (!v || !isTextFont(v)) return;
                  setFont(v);
                  applyHandFont(v);
                  e.chain().setFontFamily(v).run();
                }} onBlur={() => {
                  const v = cleanFontName(fontDraft);
                  if (!v || !isTextFont(v)) return;
                  setSetting("handFont", v);
                  void api.settings.set("handFont", v).catch(() => {});
                }} onKeyDown={(ev) => { if (ev.key === "Enter") ev.currentTarget.blur(); }}
                  aria-label="Custom font" placeholder="Font name"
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
              {tabs}
              <button className={`${btn} min-w-[56px]`} onClick={() => setGrid((v) => !v)}>▦ Table</button>
              <button className={btn} onClick={() => fileInputRef.current?.click()} title="Insert images">▣ Image</button>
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
            <span className="pl-1 text-[9px] uppercase tracking-wider text-black/40">Tables · images</span>
            <span className="pl-1 text-[9px] text-black/40">Paste a screenshot with Ctrl+V, or drop an image into the card.</span>
          </div>
        )}
        {e.isActive("image") && (
          <div className="mt-1 flex flex-wrap items-center gap-1 border-t border-black/10 pt-1">
            <button className={btn} onClick={() => scaleImage(-60)} title="Make image smaller">−</button>
            <button className={btn} onClick={() => scaleImage(60)} title="Make image larger">+</button>
            <button className={btn} onClick={() => void rotateImage()} title="Rotate 90 degrees">⟳ Rotate</button>
            <button className={btn} onClick={() => void openCrop()} title="Crop image">▧ Crop</button>
            <button className={btn} onClick={() => e.chain().focus().deleteSelection().run()} title="Remove image">✕ Remove</button>
            <span className="ml-1 text-[9px] text-black/40">Drag the corner handles to resize.</span>
          </div>
        )}
        {imageNotice && <p className="pt-1 text-[10px] text-black/50">{imageNotice}</p>}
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

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(ev) => {
          insertImagesRef.current(Array.from(ev.target.files ?? []));
          ev.target.value = "";
        }}
      />

      {crop && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-5"
          onMouseDown={(ev) => { if (ev.target === ev.currentTarget) setCrop(null); }}>
          <div className="w-full max-w-3xl rounded-xl bg-[var(--color-card)] p-5 shadow-2xl">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">Crop image</span>
              <div className="ml-auto flex flex-wrap gap-1">
                {([["Free", null], ["1:1", 1], ["4:3", 4 / 3], ["16:9", 16 / 9]] as const).map(([label, value]) => (
                  <button key={label} onClick={() => chooseAspect(value)}
                    className={`rounded px-2 py-1 text-[11px] transition ${crop.aspect === value ? "bg-black/15 font-semibold" : "hover:bg-black/10"}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="relative inline-block max-w-full overflow-hidden bg-black/10">
              <img ref={cropImageRef} src={crop.src} alt="Crop preview" draggable={false}
                className="block max-h-[52vh] max-w-full select-none" />
              <div className="absolute inset-0 touch-none"
                onPointerDown={onCropPointerDown}
                onPointerMove={onCropPointerMove}
                onPointerUp={onCropPointerUp}
                onPointerCancel={onCropPointerUp}>
                <div className="absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
                  style={{
                    left: `${crop.rect.x * 100}%`,
                    top: `${crop.rect.y * 100}%`,
                    width: `${crop.rect.w * 100}%`,
                    height: `${crop.rect.h * 100}%`,
                  }}>
                  {(["nw", "ne", "sw", "se"] as const).map((corner) => (
                    <span key={corner} className="absolute h-3 w-3 rounded-full border border-black/40 bg-white"
                      style={{
                        left: corner.includes("w") ? -6 : undefined,
                        right: corner.includes("e") ? -6 : undefined,
                        top: corner.includes("n") ? -6 : undefined,
                        bottom: corner.includes("s") ? -6 : undefined,
                        cursor: `${corner}-resize`,
                      }} />
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setCrop(null)} className="rounded-full border px-4 py-2 text-sm">Cancel</button>
              <button onClick={applyCrop} className="rounded-full bg-[var(--color-ink)] px-4 py-2 text-sm text-[var(--color-paper)]">Apply crop</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
