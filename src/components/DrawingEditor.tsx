"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { getStroke } from "perfect-freehand";
import { api } from "@/lib/tauri";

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
  onClose: () => void;
  onSaved: (drawingJson: string, thumb: string) => void;
}

export default function DrawingEditor({ itemTitle, initial, onClose, onSaved }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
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
  const [undoStack, setUndoStack] = useState<Obj[][]>([]);
  const [redoStack, setRedoStack] = useState<Obj[][]>([]);
  const [drawing, setDrawing] = useState(false);
  const currentRef = useRef<Obj | null>(null);
  const [textInput, setTextInput] = useState<{ x: number; y: number } | null>(null);
  const [textValue, setTextValue] = useState("");

  const scale = () => {
    const c = containerRef.current;
    if (!c) return 1;
    return Math.min(c.clientWidth / W, c.clientHeight / H);
  };

  const toLogical = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const s = scale();
    return { x: (e.clientX - rect.left) / s, y: (e.clientY - rect.top) / s, p: e.pressure || 0.5 };
  };

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const s = scale();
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
        ctx.font = `${o.size * 6 + 12}px var(--font-sans, system-ui)`;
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
  }, [objects]);

  useEffect(() => { render(); }, [render, tool, color, size]);

  // resize canvas backing store
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const s = scale();
    canvas.width = W * s;
    canvas.height = H * s;
    // store logical dims via style
    canvas.style.width = `${W * s}px`;
    canvas.style.height = `${H * s}px`;
    render();
  }, [render]);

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
      currentRef.current = { id: crypto.randomUUID(), type: "shape", shape: tool as any, color, size: SIZES[size], x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
    } else {
      currentRef.current = { id: crypto.randomUUID(), type: "stroke", tool: tool as any, color, size: SIZES[size], points: [pt] };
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
      setObjects((prev) => [
        ...prev,
        { id: crypto.randomUUID(), type: "text", x: textInput.x, y: textInput.y, text: textValue.trim(), color, size: SIZES[size] },
      ]);
      pushUndo();
    }
    setTextInput(null);
    setTextValue("");
  }

  async function save() {
    const json = JSON.stringify({ v: 1, w: W, h: H, objects });
    // thumbnail
    const canvas = canvasRef.current!;
    const thumb = canvas.toDataURL("image/webp", 0.82);
    const base64 = thumb.split(",")[1];
    onSaved(json, base64);
  }

  const toolBtn = (t: Tool, label: string) => (
    <button
      onClick={() => setTool(t)}
      className={`rounded-md px-2 py-1 text-xs font-medium ${tool === t ? "bg-[var(--color-ink)] text-[var(--color-paper)]" : "bg-[var(--color-paper)] text-[var(--color-ink-soft)]"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/60 backdrop-blur-sm">
      <div className="m-auto flex h-[90vh] w-[92vw] max-w-6xl flex-col rounded-2xl bg-[var(--color-card)] shadow-2xl">
        <header className="flex flex-wrap items-center gap-2 border-b border-[var(--color-line)] px-4 py-2">
          <span className="font-semibold">Draw: {itemTitle}</span>
          <div className="ml-4 flex flex-wrap gap-1">
            {toolBtn("pen", "Pen")}
            {toolBtn("highlighter", "Highlighter")}
            {toolBtn("eraser", "Eraser")}
            {toolBtn("rect", "Rect")}
            {toolBtn("ellipse", "Ellipse")}
            {toolBtn("line", "Line")}
            {toolBtn("arrow", "Arrow")}
            {toolBtn("text", "Text")}
          </div>
          <div className="ml-4 flex gap-1">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setColor(c)}
                className={`h-6 w-6 rounded-full border-2 ${color === c ? "border-[var(--color-ink)]" : "border-transparent"}`}
                style={{ background: c }}
              />
            ))}
          </div>
          <div className="ml-2 flex gap-1">
            {SIZES.map((s, i) => (
              <button
                key={s}
                onClick={() => setSize(i)}
                className={`rounded-md px-2 py-1 text-xs ${size === i ? "bg-[var(--color-ink)] text-[var(--color-paper)]" : "bg-[var(--color-paper)]"}`}
              >
                {s}px
              </button>
            ))}
          </div>
          <div className="ml-auto flex gap-2">
            <button onClick={undo} className="rounded-md border border-[var(--color-line)] px-2 py-1 text-xs">Undo</button>
            <button onClick={redo} className="rounded-md border border-[var(--color-line)] px-2 py-1 text-xs">Redo</button>
            <button onClick={clearAll} className="rounded-md border border-[var(--color-line)] px-2 py-1 text-xs">Clear</button>
            <button onClick={onClose} className="rounded-md border border-[var(--color-line)] px-2 py-1 text-xs">Cancel</button>
            <button onClick={save} className="rounded-md bg-[var(--color-ink)] px-3 py-1 text-xs font-medium text-[var(--color-paper)]">
              Save
            </button>
          </div>
        </header>
        <div ref={containerRef} className="flex flex-1 items-center justify-center overflow-auto bg-[var(--color-paper)] p-4">
          <div className="relative">
            <canvas
              ref={canvasRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerLeave={onPointerUp}
              className="touch-none rounded-lg shadow-lg"
              style={{ cursor: tool === "text" ? "text" : "crosshair" }}
            />
            {textInput && (
              <input
                autoFocus
                value={textValue}
                onChange={(e) => setTextValue(e.target.value)}
                onBlur={commitText}
                onKeyDown={(e) => { if (e.key === "Enter") commitText(); if (e.key === "Escape") { setTextInput(null); setTextValue(""); } }}
                className="absolute rounded border border-[var(--color-status-progress)] bg-white px-1 text-sm outline-none"
                style={{ left: textInput.x * scale(), top: textInput.y * scale(), transform: "translate(0, -100%)" }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}