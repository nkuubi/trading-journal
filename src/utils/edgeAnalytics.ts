import {
  AccountSettings,
  MissedTradeReason,
  MissedTradeRecord,
  TradeLogDrillFilter,
  TradeRecord,
} from '../types';
import { SETUP_DEFINITIONS } from '../data/seedTrades';
import {
  computeSequentialTradeMap,
  getTradingSession,
} from './analytics';

export type TiltTriggerKey =
  | 'grade-c'
  | 'widened-stop'
  | 'negative-exit'
  | 'honesty-fail';

export interface TiltTriggerStat {
  key: TiltTriggerKey;
  label: string;
  count: number;
  totalR: number;
  totalDollars: number;
  winRatePct: number;
}

export interface TiltTradeEntry {
  trade: TradeRecord;
  triggers: TiltTriggerKey[];
  netDollars: number;
}

export interface TiltmeterResult {
  totalClosed: number;
  cleanCount: number;
  tiltedCount: number;
  score: number; // 0-100 (100 = perfectly disciplined)
  regime: 'Locked In' | 'Mild Drift' | 'On Tilt';
  currentCleanStreak: number;
  bestCleanStreak: number;
  cleanTotalR: number;
  cleanExpectancyR: number;
  cleanWinRatePct: number;
  tiltedTotalR: number;
  tiltedExpectancyR: number;
  tiltedWinRatePct: number;
  tiltedNetDollars: number;
  cleanNetDollars: number;
  actualTotalR: number;
  actualNetDollars: number;
  costOfTiltR: number; // Positive when tilt dragged performance down
  costOfTiltDollars: number;
  shareOfLossesPct: number; // % of total gross negative R attributable to tilted trades
  triggers: TiltTriggerStat[];
  worstTiltedTrades: TiltTradeEntry[];
  curve: Array<{
    tradeId: string;
    date: string;
    actualCumR: number;
    cleanCumR: number;
    isTilted: boolean;
  }>;
}

export function getTradeTiltTriggers(t: TradeRecord): TiltTriggerKey[] {
  const flags: TiltTriggerKey[] = [];
  if (t.grade === 'C') flags.push('grade-c');
  if (t.stopHandling === 'Widened / Cut') flags.push('widened-stop');
  if (t.exitReason === 'Negative') flags.push('negative-exit');
  if (t.hybridHonestyPassed === false) flags.push('honesty-fail');
  return flags;
}

