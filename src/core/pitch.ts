// Pitch geometry and camera calibration: image points <-> pitch metres.
//
// Written from textbook maths (Hartley & Zisserman, "Multiple View Geometry", DLT with
// normalisation; a one-parameter radial lens model). No third-party code.
//
// Coordinate systems
// - Image: the app's normalised video coordinates, x and y in 0..1 of the picture.
// - Pitch: metres. x runs 0..length along the touchline from the left goal line (as seen on camera),
//   y runs 0..width from the far touchline to the near touchline. Origin = far-left corner.

import type { Point } from './types';

export interface PitchSize {
  length: number; // metres, goal line to goal line
  width: number; // metres, touchline to touchline
}

export interface PitchPoint {
  x: number;
  y: number;
}

export interface CalibrationPair {
  landmark: string; // id from landmarks()
  image: Point; // where the user clicked, normalised 0..1, as seen (distorted)
}

export interface Calibration {
  pairs: CalibrationPair[];
  aspect: number; // video width / height when calibrated
  time: number; // video time of the frame used
  k1: number; // radial lens coefficient (0 = no bend)
  H: number[]; // 3x3 row-major homography: undistorted image -> pitch metres
  rms: number; // reprojection error in metres over the pairs
}

export const DEFAULT_PITCH: PitchSize = { length: 105, width: 68 };

// Fixed by the Laws of the Game (metres).
const BOX_DEPTH = 16.5;
const BOX_HALF = 20.16;
const SIX_DEPTH = 5.5;
const SIX_HALF = 9.16;
const SPOT = 11;
const CIRCLE_R = 9.15;

export interface Landmark {
  id: string;
  name: string;
  x: number;
  y: number;
}

/** Points a user can recognise on the video and click. */
export function landmarks(p: PitchSize): Landmark[] {
  const L = p.length;
  const W = p.width;
  const cy = W / 2;
  const arc = Math.sqrt(CIRCLE_R ** 2 - (BOX_DEPTH - SPOT) ** 2); // where the D meets the box edge
  const side = (s: 'L' | 'R', label: string) => {
    const gx = s === 'L' ? 0 : L;
    const dir = s === 'L' ? 1 : -1;
    const at = (d: number) => gx + dir * d;
    return [
      { id: `${s}-box-far-goal`, name: `${label} box, far corner on goal line`, x: gx, y: cy - BOX_HALF },
      { id: `${s}-box-near-goal`, name: `${label} box, near corner on goal line`, x: gx, y: cy + BOX_HALF },
      { id: `${s}-box-far`, name: `${label} box, far front corner`, x: at(BOX_DEPTH), y: cy - BOX_HALF },
      { id: `${s}-box-near`, name: `${label} box, near front corner`, x: at(BOX_DEPTH), y: cy + BOX_HALF },
      { id: `${s}-six-far-goal`, name: `${label} six-yard box, far corner on goal line`, x: gx, y: cy - SIX_HALF },
      { id: `${s}-six-near-goal`, name: `${label} six-yard box, near corner on goal line`, x: gx, y: cy + SIX_HALF },
      { id: `${s}-six-far`, name: `${label} six-yard box, far front corner`, x: at(SIX_DEPTH), y: cy - SIX_HALF },
      { id: `${s}-six-near`, name: `${label} six-yard box, near front corner`, x: at(SIX_DEPTH), y: cy + SIX_HALF },
      { id: `${s}-spot`, name: `${label} penalty spot`, x: at(SPOT), y: cy },
      { id: `${s}-arc-far`, name: `${label} D meets box (far side)`, x: at(BOX_DEPTH), y: cy - arc },
      { id: `${s}-arc-near`, name: `${label} D meets box (near side)`, x: at(BOX_DEPTH), y: cy + arc },
    ];
  };
  return [
    { id: 'corner-fl', name: 'Far-left corner', x: 0, y: 0 },
    { id: 'corner-fr', name: 'Far-right corner', x: L, y: 0 },
    { id: 'corner-nl', name: 'Near-left corner', x: 0, y: W },
    { id: 'corner-nr', name: 'Near-right corner', x: L, y: W },
    { id: 'half-far', name: 'Halfway line meets far touchline', x: L / 2, y: 0 },
    { id: 'half-near', name: 'Halfway line meets near touchline', x: L / 2, y: W },
    { id: 'centre', name: 'Centre spot', x: L / 2, y: cy },
    { id: 'circle-far', name: 'Centre circle, far edge on halfway line', x: L / 2, y: cy - CIRCLE_R },
    { id: 'circle-near', name: 'Centre circle, near edge on halfway line', x: L / 2, y: cy + CIRCLE_R },
    ...side('L', 'Left'),
    ...side('R', 'Right'),
  ];
}

