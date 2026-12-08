import type { Calibration, PitchSize } from './pitch';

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

/** Where an event happened, in pitch metres (see core/pitch.ts). x2/y2 = where it ended, e.g. a pass. */
export interface PitchLoc {
  x: number;
  y: number;
  x2?: number;
  y2?: number;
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
  loc?: PitchLoc;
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
  pitch?: PitchSize; // metres; defaults to 105 x 68
  calibration?: Calibration; // camera <-> pitch mapping for this match's video
  nextId: number;
}

/** A toggle button that is currently recording. */
export interface OpenToggle {
  buttonId: string;
  instanceId: number;
  pressedAt: number;
}

export const PLAYER_GROUP = 'Player';
