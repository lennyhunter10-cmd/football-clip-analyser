import { useEffect, useRef, useState } from 'react';
import type { Drawing, Point } from '../core/types';
import { FilmSlate } from '@phosphor-icons/react';

export type Tool = 'none' | 'pen' | 'arrow' | 'line' | 'circle' | 'text';

interface Props {
  src: string | null;
  videoRef: React.RefObject<HTMLVideoElement>;
  drawings: Drawing[];
  tool: Tool;
  color: string;
  onDraw: (d: Drawing) => void;
  onOpen: () => void;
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

export function VideoPlayer({ src, videoRef, drawings, tool, color, onDraw, onOpen }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Drawing | null>(null);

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
    for (const d of drawings) drawShape(ctx, d, c.width, c.height);
    if (draft) drawShape(ctx, draft, c.width, c.height);
  }
  useEffect(redraw);

  const pos = (e: React.PointerEvent): Point => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  const onDown = (e: React.PointerEvent) => {
    if (tool === 'none') return;
    videoRef.current?.pause();
    const p = pos(e);
    if (tool === 'text') {
      const text = window.prompt('Text to place on the frame');
      if (text) onDraw({ kind: 'text', color, points: [p], text });
      return;
    }
    (e.target as Element).setPointerCapture(e.pointerId);
    setDraft({ kind: tool, color, points: [p, p] });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!draft) return;
    const p = pos(e);
    setDraft(draft.kind === 'pen' ? { ...draft, points: [...draft.points, p] } : { ...draft, points: [draft.points[0], p] });
  };
  const onUp = () => {
    if (draft) onDraw(draft);
    setDraft(null);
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
        className={`draw-layer ${tool !== 'none' ? 'active' : ''}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
      />
    </div>
  );
}