/** Pitch markings as polylines in metres, densified so lens bend shows when projected. */
export function pitchLines(p: PitchSize, step = 1): PitchPoint[][] {
  const L = p.length;
  const W = p.width;
  const cy = W / 2;
  const seg = (a: PitchPoint, b: PitchPoint): PitchPoint[] => {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
    return Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }));
  };
  const poly = (pts: PitchPoint[]) => pts.slice(1).flatMap((b, i) => seg(pts[i], b).slice(i ? 1 : 0));
  const arc = (cx: number, cyy: number, r: number, a0: number, a1: number) => {
    const n = Math.max(8, Math.ceil((Math.abs(a1 - a0) * r) / step));
    return Array.from({ length: n + 1 }, (_, i) => {
      const a = a0 + ((a1 - a0) * i) / n;
      return { x: cx + r * Math.cos(a), y: cyy + r * Math.sin(a) };
    });
  };
  const lines: PitchPoint[][] = [
    poly([{ x: 0, y: 0 }, { x: L, y: 0 }, { x: L, y: W }, { x: 0, y: W }, { x: 0, y: 0 }]),
    seg({ x: L / 2, y: 0 }, { x: L / 2, y: W }),
    arc(L / 2, cy, CIRCLE_R, 0, Math.PI * 2),
  ];
  const dAngle = Math.acos((BOX_DEPTH - SPOT) / CIRCLE_R);
  for (const [gx, dir] of [[0, 1], [L, -1]] as const) {
    const at = (d: number) => gx + dir * d;
    lines.push(poly([{ x: gx, y: cy - BOX_HALF }, { x: at(BOX_DEPTH), y: cy - BOX_HALF }, { x: at(BOX_DEPTH), y: cy + BOX_HALF }, { x: gx, y: cy + BOX_HALF }]));
    lines.push(poly([{ x: gx, y: cy - SIX_HALF }, { x: at(SIX_DEPTH), y: cy - SIX_HALF }, { x: at(SIX_DEPTH), y: cy + SIX_HALF }, { x: gx, y: cy + SIX_HALF }]));
    lines.push(dir === 1 ? arc(at(SPOT), cy, CIRCLE_R, -dAngle, dAngle) : arc(at(SPOT), cy, CIRCLE_R, Math.PI - dAngle, Math.PI + dAngle));
  }
  return lines;
}

/** Spots drawn as dots: centre spot and both penalty spots. */
export function pitchSpots(p: PitchSize): PitchPoint[] {
  return [{ x: p.length / 2, y: p.width / 2 }, { x: SPOT, y: p.width / 2 }, { x: p.length - SPOT, y: p.width / 2 }];
}

// ---------- Lens model -------------------------------------------------------------------------
// Work in an isotropic frame centred on the picture, scaled so the half-diagonal is 1.
// Undistort: p_u = p_d * (1 + k1 * r_d^2). Negative k1 corrects barrel (wide-angle) bend.

const toLens = (pt: Point, aspect: number) => {
  const s = Math.hypot(aspect, 1) / 2;
  return { u: ((pt.x - 0.5) * aspect) / s, v: (pt.y - 0.5) / s };
};
const fromLens = (u: number, v: number, aspect: number): Point => {
  const s = Math.hypot(aspect, 1) / 2;
  return { x: (u * s) / aspect + 0.5, y: v * s + 0.5 };
};

export function undistort(pt: Point, k1: number, aspect: number): { u: number; v: number } {
  const { u, v } = toLens(pt, aspect);
  const f = 1 + k1 * (u * u + v * v);
  return { u: u * f, v: v * f };
}

