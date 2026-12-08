// Starter code windows (P0.11). Original button sets written for this project.
import type { CodeButton, LabelButton, Project } from './types';

let n = 0;
const id = (p: string) => `${p}${++n}`;

function btn(name: string, color: string, extra: Partial<CodeButton> = {}): CodeButton {
  return { id: id('b'), name, color, lead: 5, lag: 5, mode: 'instant', alsoStart: [], alsoStop: [], ...extra };
}
function lbl(group: string, text: string, color: string, hotkey?: string): LabelButton {
  return { id: id('l'), group, text, color, ...(hotkey ? { hotkey } : {}) };
}

export interface Template {
  name: string;
  buttons: CodeButton[];
  labelButtons: LabelButton[];
}

export function teamTemplate(): Template {
  const ourPoss = btn('Our possession', '#2e7d32', { mode: 'toggle', lead: 0, lag: 0, group: 'Possession', hotkey: 'q' });
  const theirPoss = btn('Their possession', '#c62828', { mode: 'toggle', lead: 0, lag: 0, group: 'Possession', hotkey: 'w' });
  const buttons = [
    ourPoss,
    theirPoss,
    btn('Attack', '#1565c0', { lead: 8, lag: 4, hotkey: 'a' }),
    btn('Defence', '#6a1b9a', { lead: 8, lag: 4, hotkey: 's' }),
    btn('Shot', '#ef6c00', { lead: 10, lag: 4, hotkey: 'd' }),
    btn('Goal', '#f9a825', { lead: 15, lag: 8, hotkey: 'g' }),
    btn('Corner', '#00838f', { lead: 3, lag: 12, hotkey: 'c' }),
    btn('Free kick', '#00695c', { lead: 3, lag: 12, hotkey: 'f' }),
    btn('Throw-in', '#558b2f', { lead: 2, lag: 6, hotkey: 't' }),
    btn('Cross', '#4527a0', { lead: 6, lag: 4, hotkey: 'x' }),
    btn('Ball won', '#2e7d32', { lead: 6, lag: 6, hotkey: 'z' }),
    btn('Ball lost', '#b71c1c', { lead: 6, lag: 6, hotkey: 'v' }),
    btn('Transition', '#ad1457', { lead: 4, lag: 10, hotkey: 'n' }),
    btn('Pressing', '#37474f', { lead: 4, lag: 6, hotkey: 'p' }),
  ];
  // Winning or losing the ball switches possession.
  const won = buttons.find((b) => b.name === 'Ball won')!;
  const lost = buttons.find((b) => b.name === 'Ball lost')!;
  won.alsoStart = [ourPoss.id];
  lost.alsoStart = [theirPoss.id];
  return {
    name: 'Team analysis',
    buttons,
    labelButtons: [
      lbl('Outcome', 'Won', '#43a047', '1'),
      lbl('Outcome', 'Lost', '#e53935', '2'),
      lbl('Zone', 'Defensive third', '#5c6bc0', '3'),
      lbl('Zone', 'Middle third', '#7e57c2', '4'),
      lbl('Zone', 'Final third', '#ab47bc', '5'),
      lbl('Side', 'Left', '#78909c', '6'),
      lbl('Side', 'Centre', '#78909c', '7'),
      lbl('Side', 'Right', '#78909c', '8'),
      lbl('Shot', 'On target', '#fb8c00'),
      lbl('Shot', 'Off target', '#fb8c00'),
      lbl('Shot', 'Blocked', '#fb8c00'),
    ],
  };
}

export function playerTemplate(): Template {
  return {
    name: 'Individual player',
    buttons: [
      btn('Pass', '#1565c0', { lead: 3, lag: 3, hotkey: 'a' }),
      btn('Receive', '#0277bd', { lead: 3, lag: 3, hotkey: 's' }),
      btn('Dribble', '#00838f', { lead: 4, lag: 4, hotkey: 'd' }),
      btn('Shot', '#ef6c00', { lead: 6, lag: 4, hotkey: 'f' }),
      btn('Duel', '#6a1b9a', { lead: 4, lag: 4, hotkey: 'g' }),
      btn('Interception', '#2e7d32', { lead: 4, lag: 4, hotkey: 'z' }),
      btn('Off the ball run', '#455a64', { mode: 'toggle', lead: 2, lag: 2, hotkey: 'x' }),
    ],
    labelButtons: [
      lbl('Outcome', 'Successful', '#43a047', '1'),
      lbl('Outcome', 'Unsuccessful', '#e53935', '2'),
      lbl('Direction', 'Forward', '#5c6bc0', '3'),
      lbl('Direction', 'Sideways', '#7e57c2', '4'),
      lbl('Direction', 'Backward', '#ab47bc', '5'),
      lbl('Foot', 'Left', '#78909c'),
      lbl('Foot', 'Right', '#78909c'),
      lbl('Foot', 'Head', '#78909c'),
    ],
  };
}

export function setPieceTemplate(): Template {
  return {
    name: 'Set pieces',
    buttons: [
      btn('Corner for', '#00838f', { lead: 3, lag: 12, hotkey: 'a' }),
      btn('Corner against', '#c62828', { lead: 3, lag: 12, hotkey: 's' }),
      btn('Free kick for', '#00695c', { lead: 3, lag: 12, hotkey: 'd' }),
      btn('Free kick against', '#b71c1c', { lead: 3, lag: 12, hotkey: 'f' }),
      btn('Penalty', '#f9a825', { lead: 5, lag: 8, hotkey: 'g' }),
      btn('Throw-in', '#558b2f', { lead: 2, lag: 8, hotkey: 'z' }),
    ],
    labelButtons: [
      lbl('Delivery', 'Inswing', '#5c6bc0', '1'),
      lbl('Delivery', 'Outswing', '#5c6bc0', '2'),
      lbl('Delivery', 'Short', '#5c6bc0', '3'),
      lbl('Target', 'Near post', '#7e57c2', '4'),
      lbl('Target', 'Far post', '#7e57c2', '5'),
      lbl('Target', 'Edge of box', '#7e57c2', '6'),
      lbl('Outcome', 'Shot', '#43a047'),
      lbl('Outcome', 'Goal', '#f9a825'),
      lbl('Outcome', 'Cleared', '#e53935'),
    ],
  };
}

export const TEMPLATES = [teamTemplate, playerTemplate, setPieceTemplate];

export function newProject(): Project {
  const t = teamTemplate();
  return {
    version: 1,
    name: 'Untitled match',
    teams: { home: 'Home', away: 'Away' },
    buttons: t.buttons,
    labelButtons: t.labelButtons,
    players: [],
    instances: [],
    playlists: [],
    rowColors: {},
    nextId: 1,
  };
}

export function uid(prefix = 'x') {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
