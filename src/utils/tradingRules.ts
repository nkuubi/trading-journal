import {
  ElderStrategy,
  ImpulseReading,
  PriceVsValue,
  TimeframeStack,
  TradeDirection,
  WatchlistItem,
  WatchlistStoch,
} from '../types';

/* -------------------------------------------------------------------------- */
/*  Timeframe Stacks & Dual-Chart Elder Impulse Veto                          */
/* -------------------------------------------------------------------------- */

export const TIMEFRAME_STACKS: TimeframeStack[] = [
  'Weekly / Daily / 4hr',
  'Daily / 4hr / 1hr',
  '4hr / 1hr / 15min',
];

export const IMPULSE_READINGS: ImpulseReading[] = [
  'Green',
  'Red',
  'Blue after Red',
  'Blue after Green',
  'Blue (other)',
];

export const ELDER_STRATEGIES: ElderStrategy[] = [
  'False breakout + divergence',
  'Pullback to value',
  'Fade an extreme',
];

export const ELDER_STRATEGY_HINTS: Record<ElderStrategy, string> = {
  'False breakout + divergence':
    'Reversal. Price breaks a level, closes back inside it, and divergence confirms. Stop near the false-breakout extreme; target the value zone.',
  'Pullback to value':
    'Continuation for a strong trend. Price pulls back inside the 13–26 EMA value zone. Not a range setup.',
  'Fade an extreme':
    'Counter-trend. Fade an overstretched move at a channel wall with divergence. Target the value zone.',
};

export const PRICE_VS_VALUE_OPTS: PriceVsValue[] = [
  'Below value',
  'In value zone',
  'Above value',
];

export const FALSE_BREAKOUT_OPTS = ['None', 'In place', 'Near / about to happen'] as const;
export const PERFECTION_OPTS = ['Neither timeframe', 'One timeframe', 'Both timeframes'] as const;

export function getStackFrames(stack: TimeframeStack): [string, string, string] {
  const parts = stack.split(' / ');
  return [parts[0] || 'Daily', parts[1] || '4hr', parts[2] || '1hr'];
}

export function getImpulseColorFamily(reading: string): 'Green' | 'Red' | 'Blue' | '' {
  const x = (reading || '').toLowerCase();
  if (x.startsWith('green')) return 'Green';
  if (x.startsWith('red')) return 'Red';
  if (x.startsWith('blue')) return 'Blue';
  return '';
}

export function checkDualImpulseVeto(
  direction: TradeDirection,
  higherImpulse: string,
  intermediateImpulse: string,
  stack: TimeframeStack
): { blocked: boolean; reason: string } {
  const bad = direction === 'LONG' ? 'Red' : 'Green';
  const [higher, intermediate] = getStackFrames(stack);
  const parts: string[] = [];
  if (getImpulseColorFamily(higherImpulse) === bad) {
    parts.push(`${higher} impulse is ${bad}`);
  }
  if (getImpulseColorFamily(intermediateImpulse) === bad) {
    parts.push(`${intermediate} impulse is ${bad}`);
  }
  return {
    blocked: parts.length > 0,
    reason: parts.join(' and '),
  };
}

/* -------------------------------------------------------------------------- */
/*  Elder's Published Trade Apgar (False breakout + divergence, 0–10)         */
/* -------------------------------------------------------------------------- */

function impulseApgarPoints(reading: string, dir: TradeDirection): number | null {
  const c = getImpulseColorFamily(reading);
  if (!c) return null;
  const against = dir === 'LONG' ? 'Red' : 'Green';
  const withIt = dir === 'LONG' ? 'Green' : 'Red';
  if (c === against) return 0;
  if (c === withIt) return 1;
  const afterOpposite = dir === 'LONG' ? /after red/i : /after green/i;
  return afterOpposite.test(reading) ? 2 : 1;
}

function priceApgarPoints(pvv: string, dir: TradeDirection): number | null {
  if (!pvv) return null;
  if (pvv === 'In value zone') return 1;
  const cheap = dir === 'LONG' ? 'Below value' : 'Above value';
  return pvv === cheap ? 2 : 0;
}

