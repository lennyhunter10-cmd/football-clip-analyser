// Code matrix: rows = codes, columns = labels ("group: text"), cells = instance counts.
// Like the vendors' matrices it counts instances, not labels.
import type { Instance } from './types';
import { labelKey } from './coding';

export interface Matrix {
  rows: string[];
  cols: string[];
  cells: Record<string, Record<string, number[]>>; // row -> col -> instance ids
  rowTotals: Record<string, number[]>;
  colTotals: Record<string, number[]>;
  all: number[];
}

export interface MatrixOptions {
  half?: 'all' | '1' | '2';
  halfTime?: number; // seconds where the second half starts
  groupFilter?: string; // only show label columns of this group
}

export function buildMatrix(instances: Instance[], opts: MatrixOptions = {}): Matrix {
  const list = instances.filter((i) => {
    if (!opts.half || opts.half === 'all' || opts.halfTime == null) return true;
    return opts.half === '1' ? i.start < opts.halfTime : i.start >= opts.halfTime;
  });
  const rows = [...new Set(list.map((i) => i.code))].sort((a, b) => a.localeCompare(b));
  const colSet = new Set<string>();
  for (const i of list)
    for (const l of i.labels) if (!opts.groupFilter || l.group === opts.groupFilter) colSet.add(labelKey(l));
  const cols = [...colSet].sort((a, b) => a.localeCompare(b));
  const cells: Matrix['cells'] = {};
  const rowTotals: Matrix['rowTotals'] = {};
  const colTotals: Matrix['colTotals'] = {};
  for (const r of rows) {
    cells[r] = {};
    rowTotals[r] = [];
  }
  for (const c of cols) colTotals[c] = [];
  for (const i of list) {
    rowTotals[i.code].push(i.id);
    const keys = new Set(i.labels.map(labelKey));
    for (const k of keys) {
      if (!(k in colTotals)) continue;
      (cells[i.code][k] ??= []).push(i.id);
      colTotals[k].push(i.id);
    }
  }
  return { rows, cols, cells, rowTotals, colTotals, all: list.map((i) => i.id) };
}
