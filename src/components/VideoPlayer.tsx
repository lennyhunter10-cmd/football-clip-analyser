import { useEffect, useRef, useState } from 'react';
import type { Drawing, PitchLoc, Point } from '../core/types';
import { imageToPitch, invert3, pitchLines, pitchToImage, type Calibration, type CalibrationPair, type PitchPoint, type PitchSize } from '../core/pitch';
import { FilmSlate } from '@phosphor-icons/react';

export type Tool = 'none' | 'pen' | 'arrow' | 'line' | 'circle' | 'text' | 'loc';

export interface PitchOverlay {
  calibration: Calibration | null; // saved calibration, or the live preview while calibrating
  size: PitchSize;
  showLines: boolean;
  marks: PitchLoc[]; // event locations drawn on the grass
}

export interface CalibInput {
  pairs: CalibrationPair[];
  active: string | null;
  onPlace: (landmark: string, image: Point) => void;
}

interface Props {
  src: string | null;
  videoRef: React.RefObject<HTMLVideoElement>;
  drawings: Drawing[];
  tool: Tool;
  color: string;
  onDraw: (d: Drawing) => void;
  onOpen: () => void;
  pitch?: PitchOverlay;
  calib?: CalibInput | null;
  onLocate?: (a: PitchPoint | null, b?: PitchPoint) => void; // a = null when the pitch isn't calibrated
}

const LINE_COLOR = 'rgba(255,255,255,0.75)';
const AMBER = '#f4c44e';

/** Project a pitch polyline into canvas pixels, splitting where points fall behind the camera. */
function projectRuns(c: Calibration, inv: number[] | null, pts: PitchPoint[], w: number, h: number) {
  const runs: { x: number; y: number }[][] = [];
  let cur: { x: number; y: number }[] = [];
  for (const p of pts) {
    const q = pitchToImage(c, p, inv);
    if (!q || q.x < -0.5 || q.x > 1.5 || q.y < -0.5 || q.y > 1.5) {
      if (cur.length > 1) runs.push(cur);
      cur = [];
      continue;
    }
    cur.push({ x: q.x * w, y: q.y * h });
  }
  if (cur.length > 1) runs.push(cur);
  return runs;
}

