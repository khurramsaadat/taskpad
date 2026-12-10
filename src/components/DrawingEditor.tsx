"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { getStroke } from "perfect-freehand";

type Pt = { x: number; y: number; p: number };
type Obj =
  | { id: string; type: "stroke"; tool: "pen" | "highlighter" | "eraser"; color: string; size: number; points: Pt[] }
  | { id: string; type: "shape"; shape: "rect" | "ellipse" | "line" | "arrow"; color: string; size: number; x1: number; y1: number; x2: number; y2: number }
  | { id: string; type: "text"; x: number; y: number; text: string; color: string; size: number };

const W = 1600;
const H = 1000;
const COLORS = ["#24211c", "#3b73c9", "#c58a20", "#c0392b"];
const SIZES = [2, 5, 10];

type Tool = "pen" | "highlighter" | "eraser" | "rect" | "ellipse" | "line" | "arrow" | "text";

interface Props {
  itemTitle: string;
  initial: string | null;
  onDrawingChange?: (json: string, thumb: string) => void;
  registerFlush?: (fn: () => void) => void;
  registerGet?: (fn: () => { json: string; thumb: string }) => void;
  embedded?: boolean;
}

export default function DrawingEditor({ itemTitle, initial, onDrawingChange, registerFlush, registerGet, embedded = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(1);
  const [objects, setObjects] = useState<Obj[]>(() => {
    if (!initial) return [];
    try {
      const d = JSON.parse(initial);
      return Array.isArray(d.objects) ? d.objects : [];
    } catch {
      return [];
    }
  });
  const [, setUndoStack] = useState<Obj[][]>([]);
  const [, setRedoStack] = useState<Obj[][]>([]);
  const [drawing, setDrawing] = useState(false);
  const currentRef = useRef<Obj | null>(null);
  const [textInput, setTextInput] = useState<{ x: number; y: number } | null>(null);
  const [textValue, setTextValue] = useState("");

  const objectsRef = useRef(objects);
  useEffect(() => { objectsRef.current = objects; });
  const flushRef = useRef<() => void>(() => {});
  const getRef = useRef<() => { json: string; thumb: string }>(() => ({ json: "", thumb: "" }));

  useEffect(() => { if (textInput) textRef.current?.focus(); }, [textInput]);

  const [currentScale, setCurrentScale] = useState(1);
  const computeScale = useCallback(() => {
    const c = containerRef.current;
    if (!c) return 1;
    const cs = getComputedStyle(c);
    const px = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const py = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    return Math.min((c.clientWidth - px) / W, (c.clientHeight - py) / H);
  }, []);

  const toLogical = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const s = computeScale();
    return { x: (e.clientX - rect.left) / s, y: (e.clientY - rect.top) / s, p: e.pressure || 0.5 };
  };

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const s = computeScale();
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // paper background
    ctx.fillStyle = "#fffdf8";
    ctx.fillRect(0, 0, W, H);

    for (const o of objects) {
      if (o.type === "stroke") {
        if (o.tool === "eraser") {
          // eraser removes; handled by deletion, not rendering. Render nothing for erased? We delete objects instead.
        }
        const stroke = getStroke(o.points, {
          size: o.size * (o.tool === "highlighter" ? 4 : 1),
          thinning: o.tool === "highlighter" ? 0 : 0.5,
          smoothing: 0.5,
          streamline: 0.5,
        });
        ctx.fillStyle = o.tool === "highlighter" ? o.color + "55" : o.color;
        if (stroke.length) {
          ctx.beginPath();
          ctx.moveTo(stroke[0][0], stroke[0][1]);
          for (let i = 1; i < stroke.length; i++) ctx.lineTo(stroke[i][0], stroke[i][1]);
          ctx.closePath();
          ctx.fill();
        }
      } else if (o.type === "shape") {
        ctx.strokeStyle = o.color;
        ctx.lineWidth = o.size;
        ctx.lineCap = "round";
        if (o.shape === "rect") {
          ctx.strokeRect(o.x1, o.y1, o.x2 - o.x1, o.y2 - o.y1);
        } else if (o.shape === "ellipse") {
          const cx = (o.x1 + o.x2) / 2, cy = (o.y1 + o.y2) / 2;
          const rx = Math.abs(o.x2 - o.x1) / 2, ry = Math.abs(o.y2 - o.y1) / 2;
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (o.shape === "line") {
          ctx.beginPath();
          ctx.moveTo(o.x1, o.y1);
          ctx.lineTo(o.x2, o.y2);
          ctx.stroke();
        } else if (o.shape === "arrow") {
          ctx.beginPath();
          ctx.moveTo(o.x1, o.y1);
          ctx.lineTo(o.x2, o.y2);
          ctx.stroke();
          // arrowhead
          const ang = Math.atan2(o.y2 - o.y1, o.x2 - o.x1);
          const len = 12 + o.size * 2;
          ctx.beginPath();
          ctx.moveTo(o.x2, o.y2);
          ctx.lineTo(o.x2 - len * Math.cos(ang - Math.PI / 6), o.y2 - len * Math.sin(ang - Math.PI / 6));
          ctx.moveTo(o.x2, o.y2);
          ctx.lineTo(o.x2 - len * Math.cos(ang + Math.PI / 6), o.y2 - len * Math.sin(ang + Math.PI / 6));
          ctx.stroke();
        }
      } else if (o.type === "text") {
        ctx.fillStyle = o.color;
        ctx.font = `${o.size * 6 + 12}px Inter, "Segoe UI", system-ui, sans-serif`;
        ctx.fillText(o.text, o.x, o.y);
      }
    }

    // in-progress object
    if (currentRef.current) {
      const o = currentRef.current;
      if (o.type === "stroke") {
        const stroke = getStroke(o.points, { size: o.size * (o.tool === "highlighter" ? 4 : 1), thinning: o.tool === "highlighter" ? 0 : 0.5, smoothing: 0.5, streamline: 0.5 });
        ctx.fillStyle = o.tool === "highlighter" ? o.color + "55" : o.color;
        if (stroke.length) {
          ctx.beginPath();
          ctx.moveTo(stroke[0][0], stroke[0][1]);
          for (let i = 1; i < stroke.length; i++) ctx.lineTo(stroke[i][0], stroke[i][1]);
          ctx.closePath();
          ctx.fill();
        }
      } else if (o.type === "shape") {
        ctx.strokeStyle = o.color;
        ctx.lineWidth = o.size;
        if (o.shape === "rect") ctx.strokeRect(o.x1, o.y1, o.x2 - o.x1, o.y2 - o.y1);
        else if (o.shape === "ellipse") {
          const cx = (o.x1 + o.x2) / 2, cy = (o.y1 + o.y2) / 2;
          ctx.beginPath();
          ctx.ellipse(cx, cy, Math.abs(o.x2 - o.x1) / 2, Math.abs(o.y2 - o.y1) / 2, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(o.x1, o.y1);
          ctx.lineTo(o.x2, o.y2);
          ctx.stroke();
        }
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }, [objects, computeScale]);

  useEffect(() => { render(); }, [render, tool, color, size]);

  // Re-fit the canvas whenever its container changes — including while the
  // surrounding note is being resized by dragging its corner.
  const [containerTick, setContainerTick] = useState(0);
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      setContainerTick((n) => n + 1);
      setCurrentScale(computeScale());
    });
    observer.observe(el);
    setCurrentScale(computeScale());
    return () => observer.disconnect();
  }, [computeScale]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const s = computeScale();
    canvas.width = W * s;
    canvas.height = H * s;
    canvas.style.width = `${W * s}px`;
    canvas.style.height = `${H * s}px`;
    render();
  }, [render, containerTick]);

  // Report committed drawing changes to the parent so its single Save button
  // can persist the sketch together with the card body.
  const changeRef = useRef(onDrawingChange);
  useEffect(() => { changeRef.current = onDrawingChange; });
  const signatureRef = useRef(JSON.stringify(objects));
  useEffect(() => {
    const json = JSON.stringify({ v: 1, w: W, h: H, objects });
    const current = JSON.stringify(objects);
    if (current === signatureRef.current) return;
    signatureRef.current = current;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const thumb = canvas.toDataURL("image/webp", 0.82).split(",")[1] || "";
    changeRef.current?.(json, thumb);
  }, [objects]);

  function pushUndo() {
    setUndoStack((u) => [...u.slice(-49), objects]);
    setRedoStack([]);
  }

  function onPointerDown(e: React.PointerEvent) {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const pt = toLogical(e);
    if (tool === "text") {
      setTextInput({ x: pt.x, y: pt.y });
      setTextValue("");
      return;
    }
    pushUndo();
    if (tool === "rect" || tool === "ellipse" || tool === "line" || tool === "arrow") {
      currentRef.current = { id: crypto.randomUUID(), type: "shape", shape: tool as "rect" | "ellipse" | "line" | "arrow", color, size: SIZES[size], x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
    } else {
      currentRef.current = { id: crypto.randomUUID(), type: "stroke", tool: tool as "pen" | "highlighter" | "eraser", color, size: SIZES[size], points: [pt] };
    }
    setDrawing(true);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!drawing || !currentRef.current) return;
    const pt = toLogical(e);
    const o = currentRef.current;
    if (o.type === "stroke") {
      o.points = [...o.points, pt];
    } else if (o.type === "shape") {
      o.x2 = pt.x;
      o.y2 = pt.y;
    }
    render();
  }

  function onPointerUp() {
    if (!drawing || !currentRef.current) return;
    const o = currentRef.current;
    if (o.type === "stroke" && o.tool === "eraser") {
      const threshold = o.size * 2 + 6;
      const near = (px: number, py: number) =>
        o.points.some((q) => Math.hypot(px - q.x, py - q.y) < threshold);
      const remaining = objects.filter((obj) => {
        if (obj.type === "stroke") {
          return !obj.points.some((p) => near(p.x, p.y));
        }
        if (obj.type === "shape") {
          // check if any corner or midpoint is near
          const pts = [
            [obj.x1, obj.y1], [obj.x2, obj.y2],
            [(obj.x1 + obj.x2) / 2, (obj.y1 + obj.y2) / 2],
          ];
          return !pts.some(([x, y]) => near(x, y));
        }
        if (obj.type === "text") {
          return !near(obj.x, obj.y);
        }
        return true;
      });
      setObjects(remaining);
    } else if (o.type === "stroke" && o.points.length > 1) {
      setObjects((prev) => [...prev, o]);
    } else if (o.type === "shape") {
      setObjects((prev) => [...prev, o]);
    }
    currentRef.current = null;
    setDrawing(false);
    render();
  }

  function undo() {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const prev = u[u.length - 1];
      setRedoStack((r) => [...r, objects]);
      setObjects(prev);
      return u.slice(0, -1);
    });
  }

  function redo() {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setUndoStack((u) => [...u, objects]);
      setObjects(next);
      return r.slice(0, -1);
    });
  }

  function clearAll() {
    pushUndo();
    setObjects([]);
  }

  function commitText() {
    if (textInput && textValue.trim()) {
      const next = [
        ...objectsRef.current,
        { id: crypto.randomUUID(), type: "text" as const, x: textInput.x, y: textInput.y, text: textValue.trim(), color, size: SIZES[size] },
      ];
      objectsRef.current = next;
      setObjects(next);
      pushUndo();
    }
    setTextInput(null);
    setTextValue("");
  }

  useEffect(() => {
    flushRef.current = () => { if (textInput) commitText(); };
    getRef.current = () => {
      const canvas = canvasRef.current;
      const thumb = canvas ? canvas.toDataURL("image/webp", 0.82).split(",")[1] || "" : "";
      return { json: JSON.stringify({ v: 1, w: W, h: H, objects: objectsRef.current }), thumb };
    };
    registerFlush?.(() => flushRef.current());
    registerGet?.(() => getRef.current());
  });

  const pill = embedded
    ? "rounded-full px-2.5 py-1 text-[11px] transition"
    : "rounded-md px-2 py-1 text-xs";
  const pillOn = embedded ? "bg-black/[0.14] font-medium text-black" : "bg-[var(--color-ink)] text-[var(--color-paper)]";
  const pillOff = embedded ? "bg-black/[0.04] text-black/55 hover:bg-black/[0.08]" : "bg-[var(--color-paper)] text-[var(--color-ink-soft)]";
  const quiet = embedded
    ? "rounded-full px-3 py-1.5 text-[11px] text-black/60 transition hover:bg-black/[0.07] hover:text-black"
    : "rounded-md border border-[var(--color-line)] px-2 py-1 text-xs";

  const toolBtn = (t: Tool, label: string) => (
    <button key={t} onClick={() => setTool(t)} className={`${pill} ${tool === t ? pillOn : pillOff}`}>
      {label}
    </button>
  );

  const toolbar = (
    <header className={embedded
      ? "flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-black/10 pb-4 pt-1"
      : "flex flex-wrap items-center gap-2 border-b border-[var(--color-line)] px-4 py-2"}>
      {embedded && <span className="select-none font-hand text-[13px] italic text-black/50">sketch</span>}
      {!embedded && <span className="font-semibold">Draw: {itemTitle}</span>}
      <div className="flex flex-wrap gap-1">
        {toolBtn("pen", "Pen")}
        {toolBtn("highlighter", "Highlighter")}
        {toolBtn("eraser", "Eraser")}
        {toolBtn("rect", "Rect")}
        {toolBtn("ellipse", "Ellipse")}
        {toolBtn("line", "Line")}
        {toolBtn("arrow", "Arrow")}
        {toolBtn("text", "Text")}
      </div>
      <div className="flex gap-1">
        {COLORS.map((c) => (
          <button key={c} onClick={() => setColor(c)}
            className={`h-5 w-5 rounded-full border-2 transition ${color === c ? "border-black/70" : "border-transparent"}`}
            style={{ background: c }} aria-label={`Colour ${c}`} />
        ))}
      </div>
      <div className="flex gap-1">
        {SIZES.map((s, i) => (
          <button key={s} onClick={() => setSize(i)} className={`${pill} ${size === i ? pillOn : pillOff}`}>{s}px</button>
        ))}
      </div>
      <div className={embedded ? "ml-auto flex items-center gap-1.5" : "ml-auto flex gap-2"}>
        <button onClick={undo} className={quiet}>Undo</button>
        <button onClick={redo} className={quiet}>Redo</button>
        <button onClick={clearAll} className={quiet}>Clear</button>
      </div>
    </header>
  );

  const surface = (
    <div ref={containerRef} className={embedded
      ? "flex min-h-0 flex-1 items-center justify-center overflow-auto bg-black/[0.035] p-5"
      : "flex flex-1 items-center justify-center overflow-auto bg-[var(--color-paper)] p-4"}>
      <div className="relative">
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
          className="touch-none shadow-lg"
          style={{ cursor: tool === "text" ? "text" : "crosshair" }}
        />
        {textInput && (
          <input
            ref={textRef}
            autoFocus
            value={textValue}
            onChange={(e) => setTextValue(e.target.value)}
            onBlur={commitText}
            onKeyDown={(e) => { if (e.key === "Enter") commitText(); if (e.key === "Escape") { setTextInput(null); setTextValue(""); } }}
            className="absolute rounded border border-[var(--color-status-progress)] bg-white px-1 text-sm outline-none"
            style={{ left: textInput.x * currentScale, top: textInput.y * currentScale, transform: "translate(0, -100%)" }}
          />
        )}
      </div>
    </div>
  );

  if (embedded) {
    return <div className="flex min-h-0 flex-1 flex-col">{toolbar}{surface}</div>;
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/60 backdrop-blur-sm">
      <div className="m-auto flex h-[90vh] w-[92vw] max-w-6xl flex-col rounded-2xl bg-[var(--color-card)] shadow-2xl">
        {toolbar}
        {surface}
      </div>
    </div>
  );
}