export function computeTiltmeter(
  trades: TradeRecord[],
  settings: AccountSettings
): TiltmeterResult {
  const closed = trades
    .filter((t) => t.status === 'CLOSED' && Number.isFinite(t.rMultiple))
    .slice()
    .sort(
      (a, b) =>
        (a.date || '').localeCompare(b.date || '') ||
        (a.tradeNumber ?? 0) - (b.tradeNumber ?? 0)
    );

  const seqMap = computeSequentialTradeMap(
    closed,
    settings.accountEquity,
    settings.equityBasis
  );

  const triggerMeta: Array<{ key: TiltTriggerKey; label: string }> = [
    { key: 'grade-c', label: 'Grade C (Rule Break)' },
    { key: 'widened-stop', label: 'Widened / Cut Stop' },
    { key: 'negative-exit', label: 'Negative / Impulse Exit' },
    { key: 'honesty-fail', label: 'Failed Honesty Check' },
  ];

  const triggerBuckets = new Map<
    TiltTriggerKey,
    { count: number; totalR: number; totalDollars: number; wins: number }
  >();
  for (const m of triggerMeta) {
    triggerBuckets.set(m.key, { count: 0, totalR: 0, totalDollars: 0, wins: 0 });
  }

  let cleanCount = 0;
  let cleanWins = 0;
  let cleanTotalR = 0;
  let cleanNetDollars = 0;

  let tiltedCount = 0;
  let tiltedWins = 0;
  let tiltedTotalR = 0;
  let tiltedNetDollars = 0;

  let grossNegR = 0;
  let tiltedNegR = 0;

  let currentCleanStreak = 0;
  let runningStreak = 0;
  let bestCleanStreak = 0;

  let actualCumR = 0;
  let cleanCumR = 0;

  const tiltedList: TiltTradeEntry[] = [];
  const curve: TiltmeterResult['curve'] = [];

  for (const t of closed) {
    const triggers = getTradeTiltTriggers(t);
    const isTilted = triggers.length > 0;
    const seq = seqMap.get(t.id);
    const netDollars = seq?.netDollars ?? 0;

    if (t.rMultiple < 0) {
      grossNegR += Math.abs(t.rMultiple);
    }

    if (isTilted) {
      tiltedCount += 1;
      if (t.rMultiple > 0) tiltedWins += 1;
      tiltedTotalR += t.rMultiple;
      tiltedNetDollars += netDollars;
      if (t.rMultiple < 0) tiltedNegR += Math.abs(t.rMultiple);
      runningStreak = 0;
      tiltedList.push({ trade: t, triggers, netDollars });

      for (const k of triggers) {
        const b = triggerBuckets.get(k)!;
        b.count += 1;
        b.totalR += t.rMultiple;
        b.totalDollars += netDollars;
        if (t.rMultiple > 0) b.wins += 1;
      }
    } else {
      cleanCount += 1;
      if (t.rMultiple > 0) cleanWins += 1;
      cleanTotalR += t.rMultiple;
      cleanNetDollars += netDollars;
      runningStreak += 1;
      if (runningStreak > bestCleanStreak) bestCleanStreak = runningStreak;
      cleanCumR += t.rMultiple;
    }

    actualCumR += t.rMultiple;
    curve.push({
      tradeId: t.id,
      date: t.date,
      actualCumR: Number(actualCumR.toFixed(2)),
      cleanCumR: Number(cleanCumR.toFixed(2)),
      isTilted,
    });
  }

  currentCleanStreak = runningStreak;

  const totalClosed = closed.length;
  const cleanRatio = totalClosed > 0 ? cleanCount / totalClosed : 1;
  // Blend overall compliance (75%) with recent 10-trade compliance (25%)
  const recent = closed.slice(-10);
  const recentCleanRatio =
    recent.length > 0
      ? recent.filter((t) => getTradeTiltTriggers(t).length === 0).length / recent.length
      : cleanRatio;
  const score = totalClosed === 0 ? 100 : Math.round((cleanRatio * 0.75 + recentCleanRatio * 0.25) * 100);
  const regime: TiltmeterResult['regime'] =
    score >= 82 ? 'Locked In' : score >= 62 ? 'Mild Drift' : 'On Tilt';

  const triggers: TiltTriggerStat[] = triggerMeta
    .map((m) => {
      const b = triggerBuckets.get(m.key)!;
      return {
        key: m.key,
        label: m.label,
        count: b.count,
        totalR: Number(b.totalR.toFixed(2)),
        totalDollars: Number(b.totalDollars.toFixed(2)),
        winRatePct: b.count > 0 ? (b.wins / b.count) * 100 : 0,
      };
    })
    .filter((s) => s.count > 0)
    .sort((a, b) => a.totalR - b.totalR);

  const worstTiltedTrades = tiltedList
    .slice()
    .sort((a, b) => a.trade.rMultiple - b.trade.rMultiple)
    .slice(0, 8);

  return {
    totalClosed,
    cleanCount,
    tiltedCount,
    score,
    regime,
    currentCleanStreak,
    bestCleanStreak,
    cleanTotalR: Number(cleanTotalR.toFixed(2)),
    cleanExpectancyR: cleanCount > 0 ? cleanTotalR / cleanCount : 0,
    cleanWinRatePct: cleanCount > 0 ? (cleanWins / cleanCount) * 100 : 0,
    tiltedTotalR: Number(tiltedTotalR.toFixed(2)),
    tiltedExpectancyR: tiltedCount > 0 ? tiltedTotalR / tiltedCount : 0,
    tiltedWinRatePct: tiltedCount > 0 ? (tiltedWins / tiltedCount) * 100 : 0,
    tiltedNetDollars: Number(tiltedNetDollars.toFixed(2)),
    cleanNetDollars: Number(cleanNetDollars.toFixed(2)),
    actualTotalR: Number(actualCumR.toFixed(2)),
    actualNetDollars: Number((cleanNetDollars + tiltedNetDollars).toFixed(2)),
    costOfTiltR: Number((cleanTotalR - actualCumR).toFixed(2)), // equals -tiltedTotalR
    costOfTiltDollars: Number((-tiltedNetDollars).toFixed(2)),
    shareOfLossesPct: grossNegR > 0 ? (tiltedNegR / grossNegR) * 100 : 0,
    triggers,
    worstTiltedTrades,
    curve,
  };
}

