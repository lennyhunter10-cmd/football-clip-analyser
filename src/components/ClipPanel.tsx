import type { Flag, Instance, Project } from '../core/types';
import { labelKey } from '../core/coding';
import { fmt } from '../util';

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
}

export function ClipPanel({ project, inst, isOpen, onUpdate, onDelete, onPlay, onAddToPlaylist, onExport, ffmpegOk }: Props) {
  const codes = [...new Set([...project.buttons.map((b) => b.name), ...project.instances.map((i) => i.code)])];
  const flagBtn = (f: Flag, text: string) => (
    <button className={`small ${inst.flag === f ? 'primary' : ''}`} onClick={() => onUpdate({ flag: inst.flag === f ? undefined : f })}>{text}</button>
  );
  const nudge = (k: 'start' | 'end', d: number) => {
    const v = Math.max(0, inst[k] + d);
    if (k === 'start' && v < inst.end) onUpdate({ start: +v.toFixed(3) });
    if (k === 'end' && v > inst.start) onUpdate({ end: +v.toFixed(3) });
  };
  return (
    <div className="clip-panel">
      <div className="panel-head">
        <strong>Clip #{inst.id}{isOpen ? ' · recording' : ''}</strong>
        <div className="row-gap">
          <button className="small" onClick={onPlay}>▶ Play</button>
          <button className="small" onClick={onAddToPlaylist}>Add to playlist</button>
          <button className="small" disabled={!ffmpegOk} onClick={onExport}>Export</button>
          <button className="small danger" onClick={onDelete}>Delete</button>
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
        <div className="row-gap">{flagBtn('good', '✓ Good')}{flagBtn('bad', '✗ Bad')}{flagBtn('fav', '★ Favourite')}
        <div className="chips">
          {inst.labels.length ? inst.labels.map((l, k) => (
            <button key={k} className="chip on" title="Click to remove" onClick={() => onUpdate({ labels: inst.labels.filter((_, j) => j !== k) })}>{labelKey(l)} ✕</button>
          )) : <span className="muted">No labels yet. Use the label or player buttons.</span>}
        </div></div>
        <input placeholder="Notes" value={inst.notes ?? ''} onChange={(e) => onUpdate({ notes: e.target.value || undefined })} />
        {inst.drawings?.length ? (
          <div className="row-gap"><span className="muted">{inst.drawings.length} drawing(s) at {fmt(inst.drawingTime ?? inst.start)}</span><button className="small" onClick={() => onUpdate({ drawings: [], drawingTime: undefined })}>Clear drawings</button></div>
        ) : null}
      </div>
    </div>
  );
}
