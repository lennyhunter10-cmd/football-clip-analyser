import { useState } from 'react';
import type { Player, Project, Team } from '../core/types';
import { uid } from '../core/template';
import { X } from '@phosphor-icons/react';

interface Props {
  project: Project;
  onChange: (fn: (p: Project) => Project) => void;
}

export function Squad({ project, onChange }: Props) {
  const [paste, setPaste] = useState<{ team: Team; text: string } | null>(null);
  const setTeam = (team: Team, name: string) => onChange((p) => ({ ...p, teams: { ...p.teams, [team]: name } }));
  const setPlayer = (id: string, patch: Partial<Player>) => onChange((p) => ({ ...p, players: p.players.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const add = (team: Team) => onChange((p) => ({ ...p, players: [...p.players, { id: uid('pl'), team, number: '', name: 'Player' }] }));
  const importList = () => {
    if (!paste) return;
    // One player per line: "7 Smith" or "7, Smith, Winger"
    const players = paste.text.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
      const m = /^(\d+)[\s,.;-]+([^,;]+)(?:[,;]\s*(.+))?$/.exec(line);
      return m
        ? { id: uid('pl'), team: paste.team, number: m[1], name: m[2].trim(), ...(m[3] ? { position: m[3].trim() } : {}) }
        : { id: uid('pl'), team: paste.team, number: '', name: line };
    });
    onChange((p) => ({ ...p, players: [...p.players, ...players] }));
    setPaste(null);
  };

  return (
    <div className="squad">
      {(['home', 'away'] as const).map((team) => (
        <div key={team} className="squad-col">
          <div className="panel-head">
            <input className="team-name" value={project.teams[team]} onChange={(e) => setTeam(team, e.target.value)} />
            <div className="row-gap">
              <button className="small" onClick={() => add(team)}>+ Player</button>
              <button className="small" onClick={() => setPaste({ team, text: '' })}>Paste list</button>
            </div>
          </div>
          {paste?.team === team && (
            <div className="paste">
              <textarea rows={6} placeholder={'One player per line, e.g.\n1 Jones, GK\n7 Smith, RW'} value={paste.text} onChange={(e) => setPaste({ team, text: e.target.value })} />
              <div className="row-gap"><button className="small primary" onClick={importList}>Add players</button><button className="small" onClick={() => setPaste(null)}>Cancel</button></div>
            </div>
          )}
          <table className="players">
            <thead><tr><th>#</th><th>Name</th><th>Position</th><th /></tr></thead>
            <tbody>
              {project.players.filter((p) => p.team === team).map((p) => (
                <tr key={p.id}>
                  <td><input className="num" value={p.number} onChange={(e) => setPlayer(p.id, { number: e.target.value })} /></td>
                  <td><input value={p.name} onChange={(e) => setPlayer(p.id, { name: e.target.value })} /></td>
                  <td><input value={p.position ?? ''} onChange={(e) => setPlayer(p.id, { position: e.target.value })} /></td>
                  <td><button className="small" onClick={() => onChange((pr) => ({ ...pr, players: pr.players.filter((x) => x.id !== p.id) }))} aria-label={`Remove ${p.name}`}><X size={12} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">Players appear as buttons in the code window and are saved as “Player” labels on clips.</p>
        </div>
      ))}
    </div>
  );
}
