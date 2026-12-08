import { useState } from 'react';
import type { CodeButton, Label, LabelButton, OpenToggle, Player, Project } from '../core/types';
import { PLAYER_GROUP } from '../core/types';
import { TEMPLATES, uid } from '../core/template';
import { Record, Stop } from '@phosphor-icons/react';

interface Props {
  project: Project;
  open: OpenToggle[];
  targetLabels: Label[]; // labels on the instance(s) a label press will go to
  hasTarget: boolean;
  onPress: (buttonId: string) => void;
  onLabel: (label: Label) => void;
  onStopAll: () => void;
  onChange: (fn: (p: Project) => Project) => void;
}

const RESERVED = new Set([' ', 'j', 'k', 'l', 'i', 'o', ',', '.', 'enter']);

export function CodeWindow({ project, open, targetLabels, hasTarget, onPress, onLabel, onStopAll, onChange }: Props) {
  const [edit, setEdit] = useState(false);
  const [editing, setEditing] = useState<{ kind: 'code' | 'label'; id: string } | null>(null);
  const has = (l: Label) => targetLabels.some((t) => (t.group || '') === (l.group || '') && t.text === l.text);
  const groups = [...new Set(project.labelButtons.map((l) => l.group))];
  const usedKeys = new Map<string, string>();
  for (const b of project.buttons) if (b.hotkey) usedKeys.set(b.hotkey, b.name);
  for (const l of project.labelButtons) if (l.hotkey) usedKeys.set(l.hotkey, l.text);

  const addCode = () => {
    const b: CodeButton = { id: uid('b'), name: 'New code', color: '#546e7a', lead: 5, lag: 5, mode: 'instant', alsoStart: [], alsoStop: [] };
    onChange((p) => ({ ...p, buttons: [...p.buttons, b] }));
    setEditing({ kind: 'code', id: b.id });
  };
  const addLabel = () => {
    const l: LabelButton = { id: uid('l'), group: 'Outcome', text: 'New label', color: '#fbc02d' };
    onChange((p) => ({ ...p, labelButtons: [...p.labelButtons, l] }));
    setEditing({ kind: 'label', id: l.id });
  };
  const loadTemplate = (k: number) => {
    if (!window.confirm('Replace the current buttons with this template? Your coded clips are kept.')) return;
    const t = TEMPLATES[k]();
    onChange((p) => ({ ...p, buttons: t.buttons, labelButtons: t.labelButtons }));
  };
  const saveTemplate = () => {
    const data = JSON.stringify({ name: project.name + ' buttons', buttons: project.buttons, labelButtons: project.labelButtons }, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = 'code-window.json';
    a.click();
  };
  const loadTemplateFile = (f: File) =>
    f.text().then((t) => {
      const d = JSON.parse(t);
      if (!Array.isArray(d.buttons)) throw new Error('Not a code window file');
      onChange((p) => ({ ...p, buttons: d.buttons, labelButtons: d.labelButtons ?? [] }));
    }).catch((e) => alert(e.message));

  const players = (team: 'home' | 'away') => project.players.filter((p) => p.team === team);
  const playerLabel = (p: Player): Label => ({ group: PLAYER_GROUP, text: `${p.number ? p.number + ' ' : ''}${p.name}` });

  return (
    <div className="code-window">
      <div className="panel-head">
        <h2>Code window</h2>
        <div className="row-gap">
          {open.length > 0 && !edit && (
            <button className="small danger" onClick={onStopAll} title="Stop all recording buttons (Enter)">
              <Stop size={12} weight="fill" />Stop {open.length}
            </button>
          )}
          <button className={`small ${edit ? 'primary' : ''}`} onClick={() => { setEdit(!edit); setEditing(null); }}>
            {edit ? 'Done editing' : 'Edit buttons'}
          </button>
        </div>
      </div>

      {edit && (
        <div className="edit-bar">
          <button className="small" onClick={addCode}>+ Code button</button>
          <button className="small" onClick={addLabel}>+ Label button</button>
          <select className="small" value="" onChange={(e) => e.target.value && loadTemplate(Number(e.target.value))}>
            <option value="">Load template…</option>
            {TEMPLATES.map((t, k) => <option key={k} value={k}>{t().name}</option>)}
          </select>
          <button className="small" onClick={saveTemplate}>Save buttons</button>
          <label className="small file-btn">Load buttons<input type="file" accept=".json" onChange={(e) => e.target.files?.[0] && loadTemplateFile(e.target.files[0])} /></label>
        </div>
      )}

      {edit && editing && (
        <ButtonEditor
          key={editing.id}
          project={project}
          editing={editing}
          usedKeys={usedKeys}
          onChange={onChange}
          onClose={() => setEditing(null)}
        />
      )}
      {edit && !editing && <p className="muted pad">Click a button to change it.</p>}
      <div className="btn-grid codes">
        {project.buttons.map((b, idx) => {
          const isOpen = open.some((o) => o.buttonId === b.id);
          return (
            <button
              key={b.id}
              className={`code-btn ${isOpen ? 'recording' : ''} ${editing?.id === b.id ? 'selected' : ''}`}
              style={{ ['--c' as any]: b.color, ['--i' as any]: idx }}
              aria-pressed={b.mode === 'toggle' ? isOpen : undefined}
              onClick={() => (edit ? setEditing({ kind: 'code', id: b.id }) : onPress(b.id))}
              title={`${b.mode === 'toggle' ? 'Toggle: press to start, press again to stop' : 'One press'} · lead ${b.lead}s · lag ${b.lag}s${b.group ? ` · group ${b.group}` : ''}`}
            >
              {b.hotkey && <kbd className="btn-key">{b.hotkey.toUpperCase()}</kbd>}
              <span className="btn-name">{b.name}</span>
              <span className="btn-meta">
                {b.mode === 'toggle' && <Record size={11} weight={isOpen ? 'fill' : 'regular'} />}
                {b.mode === 'toggle' && !b.lead && !b.lag ? <span>Toggle</span> : <><span>-{b.lead}s</span><span>+{b.lag}s</span></>}
              </span>
            </button>
          );
        })}
      </div>

      <div className="section-title">
        <h3>Labels</h3>
        {!edit && <span className={`target ${hasTarget ? 'live' : ''}`}>{hasTarget ? (open.length ? `Adding to ${open.length} recording clip${open.length > 1 ? 's' : ''}` : 'Adding to the selected clip') : 'Code or select a clip first'}</span>}
      </div>
      {groups.map((g) => (
        <div key={g} className="label-group">
          <div className="group-name">{g || 'No group'}</div>
          <div className="btn-grid labels">
            {project.labelButtons.filter((l) => l.group === g).map((l) => (
              <button
                key={l.id}
                className={`label-btn ${has(l) ? 'on' : ''} ${editing?.id === l.id ? 'selected' : ''}`}
                style={{ ['--lc' as any]: l.color, background: has(l) ? l.color : undefined }}
                disabled={!edit && !hasTarget}
                onClick={() => (edit ? setEditing({ kind: 'label', id: l.id }) : onLabel({ group: l.group || undefined, text: l.text }))}
              >
                {l.text}{l.hotkey ? <span className="key">{l.hotkey.toUpperCase()}</span> : null}
              </button>
            ))}
          </div>
        </div>
      ))}

      {project.players.length > 0 && !edit && (
        <>
          <div className="section-title"><h3>Players</h3></div>
          {(['home', 'away'] as const).map((team) =>
            players(team).length ? (
              <div key={team} className="label-group">
                <div className="group-name">{project.teams[team]}</div>
                <div className="btn-grid labels">
                  {players(team).map((p) => {
                    const l = playerLabel(p);
                    return (
                      <button key={p.id} className={`label-btn player ${team} ${has(l) ? 'on' : ''}`} disabled={!hasTarget} onClick={() => onLabel(l)}>
                        {l.text}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null,
          )}
        </>
      )}

    </div>
  );
}

function ButtonEditor({
  project, editing, usedKeys, onChange, onClose,
}: {
  project: Project;
  editing: { kind: 'code' | 'label'; id: string };
  usedKeys: Map<string, string>;
  onChange: (fn: (p: Project) => Project) => void;
  onClose: () => void;
}) {
  const hotkeyInput = (value: string | undefined, set: (v: string | undefined) => void, selfName: string) => (
    <label>
      Hotkey
      <input
        value={value ?? ''}
        maxLength={1}
        placeholder="none"
        onChange={(e) => {
          const k = e.target.value.toLowerCase();
          if (!k) return set(undefined);
          if (RESERVED.has(k)) return alert(`"${k}" is used for playback. Pick another key.`);
          const owner = usedKeys.get(k);
          if (owner && owner !== selfName) return alert(`"${k.toUpperCase()}" is already used by ${owner}.`);
          set(k);
        }}
      />
    </label>
  );

  if (editing.kind === 'label') {
    const l = project.labelButtons.find((x) => x.id === editing.id);
    if (!l) return null;
    const set = (patch: Partial<LabelButton>) =>
      onChange((p) => ({ ...p, labelButtons: p.labelButtons.map((x) => (x.id === l.id ? { ...x, ...patch } : x)) }));
    return (
      <div className="editor">
        <div className="panel-head"><strong>Label button</strong><button className="small" onClick={onClose}>Close</button></div>
        <label>Group<input value={l.group} onChange={(e) => set({ group: e.target.value })} /></label>
        <label>Text<input value={l.text} onChange={(e) => set({ text: e.target.value })} /></label>
        <label>Colour<input type="color" value={l.color} onChange={(e) => set({ color: e.target.value })} /></label>
        {hotkeyInput(l.hotkey, (hotkey) => set({ hotkey }), l.text)}
        <p className="muted">Labels in the same group replace each other on a clip.</p>
        <button className="small danger" onClick={() => { onChange((p) => ({ ...p, labelButtons: p.labelButtons.filter((x) => x.id !== l.id) })); onClose(); }}>Delete label button</button>
      </div>
    );
  }

  const b = project.buttons.find((x) => x.id === editing.id);
  if (!b) return null;
  const set = (patch: Partial<CodeButton>) =>
    onChange((p) => {
      let buttons = p.buttons.map((x) => (x.id === b.id ? { ...x, ...patch } : x));
      let instances = p.instances;
      // Renaming a code renames its existing clips too, so the timeline row stays together.
      if (patch.name !== undefined && patch.name !== b.name && !p.buttons.some((x) => x.id !== b.id && x.name === b.name)) {
        instances = instances.map((i) => (i.code === b.name ? { ...i, code: patch.name! } : i));
      }
      return { ...p, buttons, instances };
    });
  const others = project.buttons.filter((x) => x.id !== b.id);
  const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const num = (v: string) => Math.max(0, Math.min(60, Number(v) || 0));

  return (
    <div className="editor">
      <div className="panel-head"><strong>Code button</strong><button className="small" onClick={onClose}>Close</button></div>
      <label>Name<input value={b.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <label>Colour<input type="color" value={b.color} onChange={(e) => set({ color: e.target.value })} /></label>
      <label>
        Type
        <select value={b.mode} onChange={(e) => set({ mode: e.target.value as CodeButton['mode'] })}>
          <option value="instant">One press (lead + lag around the press)</option>
          <option value="toggle">Toggle (press to start, press again to stop)</option>
        </select>
      </label>
      <div className="two">
        <label>Lead (s)<input type="number" min={0} max={60} step={0.5} value={b.lead} onChange={(e) => set({ lead: num(e.target.value) })} /></label>
        <label>Lag (s)<input type="number" min={0} max={60} step={0.5} value={b.lag} onChange={(e) => set({ lag: num(e.target.value) })} /></label>
      </div>
      {hotkeyInput(b.hotkey, (hotkey) => set({ hotkey }), b.name)}
      <label>
        Exclusive group
        <input value={b.group ?? ''} placeholder="e.g. Possession" onChange={(e) => set({ group: e.target.value || undefined })} />
      </label>
      <p className="muted">Starting a button stops any other running button with the same group.</p>
      {others.length > 0 && (
        <>
          <div className="group-name">Also start when pressed</div>
          <div className="chips">
            {others.map((o) => (
              <button key={o.id} className={`chip ${b.alsoStart.includes(o.id) ? 'on' : ''}`} onClick={() => set({ alsoStart: toggleIn(b.alsoStart, o.id) })}>{o.name}</button>
            ))}
          </div>
          <div className="group-name">Also stop when pressed</div>
          <div className="chips">
            {others.filter((o) => o.mode === 'toggle').map((o) => (
              <button key={o.id} className={`chip ${b.alsoStop.includes(o.id) ? 'on' : ''}`} onClick={() => set({ alsoStop: toggleIn(b.alsoStop, o.id) })}>{o.name}</button>
            ))}
          </div>
        </>
      )}
      <button
        className="small danger"
        onClick={() => {
          onChange((p) => ({
            ...p,
            buttons: p.buttons.filter((x) => x.id !== b.id).map((x) => ({ ...x, alsoStart: x.alsoStart.filter((y) => y !== b.id), alsoStop: x.alsoStop.filter((y) => y !== b.id) })),
          }));
          onClose();
        }}
      >
        Delete code button
      </button>
    </div>
  );
}