export interface ApgarRow {
  label: string;
  pts: number | null;
  note: string;
}

export interface ApgarResult {
  rows: ApgarRow[];
  score: number;
  max: 10;
  hasZero: boolean;
  incomplete: boolean;
  vetoed: boolean;
  pass: boolean;
  label: string;
}

export function computeTradeApgar(input: {
  direction: TradeDirection;
  stack: TimeframeStack;
  higherImpulse: string;
  intermediateImpulse: string;
  priceVsValue: string;
  falseBreakout: string;
  perfection: string;
}): ApgarResult {
  const [higher, intermediate] = getStackFrames(input.stack);
  const fbIdx = FALSE_BREAKOUT_OPTS.indexOf(
    input.falseBreakout as (typeof FALSE_BREAKOUT_OPTS)[number]
  );
  const pfIdx = PERFECTION_OPTS.indexOf(
    input.perfection as (typeof PERFECTION_OPTS)[number]
  );
  const rows: ApgarRow[] = [
    {
      label: `${higher} impulse`,
      pts: impulseApgarPoints(input.higherImpulse, input.direction),
      note: input.higherImpulse || 'not set',
    },
    {
      label: `${intermediate} impulse`,
      pts: impulseApgarPoints(input.intermediateImpulse, input.direction),
      note: input.intermediateImpulse || 'not set',
    },
    {
      label: `${intermediate} price vs value`,
      pts: priceApgarPoints(input.priceVsValue, input.direction),
      note: input.priceVsValue || 'not set',
    },
    {
      label: 'False breakout',
      pts: fbIdx >= 0 ? fbIdx : null,
      note: input.falseBreakout || 'not set',
    },
    {
      label: 'Perfection',
      pts: pfIdx >= 0 ? pfIdx : null,
      note: input.perfection || 'not set',
    },
  ];
  const score = rows.reduce((sum, r) => sum + (r.pts ?? 0), 0);
  const hasZero = rows.some((r) => r.pts === 0);
  const incomplete = rows.some((r) => r.pts === null);
  const vetoed = checkDualImpulseVeto(
    input.direction,
    input.higherImpulse,
    input.intermediateImpulse,
    input.stack
  ).blocked;
  const pass = score >= 7 && !hasZero && !incomplete && !vetoed;
  const label = vetoed
    ? 'VETOED — Impulse forbids this direction'
    : incomplete
      ? 'INCOMPLETE — Answer every row'
      : hasZero
        ? 'FAIL — A zero rejects the trade'
        : score < 7
          ? 'FAIL — Below 7/10 threshold'
          : 'PASS — 7+ with no zero';

  return { rows, score, max: 10, hasZero, incomplete, vetoed, pass, label };
}

/* -------------------------------------------------------------------------- */
/*  Divergence Validator (MACD-Histogram / Force Index)                       */
/* -------------------------------------------------------------------------- */

export interface DivergenceCheckItem {
  label: string;
  ok: boolean | null;
}

