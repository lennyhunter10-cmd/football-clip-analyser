import { describe, expect, it } from 'vitest';
import { applyLabel, pressButton, stopAll, toggleLabel, type CodingState } from '../src/core/coding';
import { buildMatrix } from '../src/core/matrix';
import { parseXml, toCsv, toXml } from '../src/core/xml';
import { newProject } from '../src/core/template';
import type { CodeButton, Project } from '../src/core/types';

const btn = (id: string, extra: Partial<CodeButton> = {}): CodeButton => ({
  id, name: id, color: '#ff0000', lead: 5, lag: 5, mode: 'instant', alsoStart: [], alsoStop: [], ...extra,
});
const state = (buttons: CodeButton[]): CodingState => ({ project: { ...newProject(), buttons, labelButtons: [] }, open: [] });

describe('code buttons', () => {
  it('instant button applies lead and lag around the press', () => {
    const r = pressButton(state([btn('Shot', { lead: 10, lag: 4 })]), 'Shot', 100, 5400);
    expect(r.project.instances).toEqual([{ id: 1, code: 'Shot', start: 90, end: 104, labels: [] }]);
  });

  it('clamps to the start and end of the video', () => {
    const s = state([btn('A', { lead: 10, lag: 10 })]);
    const r = pressButton(s, 'A', 3, 8);
    expect(r.project.instances[0]).toMatchObject({ start: 0, end: 8 });
  });

  it('toggle button opens on first press and closes on second with lag', () => {
    const s = state([btn('Poss', { mode: 'toggle', lead: 2, lag: 1 })]);
    const a = pressButton(s, 'Poss', 50, 5400);
    expect(a.open).toHaveLength(1);
    const b = pressButton(a, 'Poss', 70, 5400);
    expect(b.open).toHaveLength(0);
    expect(b.project.instances[0]).toMatchObject({ start: 48, end: 71 });
  });

  it('exclusive group closes the other toggle at the same moment', () => {
    const s = state([btn('Ours', { mode: 'toggle', lead: 0, lag: 0, group: 'P' }), btn('Theirs', { mode: 'toggle', lead: 0, lag: 0, group: 'P' })]);
    let r = pressButton(s, 'Ours', 10, 5400);
    r = pressButton(r, 'Theirs', 30, 5400);
    expect(r.open.map((o) => o.buttonId)).toEqual(['Theirs']);
    expect(r.project.instances[0]).toMatchObject({ code: 'Ours', start: 10, end: 30 });
    expect(r.project.instances[1]).toMatchObject({ code: 'Theirs', start: 30 });
  });

  it('activation link starts another button; deactivation link stops one', () => {
    const s = state([
      btn('Ours', { mode: 'toggle', lead: 0, lag: 0 }),
      btn('Won', { alsoStart: ['Ours'] }),
      btn('Lost', { alsoStop: ['Ours'] }),
    ]);
    let r = pressButton(s, 'Won', 20, 5400);
    expect(r.open.map((o) => o.buttonId)).toEqual(['Ours']);
    expect(r.project.instances).toHaveLength(2);
    // Pressing Won again must not stop the running possession.
    r = pressButton(r, 'Won', 25, 5400);
    expect(r.open).toHaveLength(1);
    r = pressButton(r, 'Lost', 40, 5400);
    expect(r.open).toHaveLength(0);
    expect(r.project.instances.find((i) => i.code === 'Ours')).toMatchObject({ start: 20, end: 40 });
  });

  it('link cycles do not loop forever', () => {
    const s = state([btn('A', { alsoStart: ['B'] }), btn('B', { alsoStart: ['A'] })]);
    const r = pressButton(s, 'A', 10, 100);
    expect(r.project.instances).toHaveLength(2);
  });

  it('stop all closes every open toggle', () => {
    let r = pressButton(state([btn('A', { mode: 'toggle', lag: 0 }), btn('B', { mode: 'toggle', lag: 0 })]), 'A', 10, 100);
    r = pressButton(r, 'B', 12, 100);
    r = stopAll(r, 20, 100);
    expect(r.open).toHaveLength(0);
    expect(r.project.instances.map((i) => i.end)).toEqual([20, 20]);
  });
});

