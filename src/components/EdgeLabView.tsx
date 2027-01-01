import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Compass,
  Gauge,
  Image as ImageIcon,
  ListChecks,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  AccountSettings,
  DiaryEntry,
  InstrumentSpec,
  MissedTradeRecord,
  TradeLogDrillFilter,
  TradeRecord,
  WatchlistDraft,
} from '../types';
import {
  formatSignedCurrency,
  formatSignedR,
} from '../utils/analytics';
import {
  computeEdgeFinder,
  computeTargetSensitivity,
  computeTiltmeter,
  simulateTradeManagement,
} from '../utils/edgeAnalytics';
import { ChartLabTab } from './ChartLabTab';
import { MissedTradesTab } from './MissedTradesTab';

export type EdgeLabTab = 'tiltmeter' | 'edge-finder' | 'optimizer' | 'missed' | 'chart-lab';

interface EdgeLabViewProps {
  trades: TradeRecord[];
  missedTrades: MissedTradeRecord[];
  diaryEntries: DiaryEntry[];
  settings: AccountSettings;
  customInstruments: InstrumentSpec[];
  writeAccountId: string;
  onDrillToTrades: (filter: TradeLogDrillFilter) => void;
  onAddMissedTrade: (item: MissedTradeRecord) => void;
  onUpdateMissedTrade: (item: MissedTradeRecord) => void;
  onDeleteMissedTrade: (item: MissedTradeRecord) => void;
  onConvertToTrade?: (draft: WatchlistDraft) => void;
  onUpdateTradeShotCount: (tradeId: string, count: number) => void;
  onNotify: (msg: string) => void;
}

const TABS: Array<{ id: EdgeLabTab; label: string; icon: typeof Gauge }> = [
  { id: 'tiltmeter', label: 'Tiltmeter', icon: Gauge },
  { id: 'edge-finder', label: 'Edge Finder', icon: Compass },
  { id: 'optimizer', label: 'Exit Optimizer', icon: SlidersHorizontal },
  { id: 'missed', label: 'Missed Trades', icon: ListChecks },
  { id: 'chart-lab', label: 'Chart Lab', icon: ImageIcon },
];

function DualCurveSvg({
  points,
  actualLabel,
  altLabel,
  getActual,
  getAlt,
  ariaLabel,
}: {
  points: Array<{ tradeId: string; date: string }>;
  actualLabel: string;
  altLabel: string;
  getActual: (idx: number) => number;
  getAlt: (idx: number) => number;
  ariaLabel: string;
}) {
  const W = 720;
  const H = 220;
  const PAD_L = 50;
  const PAD_R = 18;
  const PAD_T = 16;
  const PAD_B = 28;

  if (points.length < 2) {
    return (
      <div className="py-10 text-center font-body text-xs text-light-on-surface-variant bg-light-surface-container-low border border-dashed border-light-outline-variant rounded-sm">
        Log at least 2 closed trades to render the comparison curve.
      </div>
    );
  }

  const allVals = [0];
  for (let i = 0; i < points.length; i++) {
    allVals.push(getActual(i), getAlt(i));
  }
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const pad = Math.max(0.5, (rawMax - rawMin) * 0.12);
  const minY = rawMin - pad;
  const maxY = rawMax + pad;

  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;
  const sx = (i: number) => PAD_L + (i / (points.length - 1)) * plotW;
  const sy = (v: number) => PAD_T + plotH - ((v - minY) / (maxY - minY || 1)) * plotH;

  const actualPath = points
    .map((_, i) => `${i === 0 ? 'M' : 'L'}${sx(i).toFixed(1)},${sy(getActual(i)).toFixed(1)}`)
    .join(' ');
  const altPath = points
    .map((_, i) => `${i === 0 ? 'M' : 'L'}${sx(i).toFixed(1)},${sy(getAlt(i)).toFixed(1)}`)
    .join(' ');

  const ticks = [minY, 0, maxY]
    .filter((v, i, arr) => arr.findIndex((x) => Math.abs(x - v) < 0.05) === i)
    .sort((a, b) => a - b);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-light-on-surface-variant">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-4 h-0 border-t-2 border-dashed border-light-outline" />
          {actualLabel}
        </span>
        <span className="inline-flex items-center gap-1.5 text-light-on-surface">
          <span className="inline-block w-4 h-0 border-t-2 border-light-primary" />
          {altLabel}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={ariaLabel}>
        {ticks.map((v) => (
          <g key={`tk-${v.toFixed(2)}`}>
            <line
              x1={PAD_L}
              x2={W - PAD_R}
              y1={sy(v)}
              y2={sy(v)}
              stroke={Math.abs(v) < 0.05 ? '#003740' : '#D5DFE2'}
              strokeOpacity={Math.abs(v) < 0.05 ? 0.35 : 0.75}
              strokeDasharray={Math.abs(v) < 0.05 ? '4 4' : '2 3'}
            />
            <text
              x={PAD_L - 8}
              y={sy(v) + 4}
              textAnchor="end"
              fontSize="10"
              fontFamily="Source Code Pro, monospace"
              fill="#5C6B70"
            >
              {v >= 0 ? `+${v.toFixed(1)}R` : `${v.toFixed(1)}R`}
            </text>
          </g>
        ))}
        <path
          d={actualPath}
          fill="none"
          stroke="#70787B"
          strokeWidth="1.75"
          strokeDasharray="4 4"
        />
        <path d={altPath} fill="none" stroke="#003740" strokeWidth="2.25" strokeLinejoin="round" />
        <text
          x={PAD_L}
          y={H - 8}
          fontSize="10"
          fontFamily="Source Code Pro, monospace"
          fill="#5C6B70"
        >
          {points[0].date}
        </text>
        <text
          x={W - PAD_R}
          y={H - 8}
          textAnchor="end"
          fontSize="10"
          fontFamily="Source Code Pro, monospace"
          fill="#5C6B70"
        >
          {points[points.length - 1].date}
        </text>
      </svg>
    </div>
  );
}