export function checkDivergence(input: {
  direction: TradeDirection;
  isFalseBreakout: boolean;
  p1: string;
  p2: string;
  h1: string;
  h2: string;
  zeroCross: '' | 'Yes' | 'No';
  closedInside: '' | 'Yes' | 'No';
  bars: string;
}): {
  mandatory: DivergenceCheckItem[];
  quality: DivergenceCheckItem[];
  valid: boolean;
  anyFilled: boolean;
} {
  const long = input.direction === 'LONG';
  const num = (v: string) => (v.trim() === '' ? NaN : Number(v));
  const p1 = num(input.p1);
  const p2 = num(input.p2);
  const h1 = num(input.h1);
  const h2 = num(input.h2);
  const bars = num(input.bars);
  const havePrice = Number.isFinite(p1) && Number.isFinite(p2);
  const haveHist = Number.isFinite(h1) && Number.isFinite(h2);

  const mandatory: DivergenceCheckItem[] = [
    {
      label: 'Second price extreme goes beyond the first',
      ok: havePrice ? (long ? p2 < p1 : p2 > p1) : null,
    },
    {
      label: 'Second histogram extreme is shallower (same side of zero)',
      ok: haveHist
        ? (long ? h1 < 0 : h1 > 0) && h1 * h2 > 0 && Math.abs(h2) < Math.abs(h1)
        : null,
    },
    {
      label: 'Histogram crossed zero between the two extremes',
      ok: input.zeroCross === 'Yes' ? true : input.zeroCross === 'No' ? false : null,
    },
  ];
  if (input.isFalseBreakout) {
    mandatory.push({
      label: 'A bar closed back inside the broken level',
      ok: input.closedInside === 'Yes' ? true : input.closedInside === 'No' ? false : null,
    });
  }

  const quality: DivergenceCheckItem[] = [
    {
      label: 'Extremes roughly 20–40 bars apart (ideal)',
      ok: Number.isFinite(bars) ? bars >= 20 && bars <= 40 : null,
    },
    {
      label: 'Second histogram extreme ≤ 50% as deep as first (ideal)',
      ok: haveHist && h1 !== 0 ? Math.abs(h2) / Math.abs(h1) <= 0.5 : null,
    },
  ];

  return {
    mandatory,
    quality,
    valid: mandatory.every((m) => m.ok === true),
    anyFilled: mandatory.some((m) => m.ok !== null),
  };
}

/* -------------------------------------------------------------------------- */
/*  Ross Congestion & Range Envelope Calculator                               */
/* -------------------------------------------------------------------------- */

export function classifyCongestionBars(barsRaw: string): string {
  const b = barsRaw.trim() === '' ? NaN : Number(barsRaw);
  if (!Number.isFinite(b)) return '';
  if (b < 3) return 'Too short to count (< 3 bars)';
  if (b <= 10) return 'Ledge (3–10 bars)';
  if (b < 21) return "No-man's land (11–21 bars)";
  return 'Trading range (21+ bars)';
}

export interface RangeEnvelopeLevels {
  height: number;
  k: number;
  breakUp: number;
  breakDown: number;
  innerLow: number;
  innerHigh: number;
  mid: number;
  ledgeUp: number;
  ledgeDown: number;
}

export function computeRangeEnvelope(
  highRaw: string,
  lowRaw: string,
  kFactor = 0.236
): RangeEnvelopeLevels | null {
  const hi = highRaw.trim() === '' ? NaN : Number(highRaw);
  const lo = lowRaw.trim() === '' ? NaN : Number(lowRaw);
  if (!Number.isFinite(hi) || !Number.isFinite(lo) || hi <= lo) return null;
  const height = hi - lo;
  const k = kFactor === 0.146 ? 0.146 : 0.236;
  return {
    height,
    k,
    breakUp: hi + height * k,
    breakDown: lo - height * k,
    innerLow: lo + height * 0.146,
    innerHigh: hi - height * 0.146,
    mid: (hi + lo) / 2,
    ledgeUp: hi + height,
    ledgeDown: lo - height,
  };
}

/* -------------------------------------------------------------------------- */
/*  FX Spread-Adjusted Pip / Lot / Margin Sizing                              */
/* -------------------------------------------------------------------------- */

export interface FxSizingResult {
  isFx: boolean;
  base: string;
  quote: string;
  pipSize: number;
  stopPips: number;
  effectivePips: number;
  units: number | null;
  notionalUsd: number | null;
  marginUsd: number | null;
  pipUsdPerStdLot: number | null;
  note: string;
}