describe('labels', () => {
  it('replaces a label in the same group, toggles off on second press', () => {
    let i = { id: 1, code: 'Shot', start: 0, end: 1, labels: [] as any[] };
    i = toggleLabel(i, { group: 'Outcome', text: 'Won' });
    i = toggleLabel(i, { group: 'Outcome', text: 'Lost' });
    expect(i.labels).toEqual([{ group: 'Outcome', text: 'Lost' }]);
    i = toggleLabel(i, { group: 'Outcome', text: 'Lost' });
    expect(i.labels).toEqual([]);
  });

  it('allows several players on one clip', () => {
    let i = { id: 1, code: 'Pass', start: 0, end: 1, labels: [] as any[] };
    i = toggleLabel(i, { group: 'Player', text: '7 Smith' });
    i = toggleLabel(i, { group: 'Player', text: '9 Jones' });
    expect(i.labels).toHaveLength(2);
  });

  it('goes to open toggles first, otherwise the selected clip', () => {
    let r: CodingState = pressButton(state([btn('Shot'), btn('Poss', { mode: 'toggle' })]), 'Shot', 10, 100);
    r = applyLabel(r, { group: 'Outcome', text: 'Won' }, 1);
    expect(r.project.instances[0].labels).toHaveLength(1);
    r = pressButton(r, 'Poss', 20, 100);
    r = applyLabel(r, { text: 'Counter' }, 1);
    expect(r.project.instances[0].labels).toHaveLength(1);
    expect(r.project.instances[1].labels).toEqual([{ text: 'Counter' }]);
  });
});

function sample(): Project {
  const p = newProject();
  p.instances = [
    { id: 1, code: 'Shot', start: 10, end: 20, labels: [{ group: 'Outcome', text: 'On target' }, { group: 'Player', text: '9 Jones' }] },
    { id: 2, code: 'Shot', start: 3000, end: 3010, labels: [{ group: 'Outcome', text: 'Off target' }], notes: 'Wide & high <left>' },
    { id: 3, code: 'Corner', start: 40.5, end: 52.25, labels: [] },
  ];
  return p;
}

describe('matrix', () => {
  it('counts instances per code and label with totals and halves', () => {
    const m = buildMatrix(sample().instances);
    expect(m.rows).toEqual(['Corner', 'Shot']);
    expect(m.rowTotals.Shot).toHaveLength(2);
    expect(m.cells.Shot['Outcome: On target']).toEqual([1]);
    expect(m.colTotals['Player: 9 Jones']).toEqual([1]);
    expect(m.all).toHaveLength(3);
    const h1 = buildMatrix(sample().instances, { half: '1', halfTime: 2700 });
    expect(h1.rowTotals.Shot).toHaveLength(1);
  });
});

describe('Sportscode-style XML', () => {
  it('round-trips instances, labels, notes and row colours', () => {
    const p = sample();
    const xml = toXml(p);
    expect(xml).toContain('<ALL_INSTANCES>');
    expect(xml).toContain('<R>');
    expect(xml).toContain('Wide &amp; high &lt;left&gt;');
    const back = parseXml(xml);
    expect(back.instances).toHaveLength(3);
    const shot = back.instances.find((i) => i.start === 10)!;
    expect(shot.labels).toEqual(p.instances[0].labels);
    expect(back.instances.find((i) => i.start === 3000)!.notes).toBe('Wide & high <left>');
    expect(back.instances.find((i) => i.code === 'Corner')).toMatchObject({ start: 40.5, end: 52.25 });
    const shotColor = p.buttons.find((b) => b.name === 'Shot')!.color;
    expect(back.rowColors.Shot).toBe(shotColor);
  });

  it('accepts a hand-written file with unescaped ampersands and no groups', () => {
    const xml = `<file><ALL_INSTANCES><instance><ID>1</ID><start>1.5</start><end>4</end><code>Set piece</code>
      <label><text>Long & high</text></label></instance></ALL_INSTANCES>
      <ROWS><row><code>Set piece</code><R>65535</R><G>0</G><B>0</B></row></ROWS></file>`;
    const r = parseXml(xml);
    expect(r.instances[0]).toEqual({ code: 'Set piece', start: 1.5, end: 4, labels: [{ text: 'Long & high' }] });
    expect(r.rowColors['Set piece']).toBe('#ff0000');
  });

  it('exports CSV with one column per label group', () => {
    const csv = toCsv(sample());
    const [header, first] = csv.split('\n');
    expect(header).toBe('ID,Code,Start,End,Duration,Flag,Notes,Outcome,Player');
    expect(first).toBe('1,Shot,10.00,20.00,10.00,,,On target,9 Jones');
  });
});

describe('CSV safety', () => {
  it('neutralises spreadsheet formulas in free text', () => {
    const p = sample();
    p.instances = [{ id: 1, code: '=HYPERLINK("x")', start: 0, end: 1, labels: [], notes: '+cmd' }];
    const row = toCsv(p).split('\n')[1];
    expect(row).toContain(`"'=HYPERLINK(""x"")"`);
    expect(row).toContain("'+cmd");
  });
});
