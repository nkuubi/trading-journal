import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, RefreshCw, Sliders } from 'lucide-react';
import { AccountSettings, RiskSimParams, TradeRecord, TradingSystem } from '../types';
import {
  computeSequentialTradeMap,
  computeSystemMetrics,
  computeTradeNetR,
  CURRENCY_SYMBOLS,
  filterTradesBySystem,
} from '../utils/analytics';

interface RiskSimulatorViewProps {
  trades: TradeRecord[];
  settings: AccountSettings;
  onBack: () => void;
  onOpenRulebook?: () => void;
  onNotify: (msg: string) => void;
}

function createMulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function RiskSimulatorView({
  trades,
  settings,
  onBack,
  onOpenRulebook,
  onNotify,
}: RiskSimulatorViewProps) {
  const [calibrateSystem, setCalibrateSystem] = useState<TradingSystem>('all');
  const currSym = CURRENCY_SYMBOLS[settings.currency] || '$';

  const liveMetrics = useMemo(
    () =>
      computeSystemMetrics(
        trades,
        calibrateSystem,
        settings.accountEquity,
        settings.equityBasis
      ),
    [trades, calibrateSystem, settings.accountEquity, settings.equityBasis]
  );

  const [seed, setSeed] = useState(4201);
  const [params, setParams] = useState<RiskSimParams>({
    startingEquity: settings.accountEquity,
    riskPerTradePct: settings.defaultRiskPct,
    monthlyCapPct: settings.monthlyCapPct,
    winRatePct: Number(liveMetrics.winRate.toFixed(1)) || 58.5,
    avgWinR: Number(liveMetrics.avgWin.toFixed(2)) || 1.98,
    avgLossR: Number(liveMetrics.avgLoss.toFixed(2)) || 1.15,
    tradesPerRun: 60,
    simulations: 120,
    mode: 'bootstrap',
    useNetR: true,
    ruinThresholdPct: settings.ruinThresholdPct,
  });

  // Sync simulator baselines whenever active account or account settings change
  useEffect(() => {
    setParams((p) => ({
      ...p,
      startingEquity: settings.accountEquity,
      riskPerTradePct: settings.defaultRiskPct,
      monthlyCapPct: settings.monthlyCapPct,
      ruinThresholdPct: settings.ruinThresholdPct,
    }));
  }, [
    settings.activeAccountId,
    settings.accountEquity,
    settings.defaultRiskPct,
    settings.monthlyCapPct,
    settings.ruinThresholdPct,
  ]);

  const historicalRPool = useMemo(() => {
    const closed = filterTradesBySystem(trades, calibrateSystem).filter(
      (t) => t.status === 'CLOSED'
    );
    const seqMap = computeSequentialTradeMap(
      closed,
      settings.accountEquity,
      settings.equityBasis
    );
    return closed.map((t) =>
      params.useNetR
        ? seqMap.get(t.id)?.netR ?? computeTradeNetR(t, settings.accountEquity)
        : t.rMultiple
    );
  }, [trades, calibrateSystem, params.useNetR, settings.accountEquity, settings.equityBasis]);

  const calibrateFromLedger = (sys: TradingSystem = calibrateSystem) => {
    const m = computeSystemMetrics(
      trades,
      sys,
      settings.accountEquity,
      settings.equityBasis
    );
    if (m.n === 0) {
      onNotify('No closed trades available for that system.');
      return;
    }
    setParams((p) => ({
      ...p,
      winRatePct: Number(m.winRate.toFixed(1)),
      avgWinR: Number(m.avgWin.toFixed(2)),
      avgLossR: Number(m.avgLoss.toFixed(2)),
    }));
    const label =
      sys === 'all'
        ? 'All Systems'
        : sys === 'ross'
          ? 'Joe Ross'
          : sys === 'elder'
            ? 'Alexander Elder'
            : 'Triple Screen + TTE';
    onNotify(`Calibrated simulator from ${label} (${m.n} trades).`);
  };

  const sim = useMemo(() => {
    const rng = createMulberry32(seed);
    const paths: number[][] = [];
    const maxDrawdowns: number[] = [];
    let capBreachRuns = 0;
    let profitableRuns = 0;
    let ruinRuns = 0;

    const useBootstrap = params.mode === 'bootstrap' && historicalRPool.length > 0;
    const ruinEquityFloor = params.startingEquity * (1 - params.ruinThresholdPct / 100);

    for (let s = 0; s < params.simulations; s++) {
      let eq = params.startingEquity;
      let peak = eq;
      let maxDdPct = 0;
      let monthStartEq = eq;
      let breached = false;
      let ruined = false;
      const curve: number[] = [eq];

      for (let t = 1; t <= params.tradesPerRun; t++) {
        if ((t - 1) % 20 === 0) {
          monthStartEq = eq;
        }
        const monthDdPct = monthStartEq > 0 ? ((monthStartEq - eq) / monthStartEq) * 100 : 0;
        if (monthDdPct >= params.monthlyCapPct) {
          breached = true;
          curve.push(eq);
          continue;
        }

        const riskDollar = eq * (params.riskPerTradePct / 100);
        let deltaR: number;
        if (useBootstrap) {
          deltaR = historicalRPool[Math.floor(rng() * historicalRPool.length)];
        } else {
          const isWin = rng() * 100 < params.winRatePct;
          deltaR = isWin
            ? params.avgWinR * (0.7 + rng() * 0.6)
            : -params.avgLossR * (0.75 + rng() * 0.5);
        }

        eq = Math.max(0, eq + riskDollar * deltaR);
        if (eq > peak) peak = eq;
        const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 100;
        if (dd > maxDdPct) maxDdPct = dd;
        if (eq <= ruinEquityFloor || dd >= params.ruinThresholdPct) {
          ruined = true;
        }
        curve.push(eq);
      }

      if (breached) capBreachRuns += 1;
      if (ruined) ruinRuns += 1;
      if (eq > params.startingEquity) profitableRuns += 1;
      maxDrawdowns.push(maxDdPct);
      paths.push(curve);
    }

    const steps = params.tradesPerRun + 1;
    const p10: number[] = [];
    const p50: number[] = [];
    const p90: number[] = [];

    for (let i = 0; i < steps; i++) {
      const vals = paths.map((path) => path[i]).sort((a, b) => a - b);
      p10.push(vals[Math.floor(vals.length * 0.1)]);
      p50.push(vals[Math.floor(vals.length * 0.5)]);
      p90.push(vals[Math.floor(vals.length * 0.9)]);
    }

    maxDrawdowns.sort((a, b) => a - b);
    const medianEnd = p50[p50.length - 1];
    const p95Dd = maxDrawdowns[Math.floor(maxDrawdowns.length * 0.95)];
    const expectedR = useBootstrap
      ? historicalRPool.reduce((a, b) => a + b, 0) / historicalRPool.length
      : (params.winRatePct / 100) * params.avgWinR -
        (1 - params.winRatePct / 100) * params.avgLossR;
    const expectedDollar =
      expectedR * params.startingEquity * (params.riskPerTradePct / 100);

    return {
      useBootstrap,
      samplePaths: paths.slice(0, 14),
      p10,
      p50,
      p90,
      medianEnd,
      p95Dd,
      ruinPct: (ruinRuns / params.simulations) * 100,
      capBreachPct: (capBreachRuns / params.simulations) * 100,
      profitablePct: (profitableRuns / params.simulations) * 100,
      expectedR,
      expectedDollar,
    };
  }, [params, seed, historicalRPool]);

  const chart = useMemo(() => {
    const minX = 60;
    const maxX = 740;
    const baseY = 250;
    const topY = 22;
    const allVals = [...sim.p10, ...sim.p90, params.startingEquity];
    const maxVal = Math.max(...allVals) * 1.04;
    const minVal = Math.min(...allVals) * 0.96;
    const span = Math.max(1000, maxVal - minVal);
    const steps = sim.p50.length - 1;

    const toX = (i: number) => minX + (i / Math.max(1, steps)) * (maxX - minX);
    const toY = (v: number) => baseY - ((v - minVal) / span) * (baseY - topY);

    const pathStr = (arr: number[]) =>
      arr.map((v, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(v).toFixed(1)}`).join(' ');

    const bandStr = `${pathStr(sim.p90)} ${sim.p10
      .slice()
      .reverse()
      .map((v, i) => `L ${toX(steps - i).toFixed(1)} ${toY(v).toFixed(1)}`)
      .join(' ')} Z`;

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const val = minVal + t * span;
      return {
        label: `${currSym}${(val / 1000).toFixed(0)}k`,
        y: toY(val),
      };
    });

    return {
      minX,
      maxX,
      baseY,
      startY: toY(params.startingEquity),
      medianD: pathStr(sim.p50),
      bandD: bandStr,
      sampleDs: sim.samplePaths.map((p) => pathStr(p)),
      yTicks,
      medianEndY: toY(sim.medianEnd),
    };
  }, [sim, params.startingEquity, currSym]);

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md pb-gutter-lg border-b border-light-outline-variant">
        <div className="flex flex-col gap-gutter-xs max-w-2xl">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 font-label text-label-lg text-light-primary hover:underline w-fit mb-1"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Performance &amp; Edge
          </button>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance">
            Risk &amp; Drawdown Simulator
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Monte Carlo stress test of Alexander Elder&apos;s 2% per-trade and 6% monthly risk cap
            across 120 simulated equity trajectories.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <select
            value={calibrateSystem}
            onChange={(e) => {
              const sys = e.target.value as TradingSystem;
              setCalibrateSystem(sys);
              calibrateFromLedger(sys);
            }}
            aria-label="System calibration source"
            className="px-3 py-2 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-body text-body-md"
          >
            <option value="all">Source: All Systems</option>
            <option value="ross">Source: Joe Ross</option>
            <option value="elder">Source: Alexander Elder</option>
            <option value="combined">Source: Triple Screen + TTE</option>
          </select>

          {onOpenRulebook && (
            <button
              type="button"
              onClick={onOpenRulebook}
              className="inline-flex items-center gap-1.5 px-gutter-sm py-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-lg hover:bg-light-surface-container-low"
            >
              <BookOpen className="w-4 h-4 text-light-on-surface-variant" aria-hidden="true" />
              Rulebook
            </button>
          )}
          <button
            type="button"
            onClick={() => calibrateFromLedger()}
            className="inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-lg hover:bg-light-surface-container-low"
          >
            <Sliders className="w-4 h-4 text-light-on-surface-variant" aria-hidden="true" />
            Calibrate
          </button>
          <button
            type="button"
            onClick={() => setSeed((s) => s + 17)}
            className="inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary border border-light-primary rounded-sm font-label text-label-lg hover:bg-light-primary-container"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Re-Run 120 Paths
          </button>
        </div>
      </section>

      {/* Output KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-6 gap-gutter-md">
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
            Median Ending Equity
          </span>
          <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
            {currSym}{Math.round(sim.medianEnd).toLocaleString()}
          </span>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
            Odds Profitable
          </span>
          <span className="font-mono text-mono-lg text-success tabular-nums">
            {sim.profitablePct.toFixed(1)}%
          </span>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
            Risk of Ruin (−{params.ruinThresholdPct}%)
          </span>
          <span
            className={`font-mono text-mono-lg tabular-nums ${
              sim.ruinPct > 10 ? 'text-light-error' : sim.ruinPct > 2 ? 'text-warning' : 'text-success'
            }`}
          >
            {sim.ruinPct.toFixed(1)}%
          </span>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
            95th Pct Max DD
          </span>
          <span className="font-mono text-mono-lg text-light-error tabular-nums">
            -{sim.p95Dd.toFixed(1)}%
          </span>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
            Cap Pause Odds
          </span>
          <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
            {sim.capBreachPct.toFixed(1)}%
          </span>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
            Expectancy / Trade
          </span>
          <span
            className={`font-mono text-mono-lg tabular-nums ${
              sim.expectedR >= 0 ? 'text-success' : 'text-light-error'
            }`}
          >
            {sim.expectedR >= 0 ? '+' : ''}
            {sim.expectedR.toFixed(2)}R
          </span>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        {/* Parameters Panel */}
        <section className="lg:col-span-4 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-light-on-surface border-b border-light-outline-variant pb-gutter-sm">
            Simulation Parameters
          </h2>

          {/* Sampling Mode Toggle */}
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Sampling Method
            </span>
            <div className="grid grid-cols-2 gap-1 p-0.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
              <button
                type="button"
                onClick={() => setParams({ ...params, mode: 'bootstrap' })}
                className={`px-2 py-1.5 rounded-sm font-label text-label-sm transition-colors ${
                  params.mode === 'bootstrap'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Bootstrap ({historicalRPool.length})
              </button>
              <button
                type="button"
                onClick={() => setParams({ ...params, mode: 'parametric' })}
                className={`px-2 py-1.5 rounded-sm font-label text-label-sm transition-colors ${
                  params.mode === 'parametric'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Parametric
              </button>
            </div>
            <span className="font-body text-xs text-light-on-surface-variant">
              {sim.useBootstrap
                ? params.useNetR
                  ? 'Resamples actual net R-multiples (after overnight financing & commission).'
                  : 'Resamples actual gross R-multiples (preserves fat tails & outliers).'
                : 'Synthetic distribution from Win %, Avg Win R, and Avg Loss R sliders.'}
            </span>
            {params.mode === 'bootstrap' && (
              <label className="mt-1 inline-flex items-center gap-2 text-xs text-light-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={params.useNetR}
                  onChange={(e) => setParams({ ...params, useNetR: e.target.checked })}
                  className="accent-[#003740]"
                />
                Include overnight swap &amp; commission drag (Net R)
              </label>
            )}
          </div>

          <label className="flex flex-col gap-1">
            <div className="flex justify-between">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Ruin Drawdown Limit
              </span>
              <span className="font-mono text-mono-sm tabular-nums text-light-error">
                -{params.ruinThresholdPct}%
              </span>
            </div>
            <input
              type="range"
              min="5"
              max="50"
              step="5"
              value={params.ruinThresholdPct}
              onChange={(e) =>
                setParams({ ...params, ruinThresholdPct: Number(e.target.value) })
              }
              className="accent-light-primary"
            />
          </label>

          <label className="flex flex-col gap-1">
            <div className="flex justify-between">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Starting Equity
              </span>
              <span className="font-mono text-mono-sm tabular-nums">
                {currSym}{params.startingEquity.toLocaleString()}
              </span>
            </div>
            <input
              type="range"
              min="25000"
              max="500000"
              step="5000"
              value={params.startingEquity}
              onChange={(e) =>
                setParams({ ...params, startingEquity: Number(e.target.value) })
              }
              className="accent-light-primary"
            />
          </label>

          <label className="flex flex-col gap-1">
            <div className="flex justify-between">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Risk Per Trade
              </span>
              <span className="font-mono text-mono-sm tabular-nums">
                {params.riskPerTradePct.toFixed(2)}%
              </span>
            </div>
            <input
              type="range"
              min="0.25"
              max="3.0"
              step="0.05"
              value={params.riskPerTradePct}
              onChange={(e) =>
                setParams({ ...params, riskPerTradePct: Number(e.target.value) })
              }
              className="accent-light-primary"
            />
          </label>

          <label className="flex flex-col gap-1">
            <div className="flex justify-between">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Monthly Stop Cap
              </span>
              <span className="font-mono text-mono-sm tabular-nums">
                {params.monthlyCapPct.toFixed(1)}%
              </span>
            </div>
            <input
              type="range"
              min="2"
              max="12"
              step="0.5"
              value={params.monthlyCapPct}
              onChange={(e) =>
                setParams({ ...params, monthlyCapPct: Number(e.target.value) })
              }
              className="accent-light-primary"
            />
          </label>

          <label className="flex flex-col gap-1">
            <div className="flex justify-between">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Trades Per Run
              </span>
              <span className="font-mono text-mono-sm tabular-nums">
                {params.tradesPerRun}
              </span>
            </div>
            <input
              type="range"
              min="20"
              max="200"
              step="10"
              value={params.tradesPerRun}
              onChange={(e) =>
                setParams({ ...params, tradesPerRun: Number(e.target.value) })
              }
              className="accent-light-primary"
            />
          </label>

          <label className="flex flex-col gap-1">
            <div className="flex justify-between">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Win Rate
              </span>
              <span className="font-mono text-mono-sm tabular-nums">
                {params.winRatePct.toFixed(1)}%
              </span>
            </div>
            <input
              type="range"
              min="30"
              max="80"
              step="0.5"
              value={params.winRatePct}
              onChange={(e) =>
                setParams({ ...params, winRatePct: Number(e.target.value) })
              }
              className="accent-light-primary"
            />
          </label>

          <div className="grid grid-cols-2 gap-gutter-sm pt-1">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Avg Win (R)
              </span>
              <input
                type="number"
                step="0.05"
                min="0.5"
                max="6"
                value={params.avgWinR}
                onChange={(e) =>
                  setParams({ ...params, avgWinR: Math.max(0.1, Number(e.target.value)) })
                }
                className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Avg Loss (R)
              </span>
              <input
                type="number"
                step="0.05"
                min="0.2"
                max="4"
                value={params.avgLossR}
                onChange={(e) =>
                  setParams({ ...params, avgLossR: Math.max(0.1, Number(e.target.value)) })
                }
                className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
              />
            </label>
          </div>
        </section>

        {/* Monte Carlo Equity Fan Chart */}
        <section className="lg:col-span-8 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col justify-between gap-gutter-md relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-light-primary"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-light-primary"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-light-primary"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-light-primary"
          />

          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-md">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface">
                Projected Equity Fan ({params.tradesPerRun} Trades · 120 Paths)
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Median trajectory flanked by 10th–90th percentile confidence envelope
              </p>
            </div>
            <div className="flex items-center gap-gutter-md font-mono text-mono-sm">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-light-primary inline-block" aria-hidden="true" />
                Median
              </span>
              <span className="inline-flex items-center gap-1.5 text-light-on-surface-variant">
                <span
                  className="w-3 h-2.5 bg-light-secondary-container inline-block border border-light-outline-variant"
                  aria-hidden="true"
                />
                P10–P90 Band
              </span>
            </div>
          </header>

          <div className="w-full bg-light-surface-container-low border border-light-outline-variant rounded-sm p-gutter-md">
            <svg
              viewBox="0 0 760 280"
              className="w-full h-auto block"
              role="img"
              aria-label="Monte Carlo equity simulation fan chart"
            >
              {chart.yTicks.map((t) => (
                <g key={t.label}>
                  <line
                    x1={chart.minX}
                    y1={t.y}
                    x2={chart.maxX}
                    y2={t.y}
                    stroke="#DCE4E6"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={chart.minX - 8}
                    y={t.y + 4}
                    textAnchor="end"
                    fill="#40484A"
                    fontFamily="Source Code Pro, monospace"
                    fontSize="11"
                  >
                    {t.label}
                  </text>
                </g>
              ))}

              <line
                x1={chart.minX}
                y1={chart.startY}
                x2={chart.maxX}
                y2={chart.startY}
                stroke="#70787B"
                strokeWidth="1"
                strokeDasharray="4 4"
              />

              <path d={chart.bandD} fill="#D2E6EB" fillOpacity="0.6" />

              {chart.sampleDs.map((d, idx) => (
                <path
                  key={idx}
                  d={d}
                  fill="none"
                  stroke="#4F6166"
                  strokeOpacity="0.22"
                  strokeWidth="1"
                />
              ))}

              <path d={chart.medianD} fill="none" stroke="#003740" strokeWidth="2.4" />
              <circle cx={chart.maxX} cy={chart.medianEndY} r="4" fill="#003740" />

              <text
                x={chart.minX}
                y={270}
                fill="#40484A"
                fontFamily="Source Code Pro, monospace"
                fontSize="11"
              >
                Start
              </text>
              <text
                x={(chart.minX + chart.maxX) / 2}
                y={270}
                textAnchor="middle"
                fill="#40484A"
                fontFamily="Source Code Pro, monospace"
                fontSize="11"
              >
                Trade {Math.round(params.tradesPerRun / 2)}
              </text>
              <text
                x={chart.maxX}
                y={270}
                textAnchor="end"
                fill="#40484A"
                fontFamily="Source Code Pro, monospace"
                fontSize="11"
              >
                Trade {params.tradesPerRun}
              </text>
            </svg>
          </div>
        </section>
      </div>
    </div>
  );
}