export function computeFxSizing(input: {
  pair: string;
  entryPrice: number;
  stopPrice: number;
  riskDollars: number;
  spreadPips?: number;
  leverage?: number;
  crossRate?: number;
}): FxSizingResult {
  const clean = input.pair.toUpperCase().replace(/[^A-Z]/g, '');
  const isFx = clean.length === 6;
  if (!isFx) {
    return {
      isFx: false,
      base: '',
      quote: '',
      pipSize: 0.0001,
      stopPips: 0,
      effectivePips: 0,
      units: null,
      notionalUsd: null,
      marginUsd: null,
      pipUsdPerStdLot: null,
      note: 'Auto FX pip sizing applies to 6-letter FX pairs.',
    };
  }
  const base = clean.slice(0, 3);
  const quote = clean.slice(3);
  const pipSize = quote === 'JPY' ? 0.01 : 0.0001;
  const stopDist = Math.abs(input.entryPrice - input.stopPrice);
  const stopPips = stopDist > 0 ? stopDist / pipSize : 0;
  const spread = Math.max(0, input.spreadPips ?? 0);
  const effectivePips = stopPips + spread;

  let pipUsdPerUnit: number | null = null;
  let note = '';
  if (quote === 'USD') {
    pipUsdPerUnit = pipSize;
    note = 'USD quote currency';
  } else if (base === 'USD' && input.entryPrice > 0) {
    pipUsdPerUnit = pipSize / input.entryPrice;
    note = 'USD base currency (priced at entry)';
  } else if (input.crossRate && input.crossRate > 0) {
    pipUsdPerUnit = pipSize / input.crossRate;
    note = `Cross pair (1 USD = ${input.crossRate} ${quote})`;
  } else {
    note = `Enter 1 USD = ? ${quote} rate for cross-pair pip value.`;
  }

  const units =
    pipUsdPerUnit && effectivePips > 0 ? input.riskDollars / (effectivePips * pipUsdPerUnit) : null;
  const notionalUsd =
    units === null
      ? null
      : base === 'USD'
        ? units
        : quote === 'USD' && input.entryPrice > 0
          ? units * input.entryPrice
          : null;
  const leverage = input.leverage && input.leverage > 0 ? input.leverage : 0;
  const marginUsd = notionalUsd !== null && leverage > 0 ? notionalUsd / leverage : null;

  return {
    isFx: true,
    base,
    quote,
    pipSize,
    stopPips,
    effectivePips,
    units: units !== null ? Math.floor(Number(units.toFixed(6))) : null,
    notionalUsd,
    marginUsd,
    pipUsdPerStdLot: pipUsdPerUnit !== null ? pipUsdPerUnit * 100000 : null,
    note,
  };
}

/* -------------------------------------------------------------------------- */
/*  Triple Screen Watchlist Rules & Candle Check Cadence                      */
/* -------------------------------------------------------------------------- */

export interface WatchlistCheckResult {
  state: 'STAND ASIDE' | 'VETOED' | 'WRONG SIDE' | 'ARMED' | 'WAITING';
  tone: 'muted' | 'error' | 'success' | 'warning';
  reason: string;
}

export function evaluateWatchlistItem(item: WatchlistItem): WatchlistCheckResult {
  const [trendTf, signalTf] = getStackFrames(item.timeframeStack);
  const dir: TradeDirection | null =
    item.side === 'Long only' ? 'LONG' : item.side === 'Short only' ? 'SHORT' : null;

  if (!dir) {
    return {
      state: 'STAND ASIDE',
      tone: 'muted',
      reason: `No allowed side — ${trendTf} trend is flat or screens disagree.`,
    };
  }
  const bad = dir === 'LONG' ? 'Red' : 'Green';
  const veto: string[] = [];
  if (item.higherImpulse === bad) veto.push(`${trendTf} impulse is ${bad}`);
  if (item.intermediateImpulse === bad) veto.push(`${signalTf} impulse is ${bad}`);
  if (veto.length > 0) {
    return {
      state: 'VETOED',
      tone: 'error',
      reason: `${dir === 'LONG' ? 'Buying' : 'Shorting'} forbidden: ${veto.join(' and ')}.`,
    };
  }
  const wrongStoch: WatchlistStoch = dir === 'LONG' ? 'Above upper line' : 'Below lower line';
  const rightStoch: WatchlistStoch = dir === 'LONG' ? 'Below lower line' : 'Above upper line';
  if (item.stoch === wrongStoch) {
    return {
      state: 'WRONG SIDE',
      tone: 'error',
      reason:
        dir === 'LONG'
          ? 'Stochastic is overbought — do not buy.'
          : 'Stochastic is oversold — do not short.',
    };
  }
  if (item.stoch === rightStoch) {
    return {
      state: 'ARMED',
      tone: 'success',
      reason: `${trendTf} allows entry and ${signalTf} Stochastic is positioned beyond its line.`,
    };
  }
  return {
    state: 'WAITING',
    tone: 'warning',
    reason: `Direction allowed — waiting for ${signalTf} Stochastic to reach its extreme.`,
  };
}