/* -------------------------------------------------------------------------- */
/*  Edge Finder — Automated Empirical Pattern & Leak Scanner                  */
/* -------------------------------------------------------------------------- */

export interface EdgeFinding {
  id: string;
  dimension: string;
  label: string;
  count: number;
  wins: number;
  winRatePct: number;
  expectancyR: number;
  totalR: number;
  deltaVsBaseR: number; // expectancy - baseline expectancy
  profitFactor: number | null;
  drillFilter?: TradeLogDrillFilter;
}

export interface EdgeFinderResult {
  totalClosed: number;
  baselineExpectancyR: number;
  baselineWinRatePct: number;
  strengths: EdgeFinding[];
  leaks: EdgeFinding[];
  comboStrengths: EdgeFinding[];
  comboLeaks: EdgeFinding[];
  allFindings: EdgeFinding[];
}

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getDayOfWeekLabel(isoDate: string): string | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return Number.isNaN(dt.getTime()) ? null : WEEKDAY_NAMES[dt.getUTCDay()];
}

export function computeEdgeFinder(
  trades: TradeRecord[],
  minSample = 3
): EdgeFinderResult {
  const closed = trades.filter((t) => t.status === 'CLOSED' && Number.isFinite(t.rMultiple));
  const totalClosed = closed.length;
  const baselineTotalR = closed.reduce((s, t) => s + t.rMultiple, 0);
  const baselineWins = closed.filter((t) => t.rMultiple > 0).length;
  const baselineExpectancyR = totalClosed > 0 ? baselineTotalR / totalClosed : 0;
  const baselineWinRatePct = totalClosed > 0 ? (baselineWins / totalClosed) * 100 : 0;

  interface Bucket {
    dimension: string;
    label: string;
    trades: TradeRecord[];
    drillFilter?: TradeLogDrillFilter;
  }

  const buckets = new Map<string, Bucket>();
  const add = (
    dimension: string,
    label: string,
    t: TradeRecord,
    drillFilter?: TradeLogDrillFilter
  ) => {
    const id = `${dimension}::${label}`;
    let b = buckets.get(id);
    if (!b) {
      b = { dimension, label, trades: [], drillFilter };
      buckets.set(id, b);
    }
    b.trades.push(t);
  };

  const comboBuckets = new Map<string, Bucket>();
  const addCombo = (
    dimension: string,
    label: string,
    t: TradeRecord,
    drillFilter?: TradeLogDrillFilter
  ) => {
    const id = `COMBO::${dimension}::${label}`;
    let b = comboBuckets.get(id);
    if (!b) {
      b = { dimension, label, trades: [], drillFilter };
      comboBuckets.set(id, b);
    }
    b.trades.push(t);
  };

  for (const t of closed) {
    const setupDef = SETUP_DEFINITIONS[t.setupId];
    const setupName = setupDef?.name ?? t.setupId;
    add('Setup', setupName, t, { setupId: t.setupId });
    add('Grade', `Grade ${t.grade}`, t, { grade: t.grade });
    add('Instrument', t.instrument, t, { instrument: t.instrument });
    add('Direction', t.direction, t);
    add('Impulse', `${t.impulseColor} Impulse`, t);
    add('Stop Handling', t.stopHandling, t, { stopHandling: t.stopHandling });
    add('Exit Reason', `${t.exitReason} Exit`, t, { exitReason: t.exitReason });
    if (t.elderStrategy) {
      add('Elder Strategy', t.elderStrategy, t);
    }
    const sess = getTradingSession(t.entryTime);
    if (sess) {
      add('Session', `${sess} Session`, t, { session: sess });
      addCombo('Market × Session', `${t.instrument} · ${sess}`, t, {
        instrument: t.instrument,
        session: sess,
      });
    }
    addCombo('Direction × Impulse', `${t.direction} · ${t.impulseColor} Impulse`, t);
    addCombo('Setup × Grade', `${setupName} · Grade ${t.grade}`, t, {
      setupId: t.setupId,
      grade: t.grade,
    });
    const dow = getDayOfWeekLabel(t.date);
    if (dow) {
      add('Day of Week', dow, t);
    }
  }

  const scoreBuckets = (map: Map<string, Bucket>): EdgeFinding[] => {
    const out: EdgeFinding[] = [];
    for (const [id, b] of map.entries()) {
      if (b.trades.length < minSample) continue;
      let sumR = 0;
      let wins = 0;
      let grossWin = 0;
      let grossLoss = 0;
      for (const t of b.trades) {
        sumR += t.rMultiple;
        if (t.rMultiple > 0) {
          wins += 1;
          grossWin += t.rMultiple;
        } else if (t.rMultiple < 0) {
          grossLoss += Math.abs(t.rMultiple);
        }
      }
      const exp = sumR / b.trades.length;
      out.push({
        id,
        dimension: b.dimension,
        label: b.label,
        count: b.trades.length,
        wins,
        winRatePct: (wins / b.trades.length) * 100,
        expectancyR: Number(exp.toFixed(3)),
        totalR: Number(sumR.toFixed(2)),
        deltaVsBaseR: Number((exp - baselineExpectancyR).toFixed(3)),
        profitFactor:
          grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(2)) : grossWin > 0 ? 99 : null,
        drillFilter: b.drillFilter,
      });
    }
    return out;
  };

  const allFindings = scoreBuckets(buckets);
  const comboFindings = scoreBuckets(comboBuckets);

  const strengths = allFindings
    .filter((f) => f.expectancyR > 0)
    .slice()
    .sort((a, b) => b.totalR - a.totalR || b.expectancyR - a.expectancyR)
    .slice(0, 6);

  const leaks = allFindings
    .filter((f) => f.expectancyR < 0)
    .slice()
    .sort((a, b) => a.totalR - b.totalR || a.expectancyR - b.expectancyR)
    .slice(0, 6);

  const comboStrengths = comboFindings
    .filter((f) => f.expectancyR > 0)
    .slice()
    .sort((a, b) => b.totalR - a.totalR || b.expectancyR - a.expectancyR)
    .slice(0, 6);

  const comboLeaks = comboFindings
    .filter((f) => f.expectancyR < 0)
    .slice()
    .sort((a, b) => a.totalR - b.totalR || a.expectancyR - b.expectancyR)
    .slice(0, 6);

  return {
    totalClosed,
    baselineExpectancyR: Number(baselineExpectancyR.toFixed(3)),
    baselineWinRatePct: Number(baselineWinRatePct.toFixed(1)),
    strengths,
    leaks,
    comboStrengths,
    comboLeaks,
    allFindings: allFindings.sort((a, b) => b.expectancyR - a.expectancyR),
  };
}

