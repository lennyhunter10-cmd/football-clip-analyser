// Core data model. Plain JSON so projects can be saved, diffed and later stored in SQLite.

export type ButtonMode = 'instant' | 'toggle';

export interface CodeButton {
  id: string;
  name: string; // becomes the instance's code / timeline row
  color: string; // #rrggbb
  hotkey?: string; // single lowercase key
  lead: number; // seconds before the press
  lag: number; // seconds after the press (instant) or after the stop press (toggle)
  mode: ButtonMode;
  group?: string; // exclusive group: starting one closes other open toggles in the group
  alsoStart: string[]; // ids of buttons to activate together with this one
  alsoStop: string[]; // ids of toggle buttons to stop when this one is pressed
}

export interface LabelButton {
  id: string;
  group: string; // e.g. "Outcome"; empty string = no group
  text: string; // e.g. "Won"
  color: string;
  hotkey?: string;
}

export type Team = 'home' | 'away';

export interface Player {
  id: string;
  team: Team;
  number: string;
  name: string;
  position?: string;
}

export interface Label {
  group?: string;
  text: string;
}

export type Flag = 'good' | 'bad' | 'fav';

export interface Point {
  x: number; // 0..1 of video width
  y: number; // 0..1 of video height
}

export interface Drawing {
  kind: 'pen' | 'arrow' | 'line' | 'circle' | 'text';
  color: string;
  points: Point[];
  text?: string;
}

export interface Instance {
  id: number;
  code: string;
  start: number;
  end: number;
  labels: Label[];
  notes?: string;
  flag?: Flag;
  drawings?: Drawing[];
  drawingTime?: number; // video time the drawings belong to
}

export interface PlaylistItem {
  instanceId: number;
  note?: string;
}

export interface Playlist {
  id: string;
  name: string;
  items: PlaylistItem[];
}

export interface Project {
  version: 1;
  name: string;
  videoPath?: string;
  teams: { home: string; away: string };
  buttons: CodeButton[];
  labelButtons: LabelButton[];
  players: Player[];
  instances: Instance[];
  playlists: Playlist[];
  rowColors: Record<string, string>; // colour per code (imported rows or button colours)
  halfTime?: number; // seconds where the second half starts, for per-half matrix splits
  nextId: number;
}

/** A toggle button that is currently recording. */
export interface OpenToggle {
  buttonId: string;
  instanceId: number;
  pressedAt: number;
}

export const PLAYER_GROUP = 'Player';