export function distort(u: number, v: number, k1: number, aspect: number): Point | null {
  // Invert p_u = p_d (1 + k1 r_d^2) by fixed-point iteration. With barrel bend (k1 < 0) the model
  // only covers radii up to its turning point; anything further out cannot be on screen.
  const ru = Math.hypot(u, v);
  if (k1 < 0) {
    const dMax = 1 / Math.sqrt(-3 * k1);
    if (ru > (2 / 3) * dMax * 0.98) return null;
  }
  let du = u;
  let dv = v;
  for (let i = 0; i < 30; i++) {
    const f = 1 + k1 * (du * du + dv * dv);
    du = u / f;
    dv = v / f;
  }
  const f = 1 + k1 * (du * du + dv * dv);
  if (Math.hypot(du * f - u, dv * f - v) > 1e-6) return null;
  return fromLens(du, dv, aspect);
}

// ---------- Homography -------------------------------------------------------------------------

type Vec2 = { x: number; y: number };

function solve(A: number[][], b: number[]): number[] | null {
  // Gaussian elimination with partial pivoting.
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

function normaliser(pts: Vec2[]): number[] {
  const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const d = pts.reduce((s, p) => s + Math.hypot(p.x - mx, p.y - my), 0) / pts.length || 1;
  const s = Math.SQRT2 / d;
  return [s, 0, -s * mx, 0, s, -s * my, 0, 0, 1];
}

const mul = (A: number[], B: number[]) => {
  const C = new Array(9).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) C[r * 3 + c] += A[r * 3 + k] * B[k * 3 + c];
  return C;
};

export function invert3(m: number[]): number[] | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-15) return null;
  return [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
}

export function apply(H: number[], x: number, y: number): Vec2 | null {
  const w = H[6] * x + H[7] * y + H[8];
  if (Math.abs(w) < 1e-12) return null;
  return { x: (H[0] * x + H[1] * y + H[2]) / w, y: (H[3] * x + H[4] * y + H[5]) / w };
}

/** Least-squares homography mapping src[i] -> dst[i] (4+ points), with Hartley normalisation. */
export function homography(src: Vec2[], dst: Vec2[]): number[] | null {
  if (src.length < 4 || src.length !== dst.length) return null;
  const Ts = normaliser(src);
  const Td = normaliser(dst);
  const s = src.map((p) => apply(Ts, p.x, p.y)!);
  const d = dst.map((p) => apply(Td, p.x, p.y)!);
  // Unknowns h0..h7 with h8 = 1. Normal equations of the 2n x 8 system.
  const AtA = Array.from({ length: 8 }, () => new Array(8).fill(0));
  const Atb = new Array(8).fill(0);
  for (let i = 0; i < s.length; i++) {
    const { x, y } = s[i];
    const { x: X, y: Y } = d[i];
    const rows: [number[], number][] = [
      [[x, y, 1, 0, 0, 0, -X * x, -X * y], X],
      [[0, 0, 0, x, y, 1, -Y * x, -Y * y], Y],
    ];
    for (const [r, b] of rows) for (let j = 0; j < 8; j++) {
      Atb[j] += r[j] * b;
      for (let k = 0; k < 8; k++) AtA[j][k] += r[j] * r[k];
    }
  }
  const h = solve(AtA, Atb);
  if (!h || h.some((v) => !Number.isFinite(v))) return null;
  const Hn = [...h, 1];
  const TdInv = invert3(Td);
  if (!TdInv) return null;
  const H = mul(TdInv, mul(Hn, Ts));
  return H.map((v) => v / H[8]);
}

/** True if no three of the points are (nearly) on one line: needed for a stable fit. */
export function wellSpread(pts: Vec2[]): boolean {
  if (pts.length < 4) return false;
  const area = (a: Vec2, b: Vec2, c: Vec2) => Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2;
  const scale = Math.max(...pts.map((p) => Math.hypot(p.x, p.y)), 1) ** 2;
  // Look for any 4 points with no three collinear.
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++)
      for (let k = j + 1; k < pts.length; k++)
        for (let l = k + 1; l < pts.length; l++) {
          const q = [pts[i], pts[j], pts[k], pts[l]];
          const tris = [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]].map(([a, b, c]) => area(q[a], q[b], q[c]));
          if (Math.min(...tris) > 1e-3 * scale) return true;
        }
  return false;
}

// ---------- Calibration ------------------------------------------------------------------------

export type CalibrateResult = { ok: true; calibration: Calibration } | { ok: false; reason: string };

