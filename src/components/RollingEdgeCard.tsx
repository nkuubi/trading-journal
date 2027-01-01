import { useMemo, useState } from 'react';
import { TradeRecord } from '../types';
import { formatSignedR } from '../utils/analytics';

interface RollingEdgeCardProps {
  trades: TradeRecord[];
  windowSize?: number;
  onOpenTrade: (tradeId: string) => void;
}

type RollingMode = 'expectancy' | 'winRate';

const W = 640;
const H = 220;
const PAD_L = 48;
const PAD_R = 20;
const PAD_T = 18;
const PAD_B = 30;

export function RollingEdgeCard({
  trades,
  windowSize = 20,
  onOpenTrade,
}: RollingEdgeCardProps) {
  const [mode, setMode] = useState<RollingMode>('expectancy');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const series = useMemo(() => {
    const ordered = trades
      .filter((t) => t.status === 'CLOSED' && Number.isFinite(t.rMultiple))
      .slice()
      .sort(
        (a, b) =>
          (a.date || '').localeCompare(b.date || '') ||
          (a.tradeNumber ?? 0) - (b.tradeNumber ?? 0)
      );

    const effWin = Math.min(windowSize, ordered.length);
    if (ordered.length < 5) {
      return { points: [], effWin, closedCount: ordered.length };
    }

    const minWarmup = ordered.length === 5 ? 4 : Math.min(5, effWin);
    const pts: Array<{
      index: number;
      tradeId: string;
      date: string;
      expectancy: number;
      winRate: number;
      sample: number;
    }> = [];

    for (let i = 0; i < ordered.length; i++) {
      const start = Math.max(0, i - effWin + 1);
      const slice = ordered.slice(start, i + 1);
      if (slice.length < minWarmup) continue;
      const sumR = slice.reduce((s, t) => s + t.rMultiple, 0);
      const wins = slice.filter((t) => t.rMultiple > 0).length;
      pts.push({
        index: i + 1,
        tradeId: ordered[i].id,
        date: ordered[i].date,
        expectancy: sumR / slice.length,
        winRate: (wins / slice.length) * 100,
        sample: slice.length,
      });
    }
    return { points: pts, effWin, closedCount: ordered.length };
  }, [trades, windowSize]);

  const geom = useMemo(() => {
    const pts = series.points;
    if (pts.length < 2) return null;
    const vals = pts.map((p) => (mode === 'expectancy' ? p.expectancy : p.winRate));
    const refVal = mode === 'expectancy' ? 0 : 50;

    let minY = Math.min(refVal, ...vals);
    let maxY = Math.max(refVal, ...vals);
    if (mode === 'winRate') {
      minY = Math.max(0, Math.floor((minY - 5) / 10) * 10);
      maxY = Math.min(100, Math.ceil((maxY + 5) / 10) * 10);
    } else {
      const pad = Math.max(0.2, (maxY - minY) * 0.15);
      minY -= pad;
      maxY += pad;
    }

    const plotW = W - PAD_L - PAD_R;
    const plotH = H - PAD_T - PAD_B;
    const sx = (i: number) => PAD_L + (i / (pts.length - 1)) * plotW;
    const sy = (v: number) => PAD_T + plotH - ((v - minY) / (maxY - minY || 1)) * plotH;

    const coords = pts.map((p, i) => ({
      ...p,
      v: vals[i],
      x: sx(i),
      y: sy(vals[i]),
    }));

    const lineD = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(' ');
    const refY = sy(refVal);
    const yTicks = [minY, refVal, maxY]
      .filter((v, i, arr) => arr.findIndex((x) => Math.abs(x - v) < 0.01) === i)
      .sort((a, b) => a - b)
      .map((v) => ({ v, y: sy(v) }));

    const last = coords[coords.length - 1];
    return { coords, lineD, refY, refVal, yTicks, last };
  }, [series.points, mode]);

  const hovered = geom && hoverIdx !== null ? geom.coords[hoverIdx] : null;

  return (
    <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
      <header className="flex flex-wrap items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-title text-title-lg text-light-on-surface">
            Rolling {series.effWin || windowSize}-Trade Edge Trend
          </h2>
          <p className="font-body text-xs text-light-on-surface-variant">
            {mode === 'expectancy'
              ? 'Trailing mean R-multiple per trade. Sustained dips below 0R signal regime shift or execution drift.'
              : 'Trailing hit rate percentage across recent closed trades.'}
          </p>
        </div>

        <div className="flex items-center gap-1 bg-light-surface-container-low p-1 border border-light-outline-variant rounded-sm">
          <button
            type="button"
            onClick={() => {
              setMode('expectancy');
              setHoverIdx(null);
            }}
            className={`px-2.5 py-1 rounded-sm font-label text-label-sm uppercase transition-colors ${
              mode === 'expectancy'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            Expectancy (R)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('winRate');
              setHoverIdx(null);
            }}
            className={`px-2.5 py-1 rounded-sm font-label text-label-sm uppercase transition-colors ${
              mode === 'winRate'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            Win Rate (%)
          </button>
        </div>
      </header>

      {!geom ? (
        <div className="py-8 text-center bg-light-surface-container-low border border-dashed border-light-outline-variant rounded-sm">
          <span className="font-body text-xs text-light-on-surface-variant">
            {series.closedCount > 0
              ? `${series.closedCount} of 5 closed trades in the current filter — log at least 5 to plot rolling edge stability.`
              : 'Log at least 5 closed trades in the current filter to plot rolling edge stability.'}
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-gutter-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-light-on-surface-variant tabular-nums">
            <span>
              Latest ({geom.last.sample}-trade window):{' '}
              <strong
                className={
                  mode === 'expectancy'
                    ? geom.last.v >= 0
                      ? 'text-success'
                      : 'text-light-error'
                    : geom.last.v >= 50
                      ? 'text-success'
                      : 'text-light-on-surface'
                }
              >
                {mode === 'expectancy'
                  ? formatSignedR(geom.last.v, 2)
                  : `${geom.last.v.toFixed(1)}%`}
              </strong>
            </span>
            {hovered ? (
              <span className="text-light-on-surface">
                {hovered.tradeId} ({hovered.date}) ·{' '}
                {mode === 'expectancy'
                  ? formatSignedR(hovered.v, 2)
                  : `${hovered.v.toFixed(1)}%`}
              </span>
            ) : (
              <span>Hover curve to inspect · click to open trade</span>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-auto min-w-[460px] select-none cursor-crosshair"
              role="img"
              aria-label={`Rolling ${series.effWin}-trade ${mode === 'expectancy' ? 'expectancy' : 'win rate'} trend`}
              onPointerLeave={() => setHoverIdx(null)}
              onPointerMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;
                const relX = ((e.clientX - rect.left) / rect.width) * W;
                const clamped = Math.max(PAD_L, Math.min(W - PAD_R, relX));
                const idx = Math.round(((clamped - PAD_L) / (W - PAD_L - PAD_R)) * (geom.coords.length - 1));
                setHoverIdx(Math.max(0, Math.min(geom.coords.length - 1, idx)));
              }}
              onClick={() => {
                if (hovered) onOpenTrade(hovered.tradeId);
              }}
            >
              {geom.yTicks.map((t) => {
                const isRef = Math.abs(t.v - geom.refVal) < 0.01;
                return (
                  <g key={`yt-${t.v}`}>
                    <line
                      x1={PAD_L}
                      x2={W - PAD_R}
                      y1={t.y}
                      y2={t.y}
                      stroke={isRef ? '#003740' : '#D5DFE2'}
                      strokeOpacity={isRef ? 0.45 : 0.7}
                      strokeDasharray={isRef ? '4 4' : '2 3'}
                    />
                    <text
                      x={PAD_L - 8}
                      y={t.y + 4}
                      textAnchor="end"
                      fontSize="10"
                      fontFamily="Source Code Pro, monospace"
                      fill="#5C6B70"
                    >
                      {mode === 'expectancy' ? `${t.v >= 0 ? '+' : ''}${t.v.toFixed(2)}R` : `${Math.round(t.v)}%`}
                    </text>
                  </g>
                );
              })}

              <path
                d={geom.lineD}
                fill="none"
                stroke="#003740"
                strokeWidth="2"
                strokeLinejoin="round"
              />

              <circle cx={geom.last.x} cy={geom.last.y} r="4" fill="#003740" />

              {hovered && (
                <g>
                  <line
                    x1={hovered.x}
                    x2={hovered.x}
                    y1={PAD_T}
                    y2={H - PAD_B}
                    stroke="#003740"
                    strokeOpacity="0.35"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={hovered.x}
                    cy={hovered.y}
                    r="5"
                    fill="#003740"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                </g>
              )}

              <text
                x={PAD_L}
                y={H - 8}
                fontSize="10"
                fontFamily="Source Code Pro, monospace"
                fill="#5C6B70"
              >
                {geom.coords[0].date}
              </text>
              <text
                x={W - PAD_R}
                y={H - 8}
                textAnchor="end"
                fontSize="10"
                fontFamily="Source Code Pro, monospace"
                fill="#5C6B70"
              >
                {geom.last.date}
              </text>
            </svg>
          </div>
        </div>
      )}
    </article>
  );
}
