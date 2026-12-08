import type { Flag, Instance, Project } from '../core/types';
import { toPercent, type PitchSize } from '../core/pitch';
import { labelKey } from '../core/coding';
import { fmt } from '../util';
import { Check, ListPlus, Play, Star, Trash, X, DownloadSimple } from '@phosphor-icons/react';

interface Props {
  project: Project;
  inst: Instance;
  isOpen: boolean;
  onUpdate: (patch: Partial<Instance>) => void;
  onDelete: () => void;
  onPlay: () => void;
  onAddToPlaylist: () => void;
  onExport: () => void;
  ffmpegOk: boolean;
  pitchSize: PitchSize;
  onClearLoc: () => void;
}

export function ClipPanel({ project, inst, isOpen, onUpdate, onDelete, onPlay, onAddToPlaylist, onExport, ffmpegOk, pitchSize, onClearLoc }: Props) {
  const codes = [...new Set([...project.buttons.map((b) => b.name), ...project.instances.map((i) => i.code)])];
  const flagBtn = (f: Flag, text: React.ReactNode) => (
    <button className={inst.flag === f ? 'on' : ''} aria-pressed={inst.flag === f} onClick={() => onUpdate({ flag: inst.flag === f ? undefined : f })}>{text}</button>
  );
  const nudge = (k: 'start' | 'end', d: number) => {
    const v = Math.max(0, inst[k] + d);
    if (k === 'start' && v < inst.end) onUpdate({ start: +v.toFixed(3) });
    if (k === 'end' && v > inst.start) onUpdate({ end: +v.toFixed(3) });
  };
  return (
    <div className="clip-panel">
      <div className="panel-head">
        <h2>Clip {inst.id}{isOpen && <span className="rec-badge">Recording</span>}</h2>
        <div className="row-gap">
          <button className="small" onClick={onPlay}><Play size={12} weight="fill" />Play</button>
          <button className="small" onClick={onAddToPlaylist}><ListPlus size={14} />Add to playlist</button>
          <button className="small" disabled={!ffmpegOk} onClick={onExport} title={ffmpegOk ? 'Export this clip as MP4' : 'Install FFmpeg to export video'}><DownloadSimple size={14} />Export</button>
          <button className="small danger icon" onClick={onDelete} aria-label="Delete clip" title="Delete clip (Delete)"><Trash size={14} /></button>
        </div>
      </div>
      <div className="clip-grid">
        <div className="row-gap"><label>Code
          <select value={inst.code} onChange={(e) => onUpdate({ code: e.target.value })}>
            {codes.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <div className="times">
          <span>In {fmt(inst.start)}</span>
          <button className="tiny" onClick={() => nudge('start', -1)}>−1s</button>
          <button className="tiny" onClick={() => nudge('start', 1)}>+1s</button>
          <span>Out {fmt(inst.end)}</span>
          <button className="tiny" onClick={() => nudge('end', -1)}>−1s</button>
          <button className="tiny" onClick={() => nudge('end', 1)}>+1s</button>
          <span className="muted">{(inst.end - inst.start).toFixed(1)}s · I/O keys set in/out at the playhead</span>
        </div></div>
        <div className="row-gap"><div className="segmented" role="group" aria-label="Flag">{flagBtn('good', <><Check size={12} weight="bold" />Good</>)}{flagBtn('bad', <><X size={12} weight="bold" />Bad</>)}{flagBtn('fav', <><Star size={12} weight="fill" />Favourite</>)}</div>
        <div className="chips">
          {inst.labels.length ? inst.labels.map((l, k) => (
            <button key={k} className="chip on" title="Remove label" onClick={() => onUpdate({ labels: inst.labels.filter((_, j) => j !== k) })}>{labelKey(l)}<X size={10} weight="bold" /></button>
          )) : <span className="muted">No labels yet. Use the label or player buttons.</span>}
        </div></div>
        <input placeholder="Notes" value={inst.notes ?? ''} onChange={(e) => onUpdate({ notes: e.target.value || undefined })} />
        {inst.loc ? (
          <div className="row-gap">
            <span className="muted" title="0 to 100 along (x) and across (y) the pitch">
              Location {fmtLoc(inst.loc.x, inst.loc.y, pitchSize)}
              {inst.loc.x2 != null && inst.loc.y2 != null ? <> to {fmtLoc(inst.loc.x2, inst.loc.y2, pitchSize)}</> : null}
            </span>
            <button className="small" onClick={onClearLoc}>Clear location</button>
          </div>
        ) : null}
        {inst.drawings?.length ? (
          <div className="row-gap"><span className="muted">{inst.drawings.length} drawing(s) at {fmt(inst.drawingTime ?? inst.start)}</span><button className="small" onClick={() => onUpdate({ drawings: [], drawingTime: undefined })}>Clear drawings</button></div>
        ) : null}
      </div>
    </div>
  );
}

function fmtLoc(x: number, y: number, size: PitchSize) {
  const p = toPercent({ x, y }, size);
  return `x ${p.x}, y ${p.y}`;
}