function TiltGaugeSvg({ score, regime }: { score: number; regime: string }) {
  const clamped = Math.max(0, Math.min(100, score));
  const r = 74;
  const cx = 100;
  const cy = 96;
  const circ = Math.PI * r;
  const dashOffset = circ * (1 - clamped / 100);
  const strokeColor = clamped >= 82 ? '#166534' : clamped >= 62 ? '#92400E' : '#BA1A1A';

  return (
    <svg viewBox="0 0 200 120" className="w-52 h-auto mx-auto" role="img" aria-label={`Tiltmeter score ${clamped}`}>
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke="#DCE4E6"
        strokeWidth="14"
        strokeLinecap="butt"
      />
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke={strokeColor}
        strokeWidth="14"
        strokeDasharray={circ}
        strokeDashoffset={dashOffset}
        strokeLinecap="butt"
      />
      <text
        x={cx}
        y={cy - 18}
        textAnchor="middle"
        fontSize="32"
        fontFamily="Source Code Pro, monospace"
        fontWeight="600"
        fill="#191C1D"
      >
        {clamped}
      </text>
      <text
        x={cx}
        y={cy + 2}
        textAnchor="middle"
        fontSize="11"
        fontFamily="Commissioner, sans-serif"
        fontWeight="600"
        fill={strokeColor}
        letterSpacing="0.8"
      >
        {regime.toUpperCase()}
      </text>
    </svg>
  );
}