export function evaluateWatchlistPlan(item: WatchlistItem): {
  rr: number | null;
  warnings: string[];
} {
  const warnings: string[] = [];
  const dir: TradeDirection | null =
    item.side === 'Long only' ? 'LONG' : item.side === 'Short only' ? 'SHORT' : null;
  const trigger = Number(item.trigger);
  const stop = Number(item.stop);
  const target = Number(item.target);
  if (!dir || !item.trigger || !item.stop || !item.target) {
    return { rr: null, warnings };
  }
  if (!Number.isFinite(trigger) || !Number.isFinite(stop) || !Number.isFinite(target)) {
    return { rr: null, warnings };
  }
  if (dir === 'LONG' && !(stop < trigger && target > trigger)) {
    warnings.push('For a long, stop must be below trigger and target above it.');
  }
  if (dir === 'SHORT' && !(stop > trigger && target < trigger)) {
    warnings.push('For a short, stop must be above trigger and target below it.');
  }
  const risk = Math.abs(trigger - stop);
  const reward = Math.abs(target - trigger);
  const rr = risk > 0 ? reward / risk : null;
  if (rr !== null && rr < 2) {
    warnings.push(`R:R is ${rr.toFixed(2)}:1 — below the 2:1 minimum.`);
  }
  return { rr, warnings };
}

export function getNextWatchCheckIso(stack: TimeframeStack, from = new Date()): Date {
  const frame = getStackFrames(stack)[1];
  const next = new Date(from);
  if (frame === 'Daily') {
    next.setHours(3, 0, 0, 0);
    if (next <= from) next.setDate(next.getDate() + 1);
  } else if (frame === '4hr') {
    const anchor = new Date(from);
    anchor.setHours(3, 0, 0, 0);
    if (from < anchor) {
      return anchor;
    }
    const steps = Math.floor((from.getTime() - anchor.getTime()) / (4 * 60 * 60 * 1000)) + 1;
    next.setHours(3 + steps * 4, 0, 0, 0);
  } else {
    next.setMinutes(0, 0, 0);
    if (next <= from) next.setHours(next.getHours() + 1);
  }
  return next;
}