function fitWith(k1: number, pairs: CalibrationPair[], pitch: Vec2[], aspect: number) {
  const src = pairs.map((p) => {
    const q = undistort(p.image, k1, aspect);
    return { x: q.u, y: q.v };
  });
  const H = homography(src, pitch);
  if (!H) return null;
  let sq = 0;
  for (let i = 0; i < src.length; i++) {
    const m = apply(H, src[i].x, src[i].y);
    if (!m) return null;
    sq += (m.x - pitch[i].x) ** 2 + (m.y - pitch[i].y) ** 2;
  }
  return { H, rms: Math.sqrt(sq / src.length) };
}

/**
 * Solve the camera from clicked landmarks. With 6+ points it also fits lens bend, keeping it only
 * when it clearly lowers the error.
 */
export function calibrate(pairs: CalibrationPair[], size: PitchSize, aspect: number, time: number): CalibrateResult {
  const marks = new Map(landmarks(size).map((l) => [l.id, l]));
  const used = pairs.filter((p) => marks.has(p.landmark));
  if (used.length < 4) return { ok: false, reason: `Place ${4 - used.length} more point${used.length === 3 ? '' : 's'} (4 needed).` };
  const pitch = used.map((p) => marks.get(p.landmark)!);
  if (!wellSpread(pitch)) return { ok: false, reason: 'Pick points that are not all on one line, e.g. both corners of a box and the penalty spot.' };
  let best = fitWith(0, used, pitch, aspect);
  if (!best) return { ok: false, reason: 'Those points do not fit a flat pitch. Check each point is on the right landmark.' };
  let k1 = 0;
  if (used.length >= 6) {
    // Golden-section search for the lens coefficient.
    let a = -0.35;
    let b = 0.2;
    const g = (Math.sqrt(5) - 1) / 2;
    const f = (k: number) => fitWith(k, used, pitch, aspect)?.rms ?? Infinity;
    let c = b - g * (b - a);
    let d = a + g * (b - a);
    let fc = f(c);
    let fd = f(d);
    for (let i = 0; i < 40; i++) {
      if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); }
      else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); }
    }
    const kk = (a + b) / 2;
    const bent = fitWith(kk, used, pitch, aspect);
    if (bent && bent.rms < best.rms * 0.9) {
      best = bent;
      k1 = kk;
    }
  }
  return { ok: true, calibration: { pairs, aspect, time, k1: +k1.toFixed(5), H: best.H, rms: +best.rms.toFixed(3) } };
}

/** Video point (normalised) -> pitch metres, or null if it lands off a sensible pitch area. */
export function imageToPitch(c: Calibration, pt: Point): PitchPoint | null {
  const q = undistort(pt, c.k1, c.aspect);
  const r = apply(c.H, q.u, q.v);
  return r && Number.isFinite(r.x) && Number.isFinite(r.y) ? r : null;
}

/** Pitch metres -> video point (normalised), or null if behind the camera. */
export function pitchToImage(c: Calibration, p: PitchPoint, inv = invert3(c.H)): Point | null {
  if (!inv) return null;
  const w = inv[6] * p.x + inv[7] * p.y + inv[8];
  // Points beyond the horizon flip the sign of w compared with the ground seen at the picture centre.
  const mid = apply(c.H, 0, 0);
  const w0 = mid ? inv[6] * mid.x + inv[7] * mid.y + inv[8] : 1;
  if (w * Math.sign(w0) <= 1e-9) return null;
  const u = (inv[0] * p.x + inv[1] * p.y + inv[2]) / w;
  const v = (inv[3] * p.x + inv[4] * p.y + inv[5]) / w;
  return distort(u, v, c.k1, c.aspect);
}

/** Pitch metres -> the Wyscout-style 0..100 scale used for P1.1 location tags. */
export function toPercent(p: PitchPoint, size: PitchSize): PitchPoint {
  return { x: +((p.x / size.length) * 100).toFixed(1), y: +((p.y / size.width) * 100).toFixed(1) };
}

export function clampToPitch(p: PitchPoint, size: PitchSize, margin = 5): PitchPoint | null {
  if (p.x < -margin || p.y < -margin || p.x > size.length + margin || p.y > size.width + margin) return null;
  return { x: Math.min(size.length, Math.max(0, p.x)), y: Math.min(size.width, Math.max(0, p.y)) };
}
