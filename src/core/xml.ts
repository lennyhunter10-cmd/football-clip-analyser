// Sportscode-style XML edit list, following the element layout in Hudl's public import page:
// <file><ALL_INSTANCES><instance><ID/><start/><end/><code/><label><group/><text/></label><free_text/></instance>...
// <ROWS><row><sort_order/><code/><R/><G/><B/></row></ROWS></file>. Times in seconds, colours 16-bit (0-65535).
import type { Instance, Project } from './types';
import { DEFAULT_PITCH, toPercent } from './pitch';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function hexTo16(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex) ?? ['', '80', '80', '80'];
  return [1, 2, 3].map((k) => parseInt(m[k], 16) * 257) as [number, number, number];
}

function from16(r: number, g: number, b: number): string {
  const h = (v: number) =>
    Math.round(Math.min(65535, Math.max(0, v)) / 257)
      .toString(16)
      .padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function toXml(project: Project): string {
  const out: string[] = ['<?xml version="1.0" encoding="UTF-8"?>', '<file>', '  <ALL_INSTANCES>'];
  const sorted = [...project.instances].sort((a, b) => a.start - b.start);
  for (const i of sorted) {
    out.push('    <instance>');
    out.push(`      <ID>${i.id}</ID>`);
    out.push(`      <start>${i.start}</start>`);
    out.push(`      <end>${i.end}</end>`);
    out.push(`      <code>${esc(i.code)}</code>`);
    for (const l of i.labels) {
      out.push('      <label>');
      if (l.group) out.push(`        <group>${esc(l.group)}</group>`);
      out.push(`        <text>${esc(l.text)}</text>`);
      out.push('      </label>');
    }
    if (i.notes) out.push(`      <free_text>${esc(i.notes)}</free_text>`);
    out.push('    </instance>');
  }
  out.push('  </ALL_INSTANCES>', '  <ROWS>');
  const codes = [...new Set([...project.buttons.map((b) => b.name), ...sorted.map((i) => i.code)])].filter((c) =>
    sorted.some((i) => i.code === c),
  );
  codes.forEach((code, idx) => {
    const color = project.buttons.find((b) => b.name === code)?.color ?? project.rowColors[code] ?? '#808080';
    const [r, g, b] = hexTo16(color);
    out.push(
      '    <row>',
      `      <sort_order>${idx + 1}</sort_order>`,
      `      <code>${esc(code)}</code>`,
      `      <R>${r}</R>`,
      `      <G>${g}</G>`,
      `      <B>${b}</B>`,
      '    </row>',
    );
  });
  out.push('  </ROWS>', '</file>', '');
  return out.join('\n');
}

export interface XmlImport {
  instances: Omit<Instance, 'id'>[];
  rowColors: Record<string, string>;
}

/** Parse a Sportscode-style XML file. Tolerates unescaped ampersands, which some exporters emit. */
export function parseXml(text: string): XmlImport {
  const cleaned = text.replace(/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/gi, '&amp;');
  const doc = new DOMParser().parseFromString(cleaned, 'application/xml');
  const err = doc.getElementsByTagName('parsererror')[0];
  if (err) throw new Error('Not a valid XML file: ' + (err.textContent ?? '').slice(0, 200));
  const child = (el: Element, name: string) => {
    for (const c of Array.from(el.children)) if (c.tagName === name) return c;
    return undefined;
  };
  const txt = (el: Element | undefined) => (el?.textContent ?? '').trim();
  const instances: XmlImport['instances'] = [];
  for (const el of Array.from(doc.getElementsByTagName('instance'))) {
    const start = parseFloat(txt(child(el, 'start')));
    const end = parseFloat(txt(child(el, 'end')));
    const code = txt(child(el, 'code'));
    if (!code || Number.isNaN(start) || Number.isNaN(end)) continue;
    const labels = Array.from(el.children)
      .filter((c) => c.tagName === 'label')
      .map((l) => {
        const group = txt(child(l, 'group'));
        return { ...(group ? { group } : {}), text: txt(child(l, 'text')) };
      })
      .filter((l) => l.text);
    const notes = txt(child(el, 'free_text'));
    instances.push({ code, start, end: Math.max(start, end), labels, ...(notes ? { notes } : {}) });
  }
  const rowColors: Record<string, string> = {};
  for (const row of Array.from(doc.getElementsByTagName('row'))) {
    const code = txt(child(row, 'code'));
    const r = parseInt(txt(child(row, 'R')), 10);
    const g = parseInt(txt(child(row, 'G')), 10);
    const b = parseInt(txt(child(row, 'B')), 10);
    if (code && [r, g, b].every((v) => !Number.isNaN(v))) rowColors[code] = from16(r, g, b);
  }
  return { instances, rowColors };
}

export function toCsv(project: Project): string {
  const q = (s: string | number) => {
    let v = String(s);
    // Stop spreadsheet apps treating free text as a formula (CSV injection).
    if (typeof s === 'string' && /^[=+\-@\t\r]/.test(v)) v = `'${v}`;
    return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const groups = [...new Set(project.instances.flatMap((i) => i.labels.map((l) => l.group ?? '')))].sort();
  const hasLoc = project.instances.some((i) => i.loc);
  const size = project.pitch ?? DEFAULT_PITCH;
  // Locations on a 0-100 scale along (X) and across (Y) the pitch, like the Wyscout public data.
  const locCols = (i: Instance): (string | number)[] => {
    if (!hasLoc) return [];
    if (!i.loc) return ['', '', '', ''];
    const a = toPercent(i.loc, size);
    const b = i.loc.x2 != null && i.loc.y2 != null ? toPercent({ x: i.loc.x2, y: i.loc.y2 }, size) : null;
    return [a.x, a.y, b?.x ?? '', b?.y ?? ''];
  };
  const header = ['ID', 'Code', 'Start', 'End', 'Duration', 'Flag', 'Notes', ...(hasLoc ? ['X', 'Y', 'End X', 'End Y'] : []), ...groups.map((g) => g || 'Label')];
  const rows = [...project.instances]
    .sort((a, b) => a.start - b.start)
    .map((i) => [
      i.id,
      i.code,
      i.start.toFixed(2),
      i.end.toFixed(2),
      (i.end - i.start).toFixed(2),
      i.flag ?? '',
      i.notes ?? '',
      ...locCols(i),
      ...groups.map((g) =>
        i.labels
          .filter((l) => (l.group ?? '') === g)
          .map((l) => l.text)
          .join('; '),
      ),
    ]);
  return [header, ...rows].map((r) => r.map(q).join(',')).join('\n') + '\n';
}