export function formatWatchCheckLabel(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

/* -------------------------------------------------------------------------- */
/*  Pre-Trade Life Index (40-point Readiness Gate)                            */
/* -------------------------------------------------------------------------- */

export interface LifeIndexMetric {
  id: string;
  label: string;
  opts: Array<[string, number]>;
}

export interface LifeIndexDomain {
  id: 'sleep' | 'physical' | 'mind' | 'financial';
  label: string;
  max: number;
  metrics: LifeIndexMetric[];
}

export const LIFE_INDEX_MAX = 40;

export const LIFE_INDEX_DOMAINS: LifeIndexDomain[] = [
  {
    id: 'sleep',
    label: 'Sleep',
    max: 10,
    metrics: [
      {
        id: 's1',
        label: 'Hours slept',
        opts: [
          ['≥ 8 hrs', 4],
          ['7–8 hrs', 3],
          ['6–7 hrs', 2],
          ['5–6 hrs', 1],
          ['< 5 hrs', 0],
        ],
      },
      {
        id: 's2',
        label: 'Bed on schedule',
        opts: [
          ['On time', 3],
          ['< 30 min late', 2],
          ['Late', 1],
          ['Very late', 0],
        ],
      },
      {
        id: 's3',
        label: 'Woke feeling',
        opts: [
          ['Fully rested', 3],
          ['Somewhat rested', 2],
          ['Slightly tired', 1],
          ['Very tired', 0],
        ],
      },
    ],
  },
  {
    id: 'physical',
    label: 'Physical',
    max: 10,
    metrics: [
      {
        id: 'p1',
        label: 'Energy level',
        opts: [
          ['High', 4],
          ['Normal', 3],
          ['Low', 1],
          ['Very low', 0],
        ],
      },
      {
        id: 'p2',
        label: 'Exercise (yesterday)',
        opts: [
          ['45+ min', 3],
          ['20–45 min', 2],
          ['Light', 1],
          ['None', 0],
        ],
      },
      {
        id: 'p3',
        label: 'Physical wellbeing',
        opts: [
          ['No issues', 3],
          ['Minor discomfort', 2],
          ['Moderate', 1],
          ['Significant', 0],
        ],
      },
    ],
  },
  {
    id: 'mind',
    label: 'Mind & Stress',
    max: 10,
    metrics: [
      {
        id: 'm1',
        label: 'Stress level',
        opts: [
          ['Very low', 4],
          ['Low', 3],
          ['Moderate', 2],
          ['High', 1],
          ['Very high', 0],
        ],
      },
      {
        id: 'm2',
        label: 'Mental clarity',
        opts: [
          ['Sharp', 3],
          ['Normal', 2],
          ['Foggy', 1],
          ['Very foggy', 0],
        ],
      },
      {
        id: 'm3',
        label: 'Unresolved concerns',
        opts: [
          ['None', 3],
          ['Minor', 2],
          ['Significant', 1],
          ['Overwhelming', 0],
        ],
      },
    ],
  },
  {
    id: 'financial',
    label: 'Financial Pressure',
    max: 10,
    metrics: [
      {
        id: 'f1',
        label: 'External financial stress',
        opts: [
          ['None', 4],
          ['Low', 3],
          ['Moderate', 2],
          ['High', 0],
        ],
      },
      {
        id: 'f2',
        label: 'Account pressure',
        opts: [
          ['None', 3],
          ['Minor concern', 2],
          ['In drawdown', 1],
          ['Heavy pressure', 0],
        ],
      },
      {
        id: 'f3',
        label: 'P&L affecting mood',
        opts: [
          ['Not at all', 3],
          ['Slightly', 2],
          ['Moderately', 1],
          ['Significantly', 0],
        ],
      },
    ],
  },
];

export function computeLifeIndexDomainScore(
  domain: LifeIndexDomain,
  selections: Record<string, number>
): number {
  return domain.metrics.reduce((sum, m) => sum + (selections[m.id] ?? 0), 0);
}

export function computeLifeIndexTotal(selections: Record<string, number>): number {
  return LIFE_INDEX_DOMAINS.reduce((sum, d) => sum + computeLifeIndexDomainScore(d, selections), 0);
}

export function lifeIndexToReadiness(score: number): number {
  const n = Math.max(0, Math.min(LIFE_INDEX_MAX, score));
  if (n < 16) return Math.max(1, Math.round(1 + (n / 15) * 2));
  if (n < 24) return Math.round(4 + (n - 16) / 7);
  if (n < 32) return Math.round(6 + (n - 24) / 7);
  return Math.round(8 + ((n - 32) / 8) * 2);
}

export function getLifeIndexGate(score: number): {
  label: string;
  shortLabel: string;
  tone: 'success' | 'primary' | 'warning' | 'error';
} {
  if (score >= 32) {
    return { label: 'OPTIMAL — Full Size', shortLabel: 'OPTIMAL', tone: 'success' };
  }
  if (score >= 24) {
    return { label: 'GOOD — Standard Size', shortLabel: 'GOOD', tone: 'primary' };
  }
  if (score >= 16) {
    return { label: 'MARGINAL — Reduce Size', shortLabel: 'MARGINAL', tone: 'warning' };
  }
  return { label: 'POOR — Do Not Trade', shortLabel: 'POOR', tone: 'error' };
}
