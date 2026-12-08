import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PITCH, apply, calibrate, distort, homography, imageToPitch, landmarks, pitchLines, pitchToImage, toPercent, undistort,
  type CalibrationPair,
} from '../src/core/pitch';

// A plausible wide camera on the halfway line: pitch corners land inside the picture (lens frame,
// half-diagonal = 1), far touchline narrower than the near one.
const CAM = homography(
  [{ x: 0, y: 0 }, { x: 105, y: 0 }, { x: 0, y: 68 }, { x: 105, y: 68 }],
  [{ x: -0.7, y: -0.35 }, { x: 0.7, y: -0.35 }, { x: -0.95, y: 0.6 }, { x: 0.95, y: 0.6 }],
)!;
const ASPECT = 16 / 9;

function shoot(id: string, k1 = 0): CalibrationPair {
  const m = landmarks(DEFAULT_PITCH).find((l) => l.id === id)!;
  const q = apply(CAM, m.x, m.y)!;
  return { landmark: id, image: distort(q.x, q.y, k1, ASPECT)! };
}

describe('homography', () => {
  it('recovers an exact mapping from 4 points', () => {
    const src = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    const H0 = [2, 0.3, 5, -0.2, 1.5, 3, 0.01, 0.02, 1];
    const dst = src.map((p) => apply(H0, p.x, p.y)!);
    const H = homography(src, dst)!;
    for (let i = 0; i < 9; i++) expect(H[i]).toBeCloseTo(H0[i], 6);
  });

  it('refuses fewer than 4 points', () => {
    expect(homography([{ x: 0, y: 0 }], [{ x: 0, y: 0 }])).toBeNull();
  });
});

describe('lens model', () => {
  it('distort inverts undistort', () => {
    const p = { x: 0.9, y: 0.15 };
    const u = undistort(p, -0.2, ASPECT);
    const back = distort(u.u, u.v, -0.2, ASPECT)!;
    expect(back.x).toBeCloseTo(p.x, 6);
    expect(back.y).toBeCloseTo(p.y, 6);
  });

  it('returns null beyond the reach of a barrel lens instead of folding back', () => {
    expect(distort(3, 0, -0.2, ASPECT)).toBeNull();
  });
});

describe('calibrate', () => {
  const ids = ['L-box-far-goal', 'L-box-near-goal', 'L-box-far', 'L-box-near', 'L-spot', 'half-far', 'centre', 'half-near'];

  it('needs 4 points', () => {
    const r = calibrate(ids.slice(0, 3).map((i) => shoot(i)), DEFAULT_PITCH, ASPECT, 0);
    expect(r.ok).toBe(false);
  });

  it('rejects points all on one line', () => {
    const r = calibrate(['half-far', 'circle-far', 'centre', 'half-near'].map((i) => shoot(i)), DEFAULT_PITCH, ASPECT, 0);
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.reason).toMatch(/one line/);
  });

  it('maps clicks back to the right place on the pitch', () => {
    const r = calibrate(ids.slice(0, 5).map((i) => shoot(i)), DEFAULT_PITCH, ASPECT, 12);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.calibration.rms).toBeLessThan(0.01);
    // An unclicked landmark lands within a few centimetres.
    const c = shoot('centre');
    const m = imageToPitch(r.calibration, c.image)!;
    expect(m.x).toBeCloseTo(52.5, 1);
    expect(m.y).toBeCloseTo(34, 1);
    // And pitch -> image round-trips.
    const back = pitchToImage(r.calibration, { x: 52.5, y: 34 })!;
    expect(back.x).toBeCloseTo(c.image.x, 4);
    expect(back.y).toBeCloseTo(c.image.y, 4);
  });

  it('fits wide-angle lens bend with 6+ points', () => {
    const k1 = -0.15;
    const r = calibrate(ids.map((i) => shoot(i, k1)), DEFAULT_PITCH, ASPECT, 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.calibration.k1).toBeCloseTo(k1, 2);
    expect(r.calibration.rms).toBeLessThan(0.05);
    // Without the lens term the same clicks fit worse.
    const flat = calibrate(ids.slice(0, 4).concat(['corner-fl']).map((i) => shoot(i, k1)), DEFAULT_PITCH, ASPECT, 0);
    if (flat.ok) expect(flat.calibration.k1).toBe(0);
  });

  it('respects a custom pitch size', () => {
    const size = { length: 100, width: 64 };
    expect(landmarks(size).find((l) => l.id === 'corner-nr')).toMatchObject({ x: 100, y: 64 });
    expect(landmarks(size).find((l) => l.id === 'R-spot')).toMatchObject({ x: 89, y: 32 });
  });
});

describe('pitch drawing helpers', () => {
  it('builds markings and converts to the 0-100 scale', () => {
    const lines = pitchLines(DEFAULT_PITCH);
    expect(lines.length).toBe(9);
    expect(toPercent({ x: 52.5, y: 17 }, DEFAULT_PITCH)).toEqual({ x: 50, y: 25 });
  });
});

describe('CSV export of locations', () => {
  it('adds 0-100 location columns when clips have locations', async () => {
    const { toCsv } = await import('../src/core/xml');
    const { newProject } = await import('../src/core/template');
    const p = { ...newProject(), instances: [
      { id: 1, code: 'Pass', start: 1, end: 2, labels: [], loc: { x: 52.5, y: 34, x2: 105, y2: 68 } },
      { id: 2, code: 'Shot', start: 3, end: 4, labels: [] },
    ] };
    const lines = toCsv(p).trim().split('\n');
    expect(lines[0]).toContain('X,Y,End X,End Y');
    expect(lines[1]).toContain(',50,50,100,100');
    expect(lines[2]).toContain(',,,,');
  });
});
