// The coding engine: what happens when an analyst presses a code or label button.
// Pure functions so the behaviour is easy to test (see tests/coding.test.ts).

import type { CodeButton, Instance, Label, OpenToggle, Project } from './types';
import { PLAYER_GROUP } from './types';

export interface CodingState {
  project: Project;
  open: OpenToggle[];
}

export interface PressResult extends CodingState {
  touched: number[]; // instance ids created or closed by this press, last one = most relevant
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function round(t: number) {
  return Math.round(t * 1000) / 1000;
}

function closeToggle(state: CodingState, toggle: OpenToggle, t: number, duration: number): CodingState {
  const btn = state.project.buttons.find((b) => b.id === toggle.buttonId);
  const lag = btn?.lag ?? 0;
  const instances = state.project.instances.map((i) =>
    i.id === toggle.instanceId ? { ...i, end: round(clamp(Math.max(t + lag, i.start), 0, duration)) } : i,
  );
  return {
    project: { ...state.project, instances },
    open: state.open.filter((o) => o !== toggle),
  };
}

function closeGroup(state: CodingState, btn: CodeButton, t: number, duration: number): CodingState {
  if (!btn.group) return state;
  let s = state;
  for (const o of state.open) {
    if (o.buttonId === btn.id) continue;
    const other = s.project.buttons.find((b) => b.id === o.buttonId);
    if (other?.group && other.group === btn.group) s = closeToggle(s, o, t, duration);
  }
  return s;
}

function addInstance(state: CodingState, inst: Omit<Instance, 'id'>): { state: CodingState; id: number } {
  const id = state.project.nextId;
  const project = {
    ...state.project,
    nextId: id + 1,
    instances: [...state.project.instances, { ...inst, id }],
  };
  return { state: { ...state, project }, id };
}

/**
 * Press a code button at video time t (seconds).
 * - instant: one instance from t - lead to t + lag
 * - toggle: first press opens an instance at t - lead; second press closes it at t + lag
 * - exclusive group: starting a button closes other open toggles with the same group
 * - alsoStop / alsoStart: links to other buttons
 */
export function pressButton(
  state: CodingState,
  buttonId: string,
  t: number,
  duration: number,
  visited: Set<string> = new Set(),
): PressResult {
  const btn = state.project.buttons.find((b) => b.id === buttonId);
  if (!btn || visited.has(buttonId)) return { ...state, touched: [] };
  visited.add(buttonId);
  const dur = duration > 0 ? duration : Number.MAX_SAFE_INTEGER;
  let s: CodingState = state;
  const touched: number[] = [];

  const already = s.open.find((o) => o.buttonId === btn.id);
  if (btn.mode === 'toggle' && already) {
    // Second press: stop recording.
    s = closeToggle(s, already, t, dur);
    touched.push(already.instanceId);
  } else {
    s = closeGroup(s, btn, t, dur);
    const start = round(clamp(t - btn.lead, 0, dur));
    if (btn.mode === 'instant') {
      const end = round(clamp(t + btn.lag, start, dur));
      const r = addInstance(s, { code: btn.name, start, end, labels: [] });
      s = r.state;
      touched.push(r.id);
    } else {
      const r = addInstance(s, { code: btn.name, start, end: round(clamp(t, start, dur)), labels: [] });
      s = { ...r.state, open: [...r.state.open, { buttonId: btn.id, instanceId: r.id, pressedAt: t }] };
      touched.push(r.id);
    }
  }

  for (const stopId of btn.alsoStop) {
    const o = s.open.find((x) => x.buttonId === stopId);
    if (o) {
      s = closeToggle(s, o, t, dur);
      touched.unshift(o.instanceId);
    }
  }
  for (const startId of btn.alsoStart) {
    const linked = s.project.buttons.find((b) => b.id === startId);
    if (!linked) continue;
    // Activation links start a button; they never stop one that is already running.
    if (linked.mode === 'toggle' && s.open.some((o) => o.buttonId === startId)) continue;
    const r = pressButton(s, startId, t, duration, visited);
    s = { project: r.project, open: r.open };
    touched.unshift(...r.touched);
  }
  return { ...s, touched };
}

/** Stop every open toggle (Enter key). */
export function stopAll(state: CodingState, t: number, duration: number): PressResult {
  let s = state;
  const touched: number[] = [];
  for (const o of [...state.open]) {
    s = closeToggle(s, o, t, duration > 0 ? duration : Number.MAX_SAFE_INTEGER);
    touched.push(o.instanceId);
  }
  return { ...s, touched };
}

/** While a toggle is open, stretch its provisional end to the playhead so the timeline shows it growing. */
export function extendOpen(state: CodingState, t: number): CodingState {
  if (!state.open.length) return state;
  const ids = new Set(state.open.map((o) => o.instanceId));
  let changed = false;
  const instances = state.project.instances.map((i) => {
    if (ids.has(i.id) && t > i.end) {
      changed = true;
      return { ...i, end: round(t) };
    }
    return i;
  });
  return changed ? { ...state, project: { ...state.project, instances } } : state;
}

/**
 * Add or remove a label on an instance.
 * - Same label pressed again: removed (toggle).
 * - A label in a group replaces another label of that group (Outcome: Won replaces Outcome: Lost),
 *   except the Player group, where several players can be tagged on one clip.
 */
export function toggleLabel(inst: Instance, label: Label): Instance {
  const g = label.group || undefined;
  const same = (l: Label) => (l.group || undefined) === g && l.text === label.text;
  if (inst.labels.some(same)) return { ...inst, labels: inst.labels.filter((l) => !same(l)) };
  let labels = inst.labels;
  if (g && g !== PLAYER_GROUP) labels = labels.filter((l) => (l.group || undefined) !== g);
  return { ...inst, labels: [...labels, { ...(g ? { group: g } : {}), text: label.text }] };
}

/**
 * Which instances a label press goes to: every open toggle, otherwise the selected instance
 * (after a code press, the new instance is selected automatically).
 */
export function labelTargets(state: CodingState, selectedId: number | null): number[] {
  if (state.open.length) return state.open.map((o) => o.instanceId);
  return selectedId != null && state.project.instances.some((i) => i.id === selectedId) ? [selectedId] : [];
}

export function applyLabel(state: CodingState, label: Label, selectedId: number | null): CodingState {
  const targets = new Set(labelTargets(state, selectedId));
  if (!targets.size) return state;
  const instances = state.project.instances.map((i) => (targets.has(i.id) ? toggleLabel(i, label) : i));
  return { ...state, project: { ...state.project, instances } };
}

export function labelKey(l: Label) {
  return l.group ? `${l.group}: ${l.text}` : l.text;
}
