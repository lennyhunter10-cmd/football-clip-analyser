import { useRef } from 'react';
import { pitchLines, pitchSpots, type PitchPoint, type PitchSize } from '../core/pitch';

const M = 4; // margin around the pitch, metres

interface Props {
  size: PitchSize;
  className?: string;
  label: string;
  children?: React.ReactNode;
  /** Pointer events report pitch metres (clamped to the pitch). */
  onDown?: (p: PitchPoint, e: React.PointerEvent<SVGSVGElement>) => void;
  onMove?: (p: PitchPoint, e: React.PointerEvent<SVGSVGElement>) => void;
  onUp?: (p: PitchPoint, e: React.PointerEvent<SVGSVGElement>) => void;
}

/** A top-down pitch drawn in metres. Children draw in the same coordinate system. */
export function PitchSvg({ size, className, label, children, onDown, onMove, onUp }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const toPitch = (e: React.PointerEvent<SVGSVGElement>): PitchPoint => {
    const svg = ref.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: Math.min(size.length, Math.max(0, m.x)), y: Math.min(size.width, Math.max(0, m.y)) };
  };
  const lines = pitchLines(size, 2);
  return (
    <svg
      ref={ref}
      className={`pitch-svg ${className ?? ''}`}
      viewBox={`${-M} ${-M} ${size.length + 2 * M} ${size.width + 2 * M}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={label}
      onPointerDown={onDown && ((e) => onDown(toPitch(e), e))}
      onPointerMove={onMove && ((e) => onMove(toPitch(e), e))}
      onPointerUp={onUp && ((e) => onUp(toPitch(e), e))}
    >
      <rect className="pitch-grass" x={-M} y={-M} width={size.length + 2 * M} height={size.width + 2 * M} rx={2} />
      {Array.from({ length: 10 }, (_, i) => (
        <rect key={i} className="pitch-stripe" x={(size.length / 10) * i} y={0} width={size.length / 10} height={size.width} opacity={i % 2 ? 0 : 1} />
      ))}
      <g className="pitch-lines">
        {lines.map((l, i) => <polyline key={i} points={l.map((p) => `${p.x},${p.y}`).join(' ')} />)}
        {pitchSpots(size).map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={0.5} />)}
        <rect x={-2} y={size.width / 2 - 3.66} width={2} height={7.32} />
        <rect x={size.length} y={size.width / 2 - 3.66} width={2} height={7.32} />
      </g>
      {children}
    </svg>
  );
}