/* -------------------------------------------------------------------------- */
/*  Trade Management Optimizer — "What-If" Exit & Stop Simulator              */
/* -------------------------------------------------------------------------- */

export interface ManagementSimParams {
  targetCapR: number | null; // Exit at +X R if MFE >= X
  maxMaeStopR: number | null; // Stop out at -X R if |MAE| >= X
  breakEvenTriggerR: number | null; // Floor losing trades at 0R if MFE >= X
}

export interface ManagementSimResult {
  totalClosed: number;
  withMaeCount: number;
  withMfeCount: number;
  affectedCount: number;
  actualTotalR: number;
  simTotalR: number;
  deltaR: number;
  actualExpectancyR: number;
  simExpectancyR: number;
  actualWinRatePct: number;
  simWinRatePct: number;
  actualMaxDrawdownR: number;
  simMaxDrawdownR: number;
  curve: Array<{
    tradeId: string;
    date: string;
    actualCumR: number;
    simCumR: number;
    changed: boolean;
  }>;
}

function calcMaxDrawdownFromR(rs: number[]): number {
  let cum = 0;
  let peak = 0;
  let maxDd = 0;
  for (const r of rs) {
    cum += r;
    if (cum > peak) peak = cum;
    const dd = peak - cum;
    if (dd > maxDd) maxDd = dd;
  }
  return Number(maxDd.toFixed(2));
}

