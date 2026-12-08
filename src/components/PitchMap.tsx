import { useMemo, useState } from 'react';
import type { Instance, PitchLoc, Project } from '../core/types';
import { DEFAULT_PITCH, toPercent, type PitchPoint } from '../core/pitch';
import { PitchSvg } from './PitchSvg';
import { fmt } from '../util';
import { MapPin } from '@phosphor-icons/react';

interface Props {
  project: Project;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onPlay: (ids: number[]) => void;
  onSetLoc: (id: number, loc: PitchLoc) => void;
}

/** Top-down map of every clip that has a pitch location. Also lets you place the selected clip by hand. */
export function PitchMap({ project, selectedId, onSelect, onPlay, onSetLoc }: Props) {
  const size = project.pitch ?? DEFAULT_PITCH;
  const [code, setCode] = useState('');
  const [placing, setPlacing] = useState(false);
  const [drag, setDrag] = useState<{ a: PitchPoint; b: PitchPoint } | null>(null);
  const colorOf = (c: string) => project.buttons.find((b) => b.name === c)?.color ?? project.rowColors[c] ?? '#78909c';
  const located = useMemo(() => project.instances.filter((i) => i.loc), [project.instances]);
  const codes = useMemo(() => [...new Set(located.map((i) => i.code))].sort(), [located]);
  const shown = located.filter((i) => !code || i.code === code);
  const selected = project.instances.find((i) => i.id === selectedId) ?? null;

  const finish = (p: PitchPoint) => {
    if (!drag || !selected) return setDrag(null);
    const moved = Math.hypot(p.x - drag.a.x, p.y - drag.a.y) > 1.5;
    const r = (v: number) => +v.toFixed(2);
    onSetLoc(selected.id, moved ? { x: r(drag.a.x), y: r(drag.a.y), x2: r(p.x), y2: r(p.y) } : { x: r(drag.a.x), y: r(drag.a.y) });
    setDrag(null);
  };

  const mark = (i: Instance) => {
    const l = i.loc!;
    const c = colorOf(i.code);
    const on = i.id === selectedId;
    const pct = toPercent(l, size);
    return (
      <g key={i.id} className={`map-mark ${on ? 'on' : ''}`} onPointerDown={(e) => { if (placing) return; e.stopPropagation(); onSelect(i.id); }} onDoubleClick={() => onPlay([i.id])}>
        <title>{`${i.code} at ${fmt(i.start, false)} (${pct.x}, ${pct.y}). Double-click to play.`}</title>
        {l.x2 != null && l.y2 != null && <line x1={l.x} y1={l.y} x2={l.x2} y2={l.y2} stroke={c} markerEnd="url(#map-arrow)" />}
        <circle cx={l.x} cy={l.y} r={on ? 1.7 : 1.2} fill={c} />
      </g>
    );
  };

  return (
    <div className="pitch-map">
      <div className="map-bar">
        <label className="row-gap">Show
          <select className="small" value={code} onChange={(e) => setCode(e.target.value)}>
            <option value="">All codes ({located.length})</option>
            {codes.map((c) => <option key={c} value={c}>{c} ({located.filter((i) => i.code === c).length})</option>)}
          </select>
        </label>
        <button className="small" disabled={!shown.length} onClick={() => onPlay([...shown].sort((a, b) => a.start - b.start).map((i) => i.id))}>Play these {shown.length}</button>
        <button className={`small ${placing ? 'primary' : ''}`} aria-pressed={placing} disabled={!selected} onClick={() => setPlacing(!placing)}>
          <MapPin size={14} />{placing ? 'Placing: click or drag on the map' : 'Place selected clip'}
        </button>
        <span className="muted">
          {selected ? `Clip ${selected.id} (${selected.code})${selected.loc ? ' has a location' : ' has no location yet'}.` : 'Select a clip to place it.'} Click for a point, drag for start and end.
        </span>
      </div>
      <div className="map-stage">
        <PitchSvg
          size={size}
          className={placing ? 'placing' : ''}
          label="Pitch map of tagged events"
          onDown={placing && selected ? (p, e) => { (e.target as Element).setPointerCapture?.(e.pointerId); setDrag({ a: p, b: p }); } : undefined}
          onMove={drag ? (p) => setDrag({ ...drag, b: p }) : undefined}
          onUp={drag ? finish : undefined}
        >
          <defs>
            <marker id="map-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="#e8eef3" />
            </marker>
          </defs>
          {shown.map(mark)}
          {drag && (
            <g className="map-mark on">
              <line x1={drag.a.x} y1={drag.a.y} x2={drag.b.x} y2={drag.b.y} stroke="#f4c44e" />
              <circle cx={drag.a.x} cy={drag.a.y} r={1.7} fill="#f4c44e" />
            </g>
          )}
        </PitchSvg>
        {!located.length && (
          <div className="map-empty">
            <p>No locations yet.</p>
            <p className="muted">Calibrate the pitch, then use the Location tool on the video. Or select a clip and place it here by hand.</p>
          </div>
        )}
      </div>
    </div>
  );
}
