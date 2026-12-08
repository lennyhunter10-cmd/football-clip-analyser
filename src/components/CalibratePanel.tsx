import { landmarks, type CalibrateResult, type CalibrationPair, type PitchSize } from '../core/pitch';
import { PitchSvg } from './PitchSvg';
import { ArrowCounterClockwise, Check, X } from '@phosphor-icons/react';

interface Props {
  size: PitchSize;
  pairs: CalibrationPair[];
  active: string | null;
  result: CalibrateResult | null;
  onPick: (id: string) => void;
  onSize: (s: PitchSize) => void;
  onUndo: () => void;
  onClear: () => void;
  onCancel: () => void;
  onSave: () => void;
}

/** Side panel for calibration: pick a landmark on the diagram, then click it on the video. */
export function CalibratePanel({ size, pairs, active, result, onPick, onSize, onUndo, onClear, onCancel, onSave }: Props) {
  const marks = landmarks(size);
  const placed = new Set(pairs.map((p) => p.landmark));
  const activeMark = marks.find((m) => m.id === active);
  const num = (v: string, lo: number, hi: number, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= lo && n <= hi ? n : fallback;
  };
  let status: React.ReactNode;
  if (!result || !result.ok) status = <span className="muted">{result && !result.ok ? result.reason : 'Place 4 points to start.'}</span>;
  else {
    const c = result.calibration;
    const quality = c.rms < 0.5 ? 'Good fit' : c.rms < 1.5 ? 'Fair fit' : 'Poor fit, check the points';
    status = (
      <span className={c.rms < 1.5 ? 'calib-ok' : 'calib-warn'}>
        {quality}: points are off by {c.rms.toFixed(2)} m on average{c.k1 ? ', lens bend corrected' : ''}.
      </span>
    );
  }
  return (
    <div className="clip-panel calib-panel">
      <div className="panel-head">
        <h2>Calibrate pitch</h2>
        <div className="row-gap">
          <button className="small" onClick={onUndo} disabled={!pairs.length}><ArrowCounterClockwise size={14} />Undo point</button>
          <button className="small" onClick={onClear} disabled={!pairs.length}>Clear</button>
          <button className="small" onClick={onCancel}><X size={14} />Cancel</button>
          <button className="small primary" onClick={onSave} disabled={!result?.ok}><Check size={14} weight="bold" />Save calibration</button>
        </div>
      </div>
      <div className="calib-body">
        <PitchSvg size={size} className="calib-diagram" label="Pitch landmarks: pick one, then click it on the video">
          {marks.map((m) => (
            <circle
              key={m.id}
              className={`landmark ${placed.has(m.id) ? 'placed' : ''} ${active === m.id ? 'active' : ''}`}
              cx={m.x}
              cy={m.y}
              r={active === m.id ? 2.4 : 1.7}
              onPointerDown={(e) => { e.stopPropagation(); onPick(m.id); }}
            >
              <title>{m.name}</title>
            </circle>
          ))}
        </PitchSvg>
        <div className="calib-side">
          <p className="calib-step">
            {activeMark
              ? <>Now click the <b>{activeMark.name.toLowerCase()}</b> on the video.{placed.has(activeMark.id) ? ' This moves the point you placed before.' : ''}</>
              : <>Pick a point on the diagram that you can see clearly in the video.</>}
          </p>
          <p className="muted">
            {pairs.length} point{pairs.length === 1 ? '' : 's'} placed. Use 4 or more spread across the picture, not all on one line. With 6 or more, wide-angle lens bend is corrected too. Drag a point on the video to fine-tune it.
          </p>
          <p>{status}</p>
          <div className="row-gap pitch-size">
            <label>Pitch length <input className="small" type="number" min={80} max={125} step={0.5} value={size.length} onChange={(e) => onSize({ ...size, length: num(e.target.value, 80, 125, size.length) })} /> m</label>
            <label>Width <input className="small" type="number" min={40} max={95} step={0.5} value={size.width} onChange={(e) => onSize({ ...size, width: num(e.target.value, 40, 95, size.width) })} /> m</label>
          </div>
          <p className="muted">Grassroots pitches vary in size. Box sizes are fixed by the Laws of the Game, so points on the boxes give the most accurate result.</p>
        </div>
      </div>
    </div>
  );
}