export function simulateTradeManagement(
  trades: TradeRecord[],
  params: ManagementSimParams
): ManagementSimResult {
  const closed = trades
    .filter((t) => t.status === 'CLOSED' && Number.isFinite(t.rMultiple))
    .slice()
    .sort(
      (a, b) =>
        (a.date || '').localeCompare(b.date || '') ||
        (a.tradeNumber ?? 0) - (b.tradeNumber ?? 0)
    );

  let withMaeCount = 0;
  let withMfeCount = 0;
  let affectedCount = 0;
  let actualWins = 0;
  let simWins = 0;
  let actualCumR = 0;
  let simCumR = 0;
  const actualRs: number[] = [];
  const simRs: number[] = [];
  const curve: ManagementSimResult['curve'] = [];

  for (const t of closed) {
    const hasMae = typeof t.maeR === 'number' && Number.isFinite(t.maeR);
    const hasMfe = typeof t.mfeR === 'number' && Number.isFinite(t.mfeR);
    if (hasMae) withMaeCount += 1;
    if (hasMfe) withMfeCount += 1;

    const actualR = t.rMultiple;
    let simR = actualR;
    let changed = false;

    // 1. Tighter adverse heat stop cap: if MAE hit or exceeded stop cap, trade stopped out at -maxMaeStopR
    if (
      params.maxMaeStopR !== null &&
      params.maxMaeStopR > 0 &&
      hasMae &&
      Math.abs(t.maeR!) >= params.maxMaeStopR
    ) {
      const cappedLoss = -params.maxMaeStopR;
      if (cappedLoss !== actualR) {
        simR = cappedLoss;
        changed = true;
      }
    } else {
      // 2. Fixed Take-Profit target: if MFE reached targetCapR, lock in targetCapR
      if (
        params.targetCapR !== null &&
        params.targetCapR > 0 &&
        hasMfe &&
        t.mfeR! >= params.targetCapR
      ) {
        if (params.targetCapR !== simR) {
          simR = params.targetCapR;
          changed = true;
        }
      }
      // 3. Break-even rule: if trade reached breakEvenTriggerR in favor and ended negative, exit at 0R
      if (
        params.breakEvenTriggerR !== null &&
        params.breakEvenTriggerR > 0 &&
        hasMfe &&
        t.mfeR! >= params.breakEvenTriggerR &&
        simR < 0
      ) {
        simR = 0;
        changed = true;
      }
    }

    if (changed) affectedCount += 1;
    if (actualR > 0) actualWins += 1;
    if (simR > 0) simWins += 1;

    actualCumR += actualR;
    simCumR += simR;
    actualRs.push(actualR);
    simRs.push(simR);

    curve.push({
      tradeId: t.id,
      date: t.date,
      actualCumR: Number(actualCumR.toFixed(2)),
      simCumR: Number(simCumR.toFixed(2)),
      changed,
    });
  }

  const n = closed.length;
  return {
    totalClosed: n,
    withMaeCount,
    withMfeCount,
    affectedCount,
    actualTotalR: Number(actualCumR.toFixed(2)),
    simTotalR: Number(simCumR.toFixed(2)),
    deltaR: Number((simCumR - actualCumR).toFixed(2)),
    actualExpectancyR: n > 0 ? actualCumR / n : 0,
    simExpectancyR: n > 0 ? simCumR / n : 0,
    actualWinRatePct: n > 0 ? (actualWins / n) * 100 : 0,
    simWinRatePct: n > 0 ? (simWins / n) * 100 : 0,
    actualMaxDrawdownR: calcMaxDrawdownFromR(actualRs),
    simMaxDrawdownR: calcMaxDrawdownFromR(simRs),
    curve,
  };
}