function strokeRuns(ctx: CanvasRenderingContext2D, runs: { x: number; y: number }[][]) {
  for (const r of runs) {
    ctx.beginPath();
    ctx.moveTo(r[0].x, r[0].y);
    for (const p of r) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
}

/** A ring and optional arrow lying on the grass, in perspective. */
function drawGroundMark(ctx: CanvasRenderingContext2D, c: Calibration, inv: number[] | null, l: PitchLoc, w: number, h: number) {
  const ring = Array.from({ length: 41 }, (_, i) => ({ x: l.x + 1.2 * Math.cos((i / 40) * Math.PI * 2), y: l.y + 1.2 * Math.sin((i / 40) * Math.PI * 2) }));
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = Math.max(3, w / 350);
  strokeRuns(ctx, projectRuns(c, inv, ring, w, h));
  if (l.x2 == null || l.y2 == null) return;
  const len = Math.hypot(l.x2 - l.x, l.y2 - l.y);
  if (len < 1) return;
  const ux = (l.x2 - l.x) / len;
  const uy = (l.y2 - l.y) / len;
  const shaft = Array.from({ length: 21 }, (_, i) => ({ x: l.x + ux * (1.2 + ((len - 1.2) * i) / 20), y: l.y + uy * (1.2 + ((len - 1.2) * i) / 20) }));
  strokeRuns(ctx, projectRuns(c, inv, shaft, w, h));
  const head = [
    { x: l.x2 - ux * 2 - uy * 1.1, y: l.y2 - uy * 2 + ux * 1.1 },
    { x: l.x2, y: l.y2 },
    { x: l.x2 - ux * 2 + uy * 1.1, y: l.y2 - uy * 2 - ux * 1.1 },
  ];
  strokeRuns(ctx, projectRuns(c, inv, head, w, h));
}

function drawShape(ctx: CanvasRenderingContext2D, d: Drawing, w: number, h: number) {
  const pts = d.points.map((p) => ({ x: p.x * w, y: p.y * h }));
  if (!pts.length) return;
  ctx.strokeStyle = d.color;
  ctx.fillStyle = d.color;
  ctx.lineWidth = Math.max(3, w / 300);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 4;
  const a = pts[0];
  const b = pts[pts.length - 1];
  ctx.beginPath();
  if (d.kind === 'pen') {
    ctx.moveTo(a.x, a.y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  } else if (d.kind === 'line' || d.kind === 'arrow') {
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    if (d.kind === 'arrow') {
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const s = ctx.lineWidth * 5;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - s * Math.cos(ang - 0.45), b.y - s * Math.sin(ang - 0.45));
      ctx.lineTo(b.x - s * Math.cos(ang + 0.45), b.y - s * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
    }
  } else if (d.kind === 'circle') {
    // Ellipse on the ground: wider than tall, like a player ring.
    const rx = Math.abs(b.x - a.x) || 1;
    const ry = Math.max(1, rx * 0.35);
    ctx.ellipse(a.x, a.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (d.kind === 'text' && d.text) {
    ctx.font = `bold ${Math.max(16, w / 45)}px system-ui, sans-serif`;
    ctx.fillText(d.text, a.x, a.y);
  }
  ctx.shadowBlur = 0;
}

export function VideoPlayer({ src, videoRef, drawings, tool, color, onDraw, onOpen, pitch, calib, onLocate }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Drawing | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const [dragPair, setDragPair] = useState<string | null>(null);
  const [locDraft, setLocDraft] = useState<{ a: Point; b: Point } | null>(null);
  const cal = pitch?.calibration ?? null;
  const interactive = !!calib || tool !== 'none';

  // Keep the canvas exactly over the visible video picture (letterboxing included).
  useEffect(() => {
    const v = videoRef.current;
    const c = canvasRef.current;
    const wrap = wrapRef.current;
    if (!v || !c || !wrap) return;
    const fit = () => {
      const W = wrap.clientWidth;
      const H = wrap.clientHeight;
      const vw = v.videoWidth || 16;
      const vh = v.videoHeight || 9;
      const scale = Math.min(W / vw, H / vh);
      const w = Math.round(vw * scale);
      const h = Math.round(vh * scale);
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
      c.style.left = `${(W - w) / 2}px`;
      c.style.top = `${(H - h) / 2}px`;
      c.width = w * devicePixelRatio;
      c.height = h * devicePixelRatio;
      redraw();
    };
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    v.addEventListener('loadedmetadata', fit);
    fit();
    return () => {
      ro.disconnect();
      v.removeEventListener('loadedmetadata', fit);
    };
  });

  function redraw() {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const W = c.width;
    const H = c.height;
    if (cal && pitch && (pitch.showLines || calib)) {
      const inv = invert3(cal.H);
      ctx.strokeStyle = calib ? AMBER : LINE_COLOR;
      ctx.lineWidth = Math.max(1.5, W / 700);
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 3;
      for (const l of pitchLines(pitch.size)) strokeRuns(ctx, projectRuns(cal, inv, l, W, H));
      ctx.shadowBlur = 0;
    }
    if (cal && pitch && !calib) {
      const inv = invert3(cal.H);
      for (const m of pitch.marks) drawGroundMark(ctx, cal, inv, m, W, H);
    }
    for (const d of drawings) drawShape(ctx, d, W, H);
    if (draft) drawShape(ctx, draft, W, H);
    if (calib) {
      // Placed calibration points: a crosshair with a ring, the active landmark highlighted.
      const r = Math.max(7, W / 140);
      for (const p of calib.pairs) {
        const x = p.image.x * W;
        const y = p.image.y * H;
        const on = p.landmark === calib.active;
        ctx.strokeStyle = on ? AMBER : '#ffffff';
        ctx.lineWidth = Math.max(2, W / 600);
        ctx.shadowColor = 'rgba(0,0,0,0.8)';
        ctx.shadowBlur = 3;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.moveTo(x - r * 1.7, y); ctx.lineTo(x - r * 0.4, y);
        ctx.moveTo(x + r * 0.4, y); ctx.lineTo(x + r * 1.7, y);
        ctx.moveTo(x, y - r * 1.7); ctx.lineTo(x, y - r * 0.4);
        ctx.moveTo(x, y + r * 0.4); ctx.lineTo(x, y + r * 1.7);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
    }
    if (locDraft && cal) {
      const a = imageToPitch(cal, locDraft.a);
      const b = imageToPitch(cal, locDraft.b);
      if (a && b) drawGroundMark(ctx, cal, invert3(cal.H), { x: a.x, y: a.y, x2: b.x, y2: b.y }, W, H);
    }
    if (hover && cal && (calib || tool === 'loc')) {
      const m = imageToPitch(cal, hover);
      if (m && m.x > -10 && m.y > -10 && m.x < pitch!.size.length + 10 && m.y < pitch!.size.width + 10) {
        const text = `${m.x.toFixed(1)} m, ${m.y.toFixed(1)} m`;
        ctx.font = `600 ${Math.max(12, W / 90)}px Barlow, system-ui, sans-serif`;
        const tw = ctx.measureText(text).width;
        const x = Math.min(W - tw - 12, hover.x * W + 14);
        const y = Math.max(24, hover.y * H - 12);
        ctx.fillStyle = 'rgba(13,21,31,0.85)';
        ctx.fillRect(x - 6, y - 18, tw + 12, 24);
        ctx.fillStyle = '#e8eef3';
        ctx.fillText(text, x, y);
      }
    }
  }
  useEffect(redraw);

  const pos = (e: React.PointerEvent): Point => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  const onDown = (e: React.PointerEvent) => {
    if (!interactive) return;
    videoRef.current?.pause();
    const p = pos(e);
    if (calib) {
      // Grab a placed point if the click is on one, otherwise place the active landmark.
      const r = canvasRef.current!.getBoundingClientRect();
      const hit = calib.pairs.find((q) => Math.hypot((q.image.x - p.x) * r.width, (q.image.y - p.y) * r.height) < 14);
      const id = hit?.landmark ?? calib.active;
      if (!id) return;
      (e.target as Element).setPointerCapture(e.pointerId);
      setDragPair(id);
      if (!hit) calib.onPlace(id, p);
      return;
    }
    if (tool === 'loc') {
      (e.target as Element).setPointerCapture(e.pointerId);
      setLocDraft({ a: p, b: p });
      return;
    }
    if (tool === 'text') {
      const text = window.prompt('Text to place on the frame');
      if (text) onDraw({ kind: 'text', color, points: [p], text });
      return;
    }
    if (tool === 'none') return;
    (e.target as Element).setPointerCapture(e.pointerId);
    setDraft({ kind: tool, color, points: [p, p] });
  };
  const onMove = (e: React.PointerEvent) => {
    const p = pos(e);
    if (calib || tool === 'loc') setHover(p);
    if (dragPair && calib) return calib.onPlace(dragPair, p);
    if (locDraft) return setLocDraft({ ...locDraft, b: p });
    if (!draft) return;
    setDraft(draft.kind === 'pen' ? { ...draft, points: [...draft.points, p] } : { ...draft, points: [draft.points[0], p] });
  };
  const onUp = () => {
    if (draft) onDraw(draft);
    setDraft(null);
    setDragPair(null);
    if (locDraft && onLocate) {
      const r = canvasRef.current!.getBoundingClientRect();
      const moved = Math.hypot((locDraft.b.x - locDraft.a.x) * r.width, (locDraft.b.y - locDraft.a.y) * r.height) > 10;
      const a = cal && imageToPitch(cal, locDraft.a);
      const b = cal && moved ? imageToPitch(cal, locDraft.b) : null;
      onLocate(a || null, b ?? undefined);
    }
    setLocDraft(null);
  };

  return (
    <div className="video-wrap" ref={wrapRef}>
      {src ? (
        <video ref={videoRef} src={src} preload="auto" playsInline />
      ) : (
        <div className="video-empty">
          <video ref={videoRef} style={{ display: 'none' }} />
          <div className="empty-pitch" aria-hidden="true" />
          <h1>Load a match to start coding</h1>
          <p>Pick the match file from your computer. MP4 plays best.</p>
          <button className="primary big" onClick={onOpen}><FilmSlate size={18} weight="bold" />Open video</button>
          <p className="keys"><kbd>Space</kbd> play <kbd>,</kbd> <kbd>.</kbd> step a frame <kbd>Enter</kbd> stop recording</p>
        </div>
      )}
      <canvas
        ref={canvasRef}
        className={`draw-layer ${interactive ? 'active' : ''}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={() => setHover(null)}
      />
    </div>
  );
}