export function EdgeLabView({
  trades,
  missedTrades,
  diaryEntries,
  settings,
  customInstruments,
  writeAccountId,
  onDrillToTrades,
  onAddMissedTrade,
  onUpdateMissedTrade,
  onDeleteMissedTrade,
  onConvertToTrade,
  onUpdateTradeShotCount,
  onNotify,
}: EdgeLabViewProps) {
  const [activeTab, setActiveTab] = useState<EdgeLabTab>('tiltmeter');
  const [minSample, setMinSample] = useState<number>(3);
  const [missedEditRequest, setMissedEditRequest] = useState<{ id: string; nonce: number } | null>(null);

  // Optimizer controls
  const [targetCapR, setTargetCapR] = useState<number | null>(2.0);
  const [maxMaeStopR, setMaxMaeStopR] = useState<number | null>(null);
  const [breakEvenTriggerR, setBreakEvenTriggerR] = useState<number | null>(1.0);

  const tilt = useMemo(() => computeTiltmeter(trades, settings), [trades, settings]);
  const edgeFinder = useMemo(() => computeEdgeFinder(trades, minSample), [trades, minSample]);
  const sim = useMemo(
    () =>
      simulateTradeManagement(trades, {
        targetCapR,
        maxMaeStopR,
        breakEvenTriggerR,
      }),
    [trades, targetCapR, maxMaeStopR, breakEvenTriggerR]
  );
  const sensitivity = useMemo(
    () => computeTargetSensitivity(trades, { maxMaeStopR, breakEvenTriggerR }),
    [trades, maxMaeStopR, breakEvenTriggerR]
  );

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md pb-gutter-lg border-b border-light-outline-variant">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
            Edge Diagnostics &amp; Behavioral Lab
          </span>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            Edge Lab
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant max-w-2xl">
            Empirical Tiltmeter, automated Edge Finder scanner, MAE/MFE exit optimizer, missed-trade cost tracker, and visual Chart Lab gallery.
          </p>
        </div>

        {/* Sub-tab bar */}
        <div className="flex flex-wrap items-center gap-1 bg-light-surface-container-low border border-light-outline-variant p-1 rounded-sm">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm font-label text-label-sm uppercase transition-colors ${
                  active
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* TAB 1: Tiltmeter */}
      {activeTab === 'tiltmeter' && (
        <div className="flex flex-col gap-gutter-lg">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md items-stretch">
            <article className="xl:col-span-4 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col justify-between gap-gutter-md">
              <div className="text-center">
                <h2 className="font-title text-title-lg text-light-on-surface">
                  Discipline Tiltmeter
                </h2>
                <p className="font-body text-xs text-light-on-surface-variant">
                  Blends overall rule adherence (75%) with last 10 trades (25%)
                </p>
              </div>
              <TiltGaugeSvg score={tilt.score} regime={tilt.regime} />
              <div className="grid grid-cols-2 gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant text-center">
                <div>
                  <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                    Clean Streak
                  </span>
                  <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
                    {tilt.currentCleanStreak}
                  </span>
                </div>
                <div>
                  <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                    Best Streak
                  </span>
                  <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
                    {tilt.bestCleanStreak}
                  </span>
                </div>
              </div>
            </article>

            <div className="xl:col-span-8 flex flex-col gap-gutter-md">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md">
                  <span className="block font-label text-label-sm uppercase text-light-on-surface-variant">
                    Cost of Tilt
                  </span>
                  <span
                    className={`font-mono text-mono-lg tabular-nums ${
                      tilt.costOfTiltR > 0 ? 'text-light-error' : 'text-success'
                    }`}
                  >
                    {tilt.costOfTiltR > 0
                      ? `-${tilt.costOfTiltR.toFixed(2)}R`
                      : formatSignedR(-tilt.costOfTiltR, 2)}
                  </span>
                  <span className="block font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                    {formatSignedCurrency(-tilt.costOfTiltDollars, 0, settings.currency)}
                  </span>
                </div>

                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md">
                  <span className="block font-label text-label-sm uppercase text-light-on-surface-variant">
                    Clean Expectancy
                  </span>
                  <span
                    className={`font-mono text-mono-lg tabular-nums ${
                      tilt.cleanExpectancyR >= 0 ? 'text-success' : 'text-light-error'
                    }`}
                  >
                    {formatSignedR(tilt.cleanExpectancyR, 2)}
                  </span>
                  <span className="block font-body text-xs text-light-on-surface-variant">
                    {tilt.cleanCount} trades · {tilt.cleanWinRatePct.toFixed(0)}% WR
                  </span>
                </div>

                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md">
                  <span className="block font-label text-label-sm uppercase text-light-on-surface-variant">
                    Tilted Expectancy
                  </span>
                  <span
                    className={`font-mono text-mono-lg tabular-nums ${
                      tilt.tiltedExpectancyR >= 0 ? 'text-light-on-surface' : 'text-light-error'
                    }`}
                  >
                    {tilt.tiltedCount > 0 ? formatSignedR(tilt.tiltedExpectancyR, 2) : '—'}
                  </span>
                  <span className="block font-body text-xs text-light-on-surface-variant">
                    {tilt.tiltedCount} trades · {tilt.tiltedWinRatePct.toFixed(0)}% WR
                  </span>
                </div>

                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md">
                  <span className="block font-label text-label-sm uppercase text-light-on-surface-variant">
                    Loss Share from Tilt
                  </span>
                  <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
                    {tilt.shareOfLossesPct.toFixed(0)}%
                  </span>
                  <span className="block font-body text-xs text-light-on-surface-variant">
                    of gross negative R
                  </span>
                </div>
              </div>

              <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex-1">
                <h3 className="font-title text-title-md text-light-on-surface mb-gutter-sm">
                  Equity Drag: Actual vs. Rule-Compliant Only
                </h3>
                <DualCurveSvg
                  points={tilt.curve}
                  actualLabel={`Actual (${formatSignedR(tilt.actualTotalR, 2)})`}
                  altLabel={`Clean Trades Only (${formatSignedR(tilt.cleanTotalR, 2)})`}
                  getActual={(i) => tilt.curve[i].actualCumR}
                  getAlt={(i) => tilt.curve[i].cleanCumR}
                  ariaLabel="Comparison curve of actual cumulative R versus rule-compliant trades only"
                />
              </article>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md items-start">
            <article className="xl:col-span-5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
              <h3 className="font-title text-title-md text-light-on-surface border-b border-light-outline-variant pb-gutter-sm">
                Tilt Trigger Breakdown
              </h3>
              {tilt.triggers.length === 0 ? (
                <p className="font-body text-xs text-light-on-surface-variant">
                  Zero rule-break triggers detected in the current trade history.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {tilt.triggers.map((trig) => (
                    <div
                      key={trig.key}
                      className="flex items-center justify-between gap-2 pb-2 border-b border-light-outline-variant/60 last:border-b-0 last:pb-0"
                    >
                      <div>
                        <div className="font-body text-sm font-medium text-light-on-surface">
                          {trig.label}
                        </div>
                        <div className="font-body text-xs text-light-on-surface-variant">
                          {trig.count} trade{trig.count === 1 ? '' : 's'} · {trig.winRatePct.toFixed(0)}% win rate
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div
                          className={`text-mono-sm font-semibold ${
                            trig.totalR < 0 ? 'text-light-error' : 'text-success'
                          }`}
                        >
                          {formatSignedR(trig.totalR, 2)}
                        </div>
                        <div className="text-[11px] text-light-on-surface-variant">
                          {formatSignedCurrency(trig.totalDollars, 0, settings.currency)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="xl:col-span-7 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm overflow-hidden">
              <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
                <h3 className="font-title text-title-md text-light-on-surface">
                  Most Costly Rule-Break Trades
                </h3>
                <AlertTriangle className="w-4 h-4 text-light-error" aria-hidden="true" />
              </div>
              {tilt.worstTiltedTrades.length === 0 ? (
                <div className="p-gutter-lg font-body text-xs text-light-on-surface-variant">
                  No tilted trades recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-sm uppercase text-light-on-surface-variant">
                        <th className="px-gutter-md py-2">Trade</th>
                        <th className="px-gutter-md py-2">Trigger(s)</th>
                        <th className="px-gutter-md py-2 text-right">R Multiple</th>
                        <th className="px-gutter-md py-2 text-right">Net P&amp;L</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {tilt.worstTiltedTrades.map((entry) => (
                        <tr
                          key={entry.trade.id}
                          onClick={() => onDrillToTrades({ tradeId: entry.trade.id })}
                          className="cursor-pointer hover:bg-light-surface-container-low"
                        >
                          <td className="px-gutter-md py-2.5 font-mono text-mono-sm text-light-on-surface whitespace-nowrap">
                            {entry.trade.id} · {entry.trade.instrument}{' '}
                            <span className="text-light-on-surface-variant">({entry.trade.date})</span>
                          </td>
                          <td className="px-gutter-md py-2.5 font-body text-xs text-light-on-surface-variant">
                            {entry.triggers.join(', ')}
                          </td>
                          <td
                            className={`px-gutter-md py-2.5 text-right font-mono text-mono-sm font-semibold tabular-nums ${
                              entry.trade.rMultiple < 0 ? 'text-light-error' : 'text-success'
                            }`}
                          >
                            {formatSignedR(entry.trade.rMultiple, 2)}
                          </td>
                          <td className="px-gutter-md py-2.5 text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
                            {formatSignedCurrency(entry.netDollars, 0, settings.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          </div>
        </div>
      )}

      {/* TAB 2: Edge Finder */}
      {activeTab === 'edge-finder' && (
        <div className="flex flex-col gap-gutter-lg">
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex flex-wrap items-center gap-gutter-md text-xs font-mono text-light-on-surface-variant tabular-nums">
              <span>
                Scanned <strong className="text-light-on-surface">{edgeFinder.totalClosed}</strong> closed trades across 10 dimensions
              </span>
              <span>
                Baseline Expectancy:{' '}
                <strong
                  className={
                    edgeFinder.baselineExpectancyR >= 0 ? 'text-success' : 'text-light-error'
                  }
                >
                  {formatSignedR(edgeFinder.baselineExpectancyR, 2)}
                </strong>
              </span>
              <span>
                Baseline Win Rate:{' '}
                <strong className="text-light-on-surface">
                  {edgeFinder.baselineWinRatePct.toFixed(1)}%
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Min Sample:
              </span>
              {[2, 3, 5, 8].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setMinSample(n)}
                  className={`px-2.5 py-1 rounded-sm font-mono text-mono-sm border ${
                    minSample === n
                      ? 'bg-light-primary text-light-on-primary border-light-primary'
                      : 'border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {n}+
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-md">
            <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm overflow-hidden">
              <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
                <div>
                  <h2 className="font-title text-title-lg text-light-on-surface">
                    Top Verified Edges
                  </h2>
                  <p className="font-body text-xs text-light-on-surface-variant">
                    Highest positive R contribution segments (press to inspect trades)
                  </p>
                </div>
                <TrendingUp className="w-5 h-5 text-success" aria-hidden="true" />
              </div>
              {edgeFinder.strengths.length === 0 ? (
                <div className="p-gutter-lg font-body text-xs text-light-on-surface-variant">
                  No positive-expectancy segments meet the {minSample}-trade threshold yet.
                </div>
              ) : (
                <div className="divide-y divide-light-outline-variant">
                  {edgeFinder.strengths.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      disabled={!f.drillFilter}
                      onClick={() => f.drillFilter && onDrillToTrades(f.drillFilter)}
                      className="w-full px-gutter-lg py-3 text-left flex items-center justify-between gap-3 hover:bg-light-surface-container-low disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                            {f.dimension}
                          </span>
                          <span className="font-title text-title-md text-light-on-surface truncate">
                            {f.label}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                          {f.count} trades · {f.winRatePct.toFixed(0)}% WR · PF{' '}
                          {f.profitFactor === null ? '—' : f.profitFactor >= 99 ? '∞' : f.profitFactor.toFixed(2)}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right font-mono tabular-nums">
                          <div className="text-mono-sm font-semibold text-success">
                            {formatSignedR(f.totalR, 2)}
                          </div>
                          <div className="text-[11px] text-light-on-surface-variant">
                            {formatSignedR(f.expectancyR, 2)}/trade
                          </div>
                        </div>
                        {f.drillFilter && (
                          <ArrowUpRight className="w-4 h-4 text-light-on-surface-variant" />
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </article>

            <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm overflow-hidden">
              <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
                <div>
                  <h2 className="font-title text-title-lg text-light-on-surface">
                    Top Leaks &amp; Capital Drags
                  </h2>
                  <p className="font-body text-xs text-light-on-surface-variant">
                    Negative-expectancy segments dragging overall R downward
                  </p>
                </div>
                <TrendingDown className="w-5 h-5 text-light-error" aria-hidden="true" />
              </div>
              {edgeFinder.leaks.length === 0 ? (
                <div className="p-gutter-lg font-body text-xs text-light-on-surface-variant">
                  No negative-expectancy leaks meet the {minSample}-trade threshold.
                </div>
              ) : (
                <div className="divide-y divide-light-outline-variant">
                  {edgeFinder.leaks.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      disabled={!f.drillFilter}
                      onClick={() => f.drillFilter && onDrillToTrades(f.drillFilter)}
                      className="w-full px-gutter-lg py-3 text-left flex items-center justify-between gap-3 hover:bg-light-surface-container-low disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                            {f.dimension}
                          </span>
                          <span className="font-title text-title-md text-light-on-surface truncate">
                            {f.label}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                          {f.count} trades · {f.winRatePct.toFixed(0)}% WR · PF{' '}
                          {f.profitFactor === null ? '—' : f.profitFactor.toFixed(2)}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right font-mono tabular-nums">
                          <div className="text-mono-sm font-semibold text-light-error">
                            {formatSignedR(f.totalR, 2)}
                          </div>
                          <div className="text-[11px] text-light-on-surface-variant">
                            {formatSignedR(f.expectancyR, 2)}/trade
                          </div>
                        </div>
                        {f.drillFilter && (
                          <ArrowUpRight className="w-4 h-4 text-light-on-surface-variant" />
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </article>
          </div>

          {/* Two-Dimension Combo Edge & Leak Scanner */}
          {(edgeFinder.comboStrengths.length > 0 || edgeFinder.comboLeaks.length > 0) && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-md">
              <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm overflow-hidden">
                <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
                  <div>
                    <h2 className="font-title text-title-md text-light-on-surface">
                      Winning Factor Combinations
                    </h2>
                    <p className="font-body text-xs text-light-on-surface-variant">
                      Market × Session, Direction × Impulse &amp; Setup × Grade
                    </p>
                  </div>
                  <TrendingUp className="w-4 h-4 text-success" aria-hidden="true" />
                </div>
                {edgeFinder.comboStrengths.length === 0 ? (
                  <div className="p-gutter-lg font-body text-xs text-light-on-surface-variant">
                    No positive 2-factor combos meet the {minSample}-trade threshold.
                  </div>
                ) : (
                  <div className="divide-y divide-light-outline-variant">
                    {edgeFinder.comboStrengths.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        disabled={!f.drillFilter}
                        onClick={() => f.drillFilter && onDrillToTrades(f.drillFilter)}
                        className="w-full px-gutter-lg py-2.5 text-left flex items-center justify-between gap-3 hover:bg-light-surface-container-low disabled:cursor-default disabled:hover:bg-transparent"
                      >
                        <div className="min-w-0">
                          <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                            {f.dimension}
                          </span>
                          <span className="font-title text-sm text-light-on-surface truncate block">
                            {f.label}
                          </span>
                          <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                            {f.count} trades · {f.winRatePct.toFixed(0)}% WR
                          </span>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="text-mono-sm font-semibold text-success">
                            {formatSignedR(f.totalR, 2)}
                          </div>
                          <div className="text-[11px] text-light-on-surface-variant">
                            {formatSignedR(f.expectancyR, 2)}/trade
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </article>

              <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm overflow-hidden">
                <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
                  <div>
                    <h2 className="font-title text-title-md text-light-on-surface">
                      Losing Factor Combinations
                    </h2>
                    <p className="font-body text-xs text-light-on-surface-variant">
                      Toxic pairings worth filtering or reducing size on
                    </p>
                  </div>
                  <TrendingDown className="w-4 h-4 text-light-error" aria-hidden="true" />
                </div>
                {edgeFinder.comboLeaks.length === 0 ? (
                  <div className="p-gutter-lg font-body text-xs text-light-on-surface-variant">
                    No negative 2-factor combos meet the {minSample}-trade threshold.
                  </div>
                ) : (
                  <div className="divide-y divide-light-outline-variant">
                    {edgeFinder.comboLeaks.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        disabled={!f.drillFilter}
                        onClick={() => f.drillFilter && onDrillToTrades(f.drillFilter)}
                        className="w-full px-gutter-lg py-2.5 text-left flex items-center justify-between gap-3 hover:bg-light-surface-container-low disabled:cursor-default disabled:hover:bg-transparent"
                      >
                        <div className="min-w-0">
                          <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                            {f.dimension}
                          </span>
                          <span className="font-title text-sm text-light-on-surface truncate block">
                            {f.label}
                          </span>
                          <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                            {f.count} trades · {f.winRatePct.toFixed(0)}% WR
                          </span>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="text-mono-sm font-semibold text-light-error">
                            {formatSignedR(f.totalR, 2)}
                          </div>
                          <div className="text-[11px] text-light-on-surface-variant">
                            {formatSignedR(f.expectancyR, 2)}/trade
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </article>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Exit & Stop Optimizer */}
      {activeTab === 'optimizer' && (
        <div className="flex flex-col gap-gutter-lg">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md items-start">
            <article className="xl:col-span-4 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface">
                  What-If Rules
                </h2>
                <p className="font-body text-xs text-light-on-surface-variant">
                  Coverage: {sim.withMaeCount}/{sim.totalClosed} trades have MAE · {sim.withMfeCount}/{sim.totalClosed} have MFE
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Fixed Take-Profit Cap
                </span>
                <div className="flex flex-wrap gap-1">
                  {[null, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0].map((v) => (
                    <button
                      key={`tp-${v ?? 'off'}`}
                      type="button"
                      onClick={() => setTargetCapR(v)}
                      className={`px-2 py-1 rounded-sm font-mono text-[11px] border ${
                        targetCapR === v
                          ? 'bg-light-primary text-light-on-primary border-light-primary'
                          : 'border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {v === null ? 'Off' : `+${v.toFixed(1)}R`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Max Adverse Heat Stop Cap
                </span>
                <div className="flex flex-wrap gap-1">
                  {[null, 0.5, 0.75, 1.0, 1.25].map((v) => (
                    <button
                      key={`mae-${v ?? 'off'}`}
                      type="button"
                      onClick={() => setMaxMaeStopR(v)}
                      className={`px-2 py-1 rounded-sm font-mono text-[11px] border ${
                        maxMaeStopR === v
                          ? 'bg-light-primary text-light-on-primary border-light-primary'
                          : 'border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {v === null ? 'Off' : `-${v.toFixed(2).replace(/\.00$/, '.0')}R`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Auto Break-Even Trigger
                </span>
                <div className="flex flex-wrap gap-1">
                  {[null, 0.75, 1.0, 1.5, 2.0].map((v) => (
                    <button
                      key={`be-${v ?? 'off'}`}
                      type="button"
                      onClick={() => setBreakEvenTriggerR(v)}
                      className={`px-2 py-1 rounded-sm font-mono text-[11px] border ${
                        breakEvenTriggerR === v
                          ? 'bg-light-primary text-light-on-primary border-light-primary'
                          : 'border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {v === null ? 'Off' : `+${v}R`}
                    </button>
                  ))}
                </div>
              </div>

              <p className="font-body text-[12px] text-light-on-surface-variant pt-2 border-t border-light-outline-variant">
                Note: Trades missing MAE/MFE retain their actual realized R. Simulations are retrospective approximations—intrabar sequencing between MAE and MFE is not modeled.
              </p>
            </article>

            <div className="xl:col-span-8 flex flex-col gap-gutter-md">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md">
                  <span className="block font-label text-label-sm uppercase text-light-on-surface-variant">
                    Simulated Total R
                  </span>
                  <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
                    {formatSignedR(sim.simTotalR, 2)}
                  </span>
                  <span className="block font-mono text-[11px] text-light-on-surface-variant">
                    Actual: {formatSignedR(sim.actualTotalR, 2)}
                  </span>
                </div>

                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md">
                  <span className="block font-label text-label-sm uppercase text-light-on-surface-variant">
                    Delta vs Actual
                  </span>
                  <span
                    className={`font-mono text-mono-lg tabular-nums ${
                      sim.deltaR > 0
                        ? 'text-success'
                        : sim.deltaR < 0
                          ? 'text-light-error'
                          : 'text-light-on-surface'
                    }`}
                  >
                    {formatSignedR(sim.deltaR, 2)}
                  </span>
                  <span className="block font-body text-xs text-light-on-surface-variant">
                    {sim.affectedCount} trades altered
                  </span>
                </div>

                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md">
                  <span className="block font-label text-label-sm uppercase text-light-on-surface-variant">
                    Win Rate Shift
                  </span>
                  <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
                    {sim.simWinRatePct.toFixed(1)}%
                  </span>
                  <span className="block font-body text-xs text-light-on-surface-variant">
                    Actual: {sim.actualWinRatePct.toFixed(1)}%
                  </span>
                </div>

                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md">
                  <span className="block font-label text-label-sm uppercase text-light-on-surface-variant">
                    Max Drawdown (R)
                  </span>
                  <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
                    -{sim.simMaxDrawdownR.toFixed(2)}R
                  </span>
                  <span className="block font-body text-xs text-light-on-surface-variant">
                    Actual: -{sim.actualMaxDrawdownR.toFixed(2)}R
                  </span>
                </div>
              </div>

              <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg">
                <h3 className="font-title text-title-md text-light-on-surface mb-gutter-sm">
                  Actual vs. Optimized Equity Curve
                </h3>
                <DualCurveSvg
                  points={sim.curve}
                  actualLabel={`Actual (${formatSignedR(sim.actualTotalR, 2)})`}
                  altLabel={`Optimized (${formatSignedR(sim.simTotalR, 2)})`}
                  getActual={(i) => sim.curve[i].actualCumR}
                  getAlt={(i) => sim.curve[i].simCumR}
                  ariaLabel="Comparison curve of actual cumulative R versus simulated exit rules"
                />
              </article>
            </div>
          </div>

          <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm overflow-hidden">
            <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant">
              <h3 className="font-title text-title-md text-light-on-surface">
                Fixed Target Sensitivity Matrix
              </h3>
              <p className="font-body text-xs text-light-on-surface-variant">
                Tests each fixed take-profit target alongside your selected heat stop and break-even rules
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-sm uppercase text-light-on-surface-variant">
                    <th className="px-gutter-md py-2">Target Cap</th>
                    <th className="px-gutter-md py-2 text-right">Simulated Total R</th>
                    <th className="px-gutter-md py-2 text-right">Delta vs Actual</th>
                    <th className="px-gutter-md py-2 text-right">Win Rate</th>
                    <th className="px-gutter-md py-2 text-right">Max DD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-mono text-mono-sm tabular-nums">
                  {sensitivity.map((row) => (
                    <tr
                      key={row.targetR}
                      onClick={() => setTargetCapR(row.targetR)}
                      className={`cursor-pointer hover:bg-light-surface-container-low ${
                        row.isBest ? 'bg-success-container/35' : ''
                      }`}
                    >
                      <td className="px-gutter-md py-2.5 text-light-on-surface font-semibold">
                        +{row.targetR.toFixed(1)}R{' '}
                        {row.isBest && (
                          <span className="ml-1.5 text-[10px] font-label uppercase text-success">
                            Best
                          </span>
                        )}
                      </td>
                      <td className="px-gutter-md py-2.5 text-right text-light-on-surface">
                        {formatSignedR(row.simTotalR, 2)}
                      </td>
                      <td
                        className={`px-gutter-md py-2.5 text-right font-semibold ${
                          row.deltaR > 0
                            ? 'text-success'
                            : row.deltaR < 0
                              ? 'text-light-error'
                              : 'text-light-on-surface-variant'
                        }`}
                      >
                        {formatSignedR(row.deltaR, 2)}
                      </td>
                      <td className="px-gutter-md py-2.5 text-right text-light-on-surface-variant">
                        {row.simWinRatePct.toFixed(1)}%
                      </td>
                      <td className="px-gutter-md py-2.5 text-right text-light-on-surface-variant">
                        -{row.simMaxDrawdownR.toFixed(2)}R
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      )}

      {/* TAB 4: Missed Trades */}
      {activeTab === 'missed' && (
        <MissedTradesTab
          missedTrades={missedTrades}
          customInstruments={customInstruments}
          writeAccountId={writeAccountId}
          editRequest={missedEditRequest}
          onAddMissedTrade={onAddMissedTrade}
          onUpdateMissedTrade={onUpdateMissedTrade}
          onDeleteMissedTrade={onDeleteMissedTrade}
          onConvertToTrade={onConvertToTrade}
          onNotify={onNotify}
        />
      )}

      {/* TAB 5: Chart Lab */}
      {activeTab === 'chart-lab' && (
        <ChartLabTab
          trades={trades}
          missedTrades={missedTrades}
          diaryEntries={diaryEntries}
          onOpenTrade={(tradeId) => onDrillToTrades({ tradeId })}
          onOpenMissedTrade={(missedId) => {
            setActiveTab('missed');
            setMissedEditRequest({ id: missedId, nonce: Date.now() });
          }}
          onUpdateTradeShotCount={onUpdateTradeShotCount}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