export interface TargetSensitivityRow {
  targetR: number;
  simTotalR: number;
  deltaR: number;
  simWinRatePct: number;
  simMaxDrawdownR: number;
  isBest: boolean;
}

export function computeTargetSensitivity(
  trades: TradeRecord[],
  baseParams: Omit<ManagementSimParams, 'targetCapR'>,
  targets: number[] = [1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0]
): TargetSensitivityRow[] {
  const rows = targets.map((targetR) => {
    const res = simulateTradeManagement(trades, { ...baseParams, targetCapR: targetR });
    return {
      targetR,
      simTotalR: res.simTotalR,
      deltaR: res.deltaR,
      simWinRatePct: res.simWinRatePct,
      simMaxDrawdownR: res.simMaxDrawdownR,
      isBest: false,
    };
  });
  let bestIdx = 0;
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].simTotalR > rows[bestIdx].simTotalR) bestIdx = i;
  }
  if (rows.length > 0) rows[bestIdx].isBest = true;
  return rows;
}

/* -------------------------------------------------------------------------- */
/*  Missed-Trade Tracker Analytics                                            */
/* -------------------------------------------------------------------------- */

export interface MissedTradeSummary {
  total: number;
  winnersCount: number;
  losersCount: number;
  scratchesCount: number;
  pendingCount: number;
  costOfHesitationR: number; // Sum of positive R on non-discipline missed winners
  savedByDisciplineR: number; // Sum of |negative R| on avoided losers
  netMissedR: number; // Sum of hypotheticalR across decided missed trades
  byReason: Array<{
    reason: MissedTradeReason;
    count: number;
    netR: number;
  }>;
}

export function computeMissedTradesSummary(
  items: MissedTradeRecord[]
): MissedTradeSummary {
  let winnersCount = 0;
  let losersCount = 0;
  let scratchesCount = 0;
  let pendingCount = 0;
  let costOfHesitationR = 0;
  let savedByDisciplineR = 0;
  let netMissedR = 0;

  const reasonMap = new Map<MissedTradeReason, { count: number; netR: number }>();

  for (const m of items) {
    if (m.outcome === 'Pending') {
      pendingCount += 1;
    } else if (m.outcome === 'Winner') {
      winnersCount += 1;
      const r = Math.abs(m.hypotheticalR);
      netMissedR += r;
      if (!m.disciplineSave) costOfHesitationR += r;
    } else if (m.outcome === 'Loser') {
      losersCount += 1;
      const r = -Math.abs(m.hypotheticalR);
      netMissedR += r;
      savedByDisciplineR += Math.abs(r);
    } else {
      scratchesCount += 1;
    }

    const signedR =
      m.outcome === 'Winner'
        ? Math.abs(m.hypotheticalR)
        : m.outcome === 'Loser'
          ? -Math.abs(m.hypotheticalR)
          : 0;
    const prev = reasonMap.get(m.reason) ?? { count: 0, netR: 0 };
    reasonMap.set(m.reason, { count: prev.count + 1, netR: prev.netR + signedR });
  }

  const byReason = Array.from(reasonMap.entries())
    .map(([reason, v]) => ({
      reason,
      count: v.count,
      netR: Number(v.netR.toFixed(2)),
    }))
    .sort((a, b) => b.count - a.count || b.netR - a.netR);

  return {
    total: items.length,
    winnersCount,
    losersCount,
    scratchesCount,
    pendingCount,
    costOfHesitationR: Number(costOfHesitationR.toFixed(2)),
    savedByDisciplineR: Number(savedByDisciplineR.toFixed(2)),
    netMissedR: Number(netMissedR.toFixed(2)),
    byReason,
  };
}
