export function fmt(t: number, frac = true): string {
  if (!Number.isFinite(t)) t = 0;
  const neg = t < 0;
  t = Math.abs(t);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  const ds = Math.floor((t * 10) % 10);
  const mm = h ? String(m).padStart(2, '0') : String(m);
  const base = `${h ? h + ':' : ''}${mm}:${String(s).padStart(2, '0')}`;
  return (neg ? '-' : '') + base + (frac ? `.${ds}` : '');
}

export function download(name: string, text: string, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function parseTime(s: string): number | null {
  const parts = s.trim().split(':').map(Number);
  if (!parts.length || parts.some((n) => Number.isNaN(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}
