import { useEffect, useMemo, useRef, useState } from 'react';
import type { Instance, Project } from '../core/types';
import { labelKey } from '../core/coding';
import { fmt } from '../util';
import { Check, Play, Star, X } from '@phosphor-icons/react';

interface Props {
  project: Project;
  duration: number;
  time: number;
  selectedId: number | null;
  openIds: Set<number>;
  onSeek: (t: number) => void;
  onSelect: (id: number | null) => void;
  onPlay: (ids: number[]) => void;
  onTrim: (id: number, start: number, end: number, commit: boolean) => void;
}

export function Timeline({ project, duration, time, selectedId, openIds, onSeek, onSelect, onPlay, onTrim }: Props) {
  const [zoom, setZoom] = useState(4); // px per second
  const [filter, setFilter] = useState('');
  const [flag, setFlag] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  // Fit the whole match to the visible width when a video loads.
  useEffect(() => {
    const w = scrollRef.current?.clientWidth ?? 0;
    if (duration > 0 && w > 0) setZoom(Math.max(0.1, Math.min(30, Math.floor(((w - 24) / duration) * 10) / 10)));
  }, [duration]);
  const drag = useRef<{ id: number; edge: 'start' | 'end' | 'move'; x0: number; s0: number; e0: number } | null>(null);

  const visible = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return project.instances.filter((i) => {
      if (flag && i.flag !== flag) return false;
      if (!f) return true;
      return i.code.toLowerCase().includes(f) || i.labels.some((l) => labelKey(l).toLowerCase().includes(f)) || (i.notes ?? '').toLowerCase().includes(f);
    });
  }, [project.instances, filter, flag]);

  const rows = useMemo(() => {
    const order = project.buttons.map((b) => b.name);
    const codes = [...new Set(visible.map((i) => i.code))];
    codes.sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib) || a.localeCompare(b);
    });
    return codes;
  }, [visible, project.buttons]);

  const colorOf = (code: string) => project.buttons.find((b) => b.name === code)?.color ?? project.rowColors[code] ?? '#78909c';
  const maxEnd = Math.max(duration, ...project.instances.map((i) => i.end), 60);
  const width = Math.ceil(maxEnd * zoom) + 40;

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dt = (e.clientX - d.x0) / zoom;
    let s = d.s0;
    let en = d.e0;
    if (d.edge === 'start') s = Math.min(d.e0 - 0.2, Math.max(0, d.s0 + dt));
    else if (d.edge === 'end') en = Math.max(d.s0 + 0.2, Math.min(maxEnd, d.e0 + dt));
    else {
      const len = d.e0 - d.s0;
      s = Math.max(0, Math.min(maxEnd - len, d.s0 + dt));
      en = s + len;
    }
    onTrim(d.id, s, en, false);
  };
  const onUp = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const inst = project.instances.find((i) => i.id === d.id);
    if (inst) onTrim(d.id, inst.start, inst.end, true);
  };

  const ticks: number[] = [];
  const step = zoom >= 8 ? 10 : zoom >= 2 ? 60 : 300;
  for (let t = 0; t <= maxEnd; t += step) ticks.push(t);

  const startDrag = (e: React.PointerEvent, i: Instance, edge: 'start' | 'end' | 'move') => {
    e.stopPropagation();
    if (i.id !== selectedId) onSeek(i.start);
    onSelect(i.id);
    drag.current = { id: i.id, edge, x0: e.clientX, s0: i.start, e0: i.end };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };

  return (
    <div className="timeline">
      <div className="panel-head">
        <div className="row-gap">
          <input className="small" placeholder="Filter by code, label, player, note" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <select className="small" value={flag} onChange={(e) => setFlag(e.target.value)}>
            <option value="">All flags</option>
            <option value="good">Good</option>
            <option value="bad">Bad</option>
            <option value="fav">Favourite</option>
          </select>
          <span className="muted">{visible.length} clips</span>
        </div>
        <div className="row-gap">
          <button className="small" onClick={() => onPlay([...visible].sort((a, b) => a.start - b.start).map((i) => i.id))} disabled={!visible.length}><Play size={12} weight="fill" />Play these</button>
          <span className="muted">Zoom</span>
          <input type="range" aria-label="Timeline zoom" min={0.1} max={30} step={0.1} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
        </div>
      </div>
      <div className="tl-body">
        <div className="tl-names">
          <div className="tl-ruler-spacer" />
          {rows.map((r) => (
            <div key={r} className="tl-name" style={{ borderLeftColor: colorOf(r) }} onDoubleClick={() => onPlay(visible.filter((i) => i.code === r).sort((a, b) => a.start - b.start).map((i) => i.id))} title="Double-click to play this row">
              {r} <span className="muted">{visible.filter((i) => i.code === r).length}</span>
            </div>
          ))}
          {!rows.length && <div className="muted pad">No clips yet. Press a code button or its hotkey while the video plays.</div>}
        </div>
        <div className="tl-scroll" ref={scrollRef} onPointerMove={onMove} onPointerUp={onUp}>
          <div className="tl-canvas" style={{ width, position: 'relative', ['--stripe' as any]: `${zoom * 300}px` }}>
            <div className="tl-ruler" onPointerDown={(e) => {
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              onSeek((e.clientX - r.left) / zoom);
            }}>
              {ticks.map((t) => (
                <span key={t} className="tick" style={{ left: t * zoom }}>{fmt(t, false)}</span>
              ))}
            </div>
            {rows.map((r) => (
              <div key={r} className="tl-row" onPointerDown={(e) => {
                if (e.target !== e.currentTarget) return;
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                onSelect(null);
                onSeek((e.clientX - rect.left) / zoom);
              }}>
                {visible.filter((i) => i.code === r).map((i) => (
                  <div
                    key={i.id}
                    className={`tl-bar ${i.id === selectedId ? 'selected' : ''} ${openIds.has(i.id) ? 'open' : ''}`}
                    style={{ left: i.start * zoom, width: Math.max(4, (i.end - i.start) * zoom), background: colorOf(r) }}
                    title={`${i.code} ${fmt(i.start)}–${fmt(i.end)}\n${i.labels.map(labelKey).join(', ')}`}
                    onPointerDown={(e) => startDrag(e, i, 'move')}
                    onDoubleClick={() => onPlay([i.id])}
                  >
                    <span className="edge l" onPointerDown={(e) => startDrag(e, i, 'start')} />
                    {i.flag && <span className="flag">{i.flag === 'good' ? <Check size={10} weight="bold" /> : i.flag === 'bad' ? <X size={10} weight="bold" /> : <Star size={10} weight="fill" />}</span>}
                    {i.labels.length > 0 && <span className="dot" />}
                    <span className="edge r" onPointerDown={(e) => startDrag(e, i, 'end')} />
                  </div>
                ))}
              </div>
            ))}
            <div className="playhead" style={{ left: time * zoom }} />
          </div>
        </div>
      </div>
    </div>
  );
}
