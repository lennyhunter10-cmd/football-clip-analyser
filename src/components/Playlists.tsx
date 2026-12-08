import { useState } from 'react';
import type { Project } from '../core/types';
import { labelKey } from '../core/coding';
import { uid } from '../core/template';
import { fmt } from '../util';
import { DotsSixVertical, Play, X } from '@phosphor-icons/react';

interface Props {
  project: Project;
  activeId: string | null;
  setActiveId: (id: string | null) => void;
  onChange: (fn: (p: Project) => Project) => void;
  onPlay: (ids: number[]) => void;
  onExport: (ids: number[], name: string, mode: 'reel' | 'separate') => void;
  ffmpegOk: boolean;
}

export function Playlists({ project, activeId, setActiveId, onChange, onPlay, onExport, ffmpegOk }: Props) {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const pl = project.playlists.find((p) => p.id === activeId) ?? null;
  const inst = (id: number) => project.instances.find((i) => i.id === id);
  const update = (patch: Partial<NonNullable<typeof pl>>) =>
    onChange((p) => ({ ...p, playlists: p.playlists.map((x) => (x.id === activeId ? { ...x, ...patch } : x)) }));

  const create = () => {
    const name = window.prompt('Playlist name', `Playlist ${project.playlists.length + 1}`);
    if (!name) return;
    const id = uid('p');
    onChange((p) => ({ ...p, playlists: [...p.playlists, { id, name, items: [] }] }));
    setActiveId(id);
  };

  const items = pl ? pl.items.filter((it) => inst(it.instanceId)) : [];
  const ids = items.map((it) => it.instanceId);

  return (
    <div className="playlists">
      <div className="panel-head">
        <div className="row-gap">
          <select className="small" value={activeId ?? ''} onChange={(e) => setActiveId(e.target.value || null)}>
            <option value="">Choose a playlist…</option>
            {project.playlists.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.items.length})</option>)}
          </select>
          <button className="small" onClick={create}>+ New playlist</button>
          {pl && (
            <>
              <button className="small" onClick={() => { const n = window.prompt('Rename playlist', pl.name); if (n) update({ name: n }); }}>Rename</button>
              <button className="small danger" onClick={() => { if (window.confirm(`Delete playlist "${pl.name}"? The clips stay on the timeline.`)) { onChange((p) => ({ ...p, playlists: p.playlists.filter((x) => x.id !== pl.id) })); setActiveId(null); } }}>Delete</button>
            </>
          )}
        </div>
        {pl && (
          <div className="row-gap">
            <button className="small" disabled={!ids.length} onClick={() => onPlay(ids)}><Play size={12} weight="fill" />Play all</button>
            <button className="small primary" disabled={!ids.length || !ffmpegOk} title={ffmpegOk ? '' : 'Install FFmpeg to export video'} onClick={() => onExport(ids, pl.name, 'reel')}>Export as one video</button>
            <button className="small" disabled={!ids.length || !ffmpegOk} onClick={() => onExport(ids, pl.name, 'separate')}>Export separate clips</button>
          </div>
        )}
      </div>
      {!pl && <p className="muted pad">Create a playlist, then add clips from the clip panel (“Add to playlist”) or by right-clicking a matrix cell.</p>}
      {pl && !items.length && <p className="muted pad">This playlist is empty.</p>}
      {pl && items.length > 0 && (
        <ol className="pl-items">
          {items.map((it, k) => {
            const i = inst(it.instanceId)!;
            return (
              <li
                key={`${it.instanceId}-${k}`}
                draggable
                onDragStart={() => setDragIdx(k)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx == null || dragIdx === k) return;
                  const next = [...pl.items];
                  const [m] = next.splice(dragIdx, 1);
                  next.splice(k, 0, m);
                  update({ items: next });
                  setDragIdx(null);
                }}
              >
                <span className="grip" aria-hidden="true"><DotsSixVertical size={16} /></span>
                <span className="swatch" style={{ background: project.buttons.find((b) => b.name === i.code)?.color ?? project.rowColors[i.code] ?? '#78909c' }} />
                <button className="link" onClick={() => onPlay([i.id])}>{i.code}</button>
                <span className="muted">{fmt(i.start)} · {(i.end - i.start).toFixed(1)}s</span>
                <span className="labels">{i.labels.map(labelKey).join(', ')}</span>
                <input
                  className="small note"
                  placeholder="Note for this clip"
                  value={it.note ?? ''}
                  onChange={(e) => update({ items: pl.items.map((x, j) => (j === k ? { ...x, note: e.target.value } : x)) })}
                />
                <button className="small" onClick={() => update({ items: pl.items.filter((_, j) => j !== k) })} title="Remove from playlist" aria-label="Remove from playlist"><X size={12} /></button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
