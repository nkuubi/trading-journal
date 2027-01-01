import { useMemo, useState } from 'react';
import { TradeRecord } from '../types';
import { formatSignedR } from '../utils/analytics';

interface MaeMfeScatterCardProps {
  trades: TradeRecord[];
  onOpenTrade: (tradeId: string) => void;
}

type ScatterMode = 'mfe' | 'mae';

const W = 640;
const H = 260;
const PAD_L = 48;
const PAD_R = 20;
const PAD_T = 18;
const PAD_B = 34;

export function MaeMfeScatterCard({ trades, onOpenTrade }: MaeMfeScatterCardProps) {
  const [mode, setMode] = useState<ScatterMode>('mfe');
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const points = useMemo(() => {
    return trades.filter(
      (t) =>
        t.status === 'CLOSED' &&
        Number.isFinite(t.rMultiple) &&
        (mode === 'mfe'
          ? typeof t.mfeR === 'number' && Number.isFinite(t.mfeR)
          : typeof t.maeR === 'number' && Number.isFinite(t.maeR))
    );
  }, [trades, mode]);

  const geom = useMemo(() => {
    if (points.length === 0) return null;
    const xs = points.map((t) =>
      mode === 'mfe' ? Math.max(0, t.mfeR!) : Math.abs(t.maeR!)
    );
    const ys = points.map((t) => t.rMultiple);

    const maxX = Math.max(2, Math.ceil(Math.max(...xs, 0.5) * 2) / 2);
    const minY = Math.min(-1, Math.floor(Math.min(...ys, 0) * 2) / 2);
    const maxY = Math.max(2, Math.ceil(Math.max(...ys, 0.5) * 2) / 2);

    const plotW = W - PAD_L - PAD_R;
    const plotH = H - PAD_T - PAD_B;
    const sx = (v: number) => PAD_L + (v / maxX) * plotW;
    const sy = (v: number) => PAD_T + plotH - ((v - minY) / (maxY - minY || 1)) * plotH;

    const xTicks = [0, maxX * 0.25, maxX * 0.5, maxX * 0.75, maxX].map((v) => ({
      v: Number(v.toFixed(1)),
      x: sx(v),
    }));
    const yTicks = [minY, 0, maxY * 0.5, maxY]
      .filter((v, i, arr) => arr.indexOf(v) === i)
      .sort((a, b) => a - b)
      .map((v) => ({
        v: Number(v.toFixed(1)),
        y: sy(v),
      }));

    const mapped = points.map((t) => {
      const xv = mode === 'mfe' ? Math.max(0, t.mfeR!) : Math.abs(t.maeR!);
      const yv = t.rMultiple;
      return {
        trade: t,
        xv,
        yv,
        cx: sx(xv),
        cy: sy(yv),
      };
    });

    // Diagonal y = x guide for MFE mode (100% capture line)
    const diagMax = Math.min(maxX, maxY);
    const diag =
      mode === 'mfe' && diagMax > 0
        ? { x1: sx(0), y1: sy(0), x2: sx(diagMax), y2: sy(diagMax) }
        : null;

    // Average summary
    const avgCapture =
      mode === 'mfe'
        ? (() => {
            const winners = points.filter((t) => t.rMultiple > 0 && (t.mfeR ?? 0) > 0);
            if (winners.length === 0) return null;
            return (
              winners.reduce(
                (s, t) => s + Math.min(100, (t.rMultiple / t.mfeR!) * 100),
                0
              ) / winners.length
            );
          })()
        : null;

    const avgHeat =
      mode === 'mae'
        ? points.reduce((s, t) => s + Math.abs(t.maeR ?? 0), 0) / points.length
        : null;

    return { mapped, xTicks, yTicks, zeroY: sy(0), diag, avgCapture, avgHeat };
  }, [points, mode]);

  const hovered = geom?.mapped.find((p) => p.trade.id === hoveredId) ?? null;

  return (
    <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
      <header className="flex flex-wrap items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-title text-title-lg text-light-on-surface">
            Exit Efficiency &amp; Heat Map (MAE / MFE)
          </h2>
          <p className="font-body text-xs text-light-on-surface-variant">
            {mode === 'mfe'
              ? 'Peak favorable move vs. realized R. Points close to the dashed line captured nearly all available run.'
              : 'Maximum adverse heat taken vs. realized R. Spot trades where stops sat too tight or bounced deep.'}
          </p>
        </div>

        <div className="flex items-center gap-1 bg-light-surface-container-low p-1 border border-light-outline-variant rounded-sm">
          <button
            type="button"
            onClick={() => {
              setMode('mfe');
              setHoveredId(null);
            }}
            className={`px-2.5 py-1 rounded-sm font-label text-label-sm uppercase transition-colors ${
              mode === 'mfe'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            MFE Capture
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('mae');
              setHoveredId(null);
            }}
            className={`px-2.5 py-1 rounded-sm font-label text-label-sm uppercase transition-colors ${
              mode === 'mae'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            MAE Heat
          </button>
        </div>
      </header>

      {!geom ? (
        <div className="py-10 text-center flex flex-col items-center gap-1 bg-light-surface-container-low border border-dashed border-light-outline-variant rounded-sm">
          <span className="font-label text-label-lg text-light-on-surface">
            No {mode.toUpperCase()} measurements logged yet
          </span>
          <span className="font-body text-xs text-light-on-surface-variant max-w-md">
            Add optional {mode === 'mfe' ? 'MFE (max favorable R)' : 'MAE (max adverse R)'} in the
            Setup Checklist or Trade Log edit drawer to populate this chart.
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-gutter-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-light-on-surface-variant tabular-nums">
            <span>
              {points.length} trades with {mode.toUpperCase()} recorded
              {geom.avgCapture !== null ? ` · Avg winner capture ${geom.avgCapture.toFixed(0)}%` : ''}
              {geom.avgHeat !== null ? ` · Avg max heat -${geom.avgHeat.toFixed(2)}R` : ''}
            </span>
            {hovered ? (
              <span className="text-light-on-surface">
                {hovered.trade.id} {hovered.trade.instrument} ·{' '}
                {mode === 'mfe'
                  ? `MFE +${hovered.xv.toFixed(2)}R`
                  : `MAE -${hovered.xv.toFixed(2)}R`}{' '}
                → {formatSignedR(hovered.yv, 2)} (click to open)
              </span>
            ) : (
              <span>Hover a dot to inspect · click to open trade</span>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-auto min-w-[460px] select-none"
              role="img"
              aria-label={`Scatter plot of ${mode.toUpperCase()} versus realized R multiple`}
            >
              {/* Horizontal grid lines */}
              {geom.yTicks.map((t) => (
                <g key={`y-${t.v}`}>
                  <line
                    x1={PAD_L}
                    x2={W - PAD_R}
                    y1={t.y}
                    y2={t.y}
                    stroke={t.v === 0 ? '#003740' : '#D5DFE2'}
                    strokeOpacity={t.v === 0 ? 0.35 : 0.7}
                    strokeWidth={t.v === 0 ? 1.2 : 1}
                    strokeDasharray={t.v === 0 ? undefined : '2 3'}
                  />
                  <text
                    x={PAD_L - 8}
                    y={t.y + 4}
                    textAnchor="end"
                    fontSize="10"
                    fontFamily="Source Code Pro, monospace"
                    fill="#5C6B70"
                  >
                    {t.v > 0 ? `+${t.v}R` : `${t.v}R`}
                  </text>
                </g>
              ))}

              {/* X ticks */}
              {geom.xTicks.map((t) => (
                <g key={`x-${t.v}`}>
                  <line
                    x1={t.x}
                    x2={t.x}
                    y1={H - PAD_B}
                    y2={H - PAD_B + 4}
                    stroke="#A6B4B8"
                  />
                  <text
                    x={t.x}
                    y={H - PAD_B + 16}
                    textAnchor="middle"
                    fontSize="10"
                    fontFamily="Source Code Pro, monospace"
                    fill="#5C6B70"
                  >
                    {mode === 'mfe' ? `+${t.v}R` : `-${t.v}R`}
                  </text>
                </g>
              ))}

              {/* Axis label */}
              <text
                x={PAD_L + (W - PAD_L - PAD_R) / 2}
                y={H - 4}
                textAnchor="middle"
                fontSize="10"
                fontFamily="Commissioner, sans-serif"
                fill="#5C6B70"
              >
                {mode === 'mfe' ? 'Maximum Favorable Excursion (MFE)' : 'Maximum Adverse Excursion (MAE heat)'}
              </text>

              {/* Diagonal 100% capture guide */}
              {geom.diag && (
                <line
                  x1={geom.diag.x1}
                  y1={geom.diag.y1}
                  x2={geom.diag.x2}
                  y2={geom.diag.y2}
                  stroke="#003740"
                  strokeOpacity="0.4"
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                />
              )}

              {/* Scatter points */}
              {geom.mapped.map((p) => {
                const isHover = hoveredId === p.trade.id;
                const fill = p.yv >= 0 ? '#146C43' : '#BA1A1A';
                return (
                  <circle
                    key={p.trade.id}
                    cx={p.cx}
                    cy={p.cy}
                    r={isHover ? 6.5 : 4.5}
                    fill={fill}
                    fillOpacity={isHover ? 1 : 0.78}
                    stroke="#FFFFFF"
                    strokeWidth={isHover ? 2 : 1}
                    className="cursor-pointer transition-all duration-100"
                    onMouseEnter={() => setHoveredId(p.trade.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => onOpenTrade(p.trade.id)}
                  >
                    <title>
                      {p.trade.id} {p.trade.instrument} ·{' '}
                      {mode === 'mfe' ? `MFE +${p.xv.toFixed(2)}R` : `MAE -${p.xv.toFixed(2)}R`} →{' '}
                      {formatSignedR(p.yv, 2)}
                    </title>
                  </circle>
                );
              })}
            </svg>
          </div>
        </div>
      )}
    </article>
  );
}
