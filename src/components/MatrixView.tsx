import { useMemo, useState } from 'react';
import type { Project } from '../core/types';
import { buildMatrix } from '../core/matrix';
import { fmt, parseTime } from '../util';

interface Props {
  project: Project;
  halfTime: number | null;
  onSetHalfTime: (t: number | null) => void;
  onPlay: (ids: number[]) => void;
  onAddToPlaylist: (ids: number[]) => void;
}

export function MatrixView({ project, halfTime, onSetHalfTime, onPlay, onAddToPlaylist }: Props) {
  const [half, setHalf] = useState<'all' | '1' | '2'>('all');
  const [group, setGroup] = useState('');
  const groups = useMemo(() => [...new Set(project.instances.flatMap((i) => i.labels.map((l) => l.group ?? '')))].filter(Boolean).sort(), [project.instances]);
  const m = useMemo(
    () => buildMatrix(project.instances, { half, halfTime: halfTime ?? undefined, groupFilter: group || undefined }),
    [project.instances, half, halfTime, group],
  );
  const byStart = (ids: number[]) => {
    const pos = new Map(project.instances.map((i) => [i.id, i.start]));
    return [...ids].sort((a, b) => (pos.get(a) ?? 0) - (pos.get(b) ?? 0));
  };
  const cell = (ids: number[] | undefined, cls = '') =>
    ids && ids.length ? (
      <td className={`cell ${cls}`} onClick={() => onPlay(byStart(ids))} onContextMenu={(e) => { e.preventDefault(); onAddToPlaylist(byStart(ids)); }} title="Click to play these clips. Right-click to add them to a playlist.">
        {ids.length}
      </td>
    ) : (
      <td className={`cell empty ${cls}`}>·</td>
    );

  return (
    <div className="matrix">
      <div className="panel-head">
        <div className="row-gap">
          <select className="small" value={half} onChange={(e) => setHalf(e.target.value as any)} disabled={halfTime == null}>
            <option value="all">Whole match</option>
            <option value="1">1st half</option>
            <option value="2">2nd half</option>
          </select>
          <span className="muted">2nd half starts at</span>
          <input
            className="small"
            style={{ width: 80 }}
            placeholder="mm:ss"
            defaultValue={halfTime != null ? fmt(halfTime, false) : ''}
            onBlur={(e) => onSetHalfTime(e.target.value ? parseTime(e.target.value) : null)}
          />
          <select className="small" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">All label groups</option>
            {groups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
        <span className="muted">Counts are clips. Click a number to play; right-click to add to a playlist.</span>
      </div>
      {m.rows.length ? (
        <div className="matrix-scroll">
          <table>
            <thead>
              <tr>
                <th className="corner">Code</th>
                <th className="total">Total</th>
                {m.cols.map((c) => <th key={c}>{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {m.rows.map((r) => (
                <tr key={r}>
                  <th className="rowh">{r}</th>
                  {cell(m.rowTotals[r], 'total')}
                  {m.cols.map((c) => <td key={c} style={{ display: 'contents' }}>{cell(m.cells[r][c])}</td>)}
                </tr>
              ))}
              <tr className="totals">
                <th className="rowh">Total</th>
                {cell(m.all, 'total')}
                {m.cols.map((c) => <td key={c} style={{ display: 'contents' }}>{cell(m.colTotals[c], 'total')}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted pad">The matrix fills in as you code clips and add labels.</p>
      )}
    </div>
  );
}
