import {
  AccountSettings,
  CashFlowRecord,
  ConcreteSystem,
  CurrencyCode,
  CustomDateRange,
  DailyReviewEntry,
  DiaryEntry,
  DisplayUnit,
  DrawdownMode,
  ElderStrategy,
  EquityBasis,
  ExitLeg,
  ExitReason,
  ExternalChartLink,
  InstrumentSpec,
  InstrumentSymbol,
  JournalGoals,
  LifeIndexEntry,
  MissedTradeRecord,
  PeriodFilter,
  PropAccount,
  SetupId,
  StopHandling,
  TimeframeStack,
  TradeDirection,
  TradeGrade,
  TradeRecord,
  TradingSession,
  TradingSystem,
  WatchlistItem,
  WeeklyReviewEntry,
} from '../types';
import { SETUP_DEFINITIONS } from '../data/seedTrades';

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: '$',
  GBP: '£',
  EUR: '€',
};

export const INSTRUMENT_SPECS: Record<InstrumentSymbol, InstrumentSpec> = {
  ES: {
    symbol: 'ES',
    name: 'E-mini S&P 500',
    assetClass: 'Futures',
    pointValue: 50,
    unitLabel: 'contracts',
    defaultEntry: 5952.5,
    defaultStopDist: 8.5,
    decimals: 2,
  },
  NQ: {
    symbol: 'NQ',
    name: 'E-mini Nasdaq-100',
    assetClass: 'Futures',
    pointValue: 20,
    unitLabel: 'contracts',
    defaultEntry: 21140.0,
    defaultStopDist: 36.0,
    decimals: 2,
  },
  CL: {
    symbol: 'CL',
    name: 'WTI Crude Oil',
    assetClass: 'Futures',
    pointValue: 1000,
    unitLabel: 'contracts',
    defaultEntry: 71.4,
    defaultStopDist: 0.6,
    decimals: 2,
  },
  GC: {
    symbol: 'GC',
    name: 'COMEX Gold',
    assetClass: 'Futures',
    pointValue: 100,
    unitLabel: 'contracts',
    defaultEntry: 2645.0,
    defaultStopDist: 10.0,
    decimals: 2,
  },
  AAPL: {
    symbol: 'AAPL',
    name: 'Apple Inc.',
    assetClass: 'Equity',
    pointValue: 1,
    unitLabel: 'shares',
    defaultEntry: 234.5,
    defaultStopDist: 3.1,
    decimals: 2,
  },
  NVDA: {
    symbol: 'NVDA',
    name: 'NVIDIA Corp.',
    assetClass: 'Equity',
    pointValue: 1,
    unitLabel: 'shares',
    defaultEntry: 138.2,
    defaultStopDist: 3.8,
    decimals: 2,
  },
  MSFT: {
    symbol: 'MSFT',
    name: 'Microsoft Corp.',
    assetClass: 'Equity',
    pointValue: 1,
    unitLabel: 'shares',
    defaultEntry: 428.0,
    defaultStopDist: 5.4,
    decimals: 2,
  },
  EURUSD: {
    symbol: 'EURUSD',
    name: 'EUR / USD',
    assetClass: 'FX',
    pointValue: 100000,
    unitLabel: 'lots',
    defaultEntry: 1.062,
    defaultStopDist: 0.0045,
    decimals: 4,
  },
};

export const COMMON_IFX_TEMPLATES: InstrumentSpec[] = [
  {
    symbol: 'GBPUSD',
    name: 'GBP / USD',
    assetClass: 'FX',
    pointValue: 100000,
    unitLabel: 'lots',
    defaultEntry: 1.265,
    defaultStopDist: 0.005,
    decimals: 4,
    isCustom: true,
  },
  {
    symbol: 'USDJPY',
    name: 'USD / JPY',
    assetClass: 'FX',
    pointValue: 650,
    unitLabel: 'lots',
    defaultEntry: 154.2,
    defaultStopDist: 0.55,
    decimals: 2,
    isCustom: true,
  },
  {
    symbol: 'GBPJPY',
    name: 'GBP / JPY',
    assetClass: 'FX',
    pointValue: 650,
    unitLabel: 'lots',
    defaultEntry: 195.4,
    defaultStopDist: 0.75,
    decimals: 2,
    isCustom: true,
  },
  {
    symbol: 'USDCHF',
    name: 'USD / CHF',
    assetClass: 'FX',
    pointValue: 100000,
    unitLabel: 'lots',
    defaultEntry: 0.88,
    defaultStopDist: 0.004,
    decimals: 4,
    isCustom: true,
  },
  {
    symbol: 'USDCAD',
    name: 'USD / CAD',
    assetClass: 'FX',
    pointValue: 73000,
    unitLabel: 'lots',
    defaultEntry: 1.38,
    defaultStopDist: 0.005,
    decimals: 4,
    isCustom: true,
  },
  {
    symbol: 'NZDUSD',
    name: 'NZD / USD',
    assetClass: 'FX',
    pointValue: 100000,
    unitLabel: 'lots',
    defaultEntry: 0.59,
    defaultStopDist: 0.004,
    decimals: 4,
    isCustom: true,
  },
  {
    symbol: 'AUDNZD',
    name: 'AUD / NZD',
    assetClass: 'FX',
    pointValue: 60000,
    unitLabel: 'lots',
    defaultEntry: 1.1,
    defaultStopDist: 0.004,
    decimals: 4,
    isCustom: true,
  },
  {
    symbol: 'GER40',
    name: 'Germany 40 (DAX CFD)',
    assetClass: 'CFD',
    pointValue: 1,
    unitLabel: 'contracts',
    defaultEntry: 20150,
    defaultStopDist: 65,
    decimals: 1,
    isCustom: true,
  },
  {
    symbol: 'US30',
    name: 'Wall Street 30 (Dow CFD)',
    assetClass: 'CFD',
    pointValue: 1,
    unitLabel: 'contracts',
    defaultEntry: 43850,
    defaultStopDist: 140,
    decimals: 1,
    isCustom: true,
  },
  {
    symbol: 'UK100',
    name: 'FTSE 100 CFD',
    assetClass: 'CFD',
    pointValue: 1,
    unitLabel: 'contracts',
    defaultEntry: 8240,
    defaultStopDist: 35,
    decimals: 1,
    isCustom: true,
  },
  {
    symbol: 'XAGUSD',
    name: 'Spot Silver CFD',
    assetClass: 'CFD',
    pointValue: 5000,
    unitLabel: 'lots',
    defaultEntry: 30.8,
    defaultStopDist: 0.45,
    decimals: 3,
    isCustom: true,
  },
  {
    symbol: 'BTCUSD',
    name: 'Bitcoin / USD CFD',
    assetClass: 'CFD',
    pointValue: 1,
    unitLabel: 'contracts',
    defaultEntry: 94500,
    defaultStopDist: 1200,
    decimals: 0,
    isCustom: true,
  },
];

export function getInstrumentSpec(
  symbol: string,
  customInstruments: InstrumentSpec[] = []
): InstrumentSpec {
  const upper = (symbol || '').trim().toUpperCase();
  const custom = customInstruments.find((i) => i.symbol.toUpperCase() === upper);
  if (custom) return custom;
  if (upper in INSTRUMENT_SPECS) return INSTRUMENT_SPECS[upper];
  const template = COMMON_IFX_TEMPLATES.find((i) => i.symbol.toUpperCase() === upper);
  if (template) return template;
  return INSTRUMENT_SPECS.ES;
}

export function getAllInstrumentSpecs(
  customInstruments: InstrumentSpec[] = []
): InstrumentSpec[] {
  const seen = new Set<string>();
  const list: InstrumentSpec[] = [];
  for (const spec of Object.values(INSTRUMENT_SPECS)) {
    const key = spec.symbol.toUpperCase();
    if (!seen.has(key)) {
      seen.add(key);
      list.push(spec);
    }
  }
  for (const spec of customInstruments) {
    const key = spec.symbol.toUpperCase();
    if (!seen.has(key)) {
      seen.add(key);
      list.push({ ...spec, symbol: key, isCustom: true });
    }
  }
  return list;
}

export function getTradingSession(entryTime?: string): TradingSession | null {
  if (!entryTime) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(entryTime.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return null;
  if (hour < 8) return 'Asian';
  if (hour < 13) return 'London';
  return 'New York';
}

export function computeExitLegsWeightedResult(legs: ExitLeg[]): {
  totalFractionPct: number;
  weightedExitPrice: number;
  weightedR: number;
} {
  const valid = legs.filter((l) => Number.isFinite(l.fractionPct) && l.fractionPct > 0);
  const totalFractionPct = valid.reduce((sum, l) => sum + l.fractionPct, 0);
  if (totalFractionPct <= 0) {
    return { totalFractionPct: 0, weightedExitPrice: 0, weightedR: 0 };
  }
  const weightedExitPrice =
    valid.reduce((sum, l) => sum + l.exitPrice * l.fractionPct, 0) / totalFractionPct;
  const weightedR =
    valid.reduce((sum, l) => sum + l.rMultiple * l.fractionPct, 0) / totalFractionPct;
  return {
    totalFractionPct: Number(totalFractionPct.toFixed(1)),
    weightedExitPrice,
    weightedR: Number(weightedR.toFixed(2)),
  };
}

export interface CashFlowSummary {
  totalDeposits: number;
  totalBonus: number;
  totalWithdrawals: number;
  totalPayouts: number;
  netCashFlow: number; // Deposits + Bonus - Withdrawals - Payouts
}

export function computeCashFlowSummary(cashFlows: CashFlowRecord[]): CashFlowSummary {
  let totalDeposits = 0;
  let totalBonus = 0;
  let totalWithdrawals = 0;
  let totalPayouts = 0;
  for (const cf of cashFlows) {
    const amt = Math.max(0, Number(cf.amount) || 0);
    if (cf.type === 'Deposit') totalDeposits += amt;
    else if (cf.type === 'Bonus') totalBonus += amt;
    else if (cf.type === 'Withdrawal') totalWithdrawals += amt;
    else if (cf.type === 'Payout') totalPayouts += amt;
  }
  return {
    totalDeposits: Number(totalDeposits.toFixed(2)),
    totalBonus: Number(totalBonus.toFixed(2)),
    totalWithdrawals: Number(totalWithdrawals.toFixed(2)),
    totalPayouts: Number(totalPayouts.toFixed(2)),
    netCashFlow: Number((totalDeposits + totalBonus - totalWithdrawals - totalPayouts).toFixed(2)),
  };
}

export interface OpenPositionPnl {
  unrealizedR: number;
  unrealizedDollars: number;
  pointMove: number;
}

export function computeOpenPositionPnl(
  trade: TradeRecord,
  accountEquity: number
): OpenPositionPnl | null {
  if (trade.status !== 'OPEN') return null;
  if (typeof trade.currentPrice !== 'number' || !Number.isFinite(trade.currentPrice)) return null;
  const stopDist = Math.abs(trade.entryPrice - trade.stopPrice);
  if (stopDist <= 0) return null;
  const pointMove =
    trade.direction === 'LONG'
      ? trade.currentPrice - trade.entryPrice
      : trade.entryPrice - trade.currentPrice;
  const unrealizedR = pointMove / stopDist;
  const riskDollars = Math.max(0, accountEquity) * (trade.riskPercent / 100);
  const accruedCosts = computeTradeFinancing(trade) + computeTradeCommission(trade);
  const unrealizedDollars = unrealizedR * riskDollars + accruedCosts;
  return {
    unrealizedR: Number(unrealizedR.toFixed(2)),
    unrealizedDollars: Number(unrealizedDollars.toFixed(2)),
    pointMove,
  };
}

export interface SystemMetrics {
  system: TradingSystem;
  n: number;
  wins: number;
  losses: number;
  winRate: number;
  winR: number;
  lossR: number;
  endR: number;
  expectancy: number;
  expectancyDeltaR: number | null; // Second half minus first half of filtered sample
  profitFactor: number;
  avgWin: number;
  avgLoss: number;
  payoffRatio: number;
  sqn: number; // Van Tharp System Quality Number: (mean / stdDev) * sqrt(min(n, 100))
  perTradeSharpe: number; // True trade-level Sharpe: mean / stdDev
  stdDevR: number;
  maxDrawdownR: number;
  maxDrawdownDate: string;
  maxDrawdownDurationTrades: number;
  maxDrawdownDurationDays: number;
  recoveryFactor: number;
  tStat: number;
  pValue: number;
  pValueLabel: string;
  longestWinStreak: number;
  longestLossStreak: number;
  currentStreak: number; // >0 consecutive wins, <0 consecutive losses
  totalFinancing: number;
  totalCommission: number;
  totalCosts: number;
  grossDollars: number;
  netDollars: number;
  netEndR: number;
  financingDragPct: number;
  avgMaeR: number | null;
  avgMfeR: number | null;
  mfeCapturePct: number | null;
  series: EquityPoint[];
}

export interface EquityPoint {
  index: number;
  tradeId: string;
  date: string;
  instrument: string;
  tradeR: number;
  cumulativeR: number;
  sma20R: number;
  drawdownR: number; // <= 0R underwater distance from running peak
  cumulativeDollars: number;
  drawdownDollars: number;
  tradeNetDollars: number;
}

export interface BucketStat<T extends string> {
  key: T;
  count: number;
  pct: number;
  winRate: number;
  expectancy: number;
  totalR: number;
}

export interface SetupMatrixRow {
  setupId: SetupId;
  name: string;
  description: string;
  system: ConcreteSystem;
  systemLabel: 'HYBRID' | 'JOE ROSS' | 'ELDER';
  count: number;
  winRate: number;
  profitFactor: number;
  expectancy: number;
  modalGrade: TradeGrade;
  totalR: number;
}

export interface RiskEnvelope {
  monthLabel: string;
  activeOpenRiskPct: number;
  monthlyRealizedDrawdownPct: number;
  totalEnvelopeUsedPct: number;
  monthlyCapPct: number;
  tradeCapPct: number;
  headroomPct: number;
  utilizationPct: number;
  compliant: boolean;
  tradeCapBreaches: number;
  openCount: number;
}

export interface RHistogramBin {
  label: string;
  minR: number;
  maxR: number;
  count: number;
  isPositive: boolean;
}

// Accurate complementary error function approximation (Abramowitz & Stegun 7.1.26)
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t *
                                  (1.48851587 +
                                    t * (-0.82215223 + t * 0.17087277))))))))
    );
  return x >= 0 ? r : 2 - r;
}

function twoTailedPValue(tStat: number): number {
  return Math.max(0, Math.min(1, erfc(Math.abs(tStat) / Math.SQRT2)));
}

function formatPValueLabel(p: number): string {
  if (p < 0.001) return 'p < 0.001';
  if (p < 0.005) return 'p < 0.005';
  if (p < 0.01) return 'p < 0.01';
  if (p < 0.05) return 'p < 0.05';
  return `p = ${p.toFixed(2)}`;
}

export interface PeriodOption {
  id: PeriodFilter;
  label: string;
}

const FULL_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatMonthLabel(monthKey: string): string {
  const [yr, mo] = monthKey.split('-');
  const mIdx = Number(mo) - 1;
  return `${FULL_MONTH_NAMES[mIdx] || mo} ${yr}`;
}

export function getAvailablePeriodOptions(trades: TradeRecord[]): PeriodOption[] {
  const monthsSet = new Set<string>();
  const quartersSet = new Set<string>();
  for (const t of trades) {
    if (!t.date || t.date.length < 7) continue;
    const ym = t.date.slice(0, 7);
    monthsSet.add(ym);
    const yr = ym.slice(0, 4);
    const mo = Number(ym.slice(5, 7));
    if (mo >= 1 && mo <= 12) {
      quartersSet.add(`${yr}-Q${Math.ceil(mo / 3)}`);
    }
  }
  const quarters = Array.from(quartersSet).sort((a, b) => b.localeCompare(a));
  const months = Array.from(monthsSet).sort((a, b) => b.localeCompare(a));

  const latestQuarter = quarters[0];
  const fullLabel =
    quarters.length === 1 && latestQuarter
      ? `Full Period (${latestQuarter.slice(5)} ${latestQuarter.slice(0, 4)})`
      : 'Full Period (All)';

  return [
    { id: 'all', label: fullLabel },
    { id: '30d', label: 'Last 30 Days' },
    { id: '90d', label: 'Last 90 Days' },
    ...quarters.map((q) => ({ id: q, label: `${q.slice(5)} ${q.slice(0, 4)}` })),
    ...months.map((m) => ({ id: m, label: formatMonthLabel(m) })),
  ];
}

export function computeTradeRiskDollars(trade: TradeRecord, accountEquity: number): number {
  return accountEquity * (trade.riskPercent / 100);
}

export function computeTradeGrossDollars(trade: TradeRecord, accountEquity: number): number {
  return trade.rMultiple * computeTradeRiskDollars(trade, accountEquity);
}

export function computeTradeFinancing(trade: TradeRecord): number {
  return typeof trade.overnightFinancing === 'number' && Number.isFinite(trade.overnightFinancing)
    ? trade.overnightFinancing
    : 0;
}

export function computeTradeCommission(trade: TradeRecord): number {
  return typeof trade.commission === 'number' && Number.isFinite(trade.commission)
    ? trade.commission
    : 0;
}

export function computeTradeTotalCosts(trade: TradeRecord): number {
  return computeTradeFinancing(trade) + computeTradeCommission(trade);
}

export function computeTradeNetDollars(trade: TradeRecord, accountEquity: number): number {
  return computeTradeGrossDollars(trade, accountEquity) + computeTradeTotalCosts(trade);
}

export function computeTradeNetR(trade: TradeRecord, accountEquity: number): number {
  const riskDollars = computeTradeRiskDollars(trade, accountEquity);
  if (riskDollars <= 0) return trade.rMultiple;
  return computeTradeNetDollars(trade, accountEquity) / riskDollars;
}

export interface SequentialTradeMetrics {
  basisEquity: number;
  riskDollars: number;
  grossDollars: number;
  netDollars: number;
  netR: number;
}

/**
 * Computes sequential equity-adjusted P&L and Net R per trade ID, matching
 * computeSystemMetrics exactly under both compounding and static modes.
 */
export function computeSequentialTradeMap(
  trades: TradeRecord[],
  accountEquity = 100000,
  equityBasis: EquityBasis = 'compounding'
): Map<string, SequentialTradeMetrics> {
  const ordered = trades
    .filter((t) => t.status === 'CLOSED')
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.tradeNumber - b.tradeNumber);

  const map = new Map<string, SequentialTradeMetrics>();
  let runningEq = accountEquity;
  for (const t of ordered) {
    const basisEquity = equityBasis === 'compounding' ? Math.max(0, runningEq) : accountEquity;
    const riskDollars = basisEquity * (t.riskPercent / 100);
    const grossDollars = t.rMultiple * riskDollars;
    const netDollars = grossDollars + computeTradeFinancing(t) + computeTradeCommission(t);
    const netR = riskDollars > 0 ? netDollars / riskDollars : t.rMultiple;
    map.set(t.id, { basisEquity, riskDollars, grossDollars, netDollars, netR });
    if (equityBasis === 'compounding') {
      runningEq = Math.max(0, runningEq + netDollars);
    }
  }
  return map;
}

export function estimateRolloverNights(
  entryDate: string,
  nightsHeld: number
): { nightsHeld: number; wednesdays: number; effectiveSwapUnits: number } {
  const count = Math.max(0, Math.round(nightsHeld || 0));
  if (count === 0 || !entryDate || entryDate.length < 10) {
    return { nightsHeld: count, wednesdays: 0, effectiveSwapUnits: count };
  }
  const baseMs = new Date(`${entryDate.slice(0, 10)}T12:00:00Z`).getTime();
  if (Number.isNaN(baseMs)) {
    return { nightsHeld: count, wednesdays: 0, effectiveSwapUnits: count };
  }
  let wednesdays = 0;
  for (let i = 0; i < count; i++) {
    const day = new Date(baseMs + i * 24 * 60 * 60 * 1000).getUTCDay();
    if (day === 3) wednesdays += 1; // Wednesday rollover triggers 3x swap on FX/CFDs
  }
  return {
    nightsHeld: count,
    wednesdays,
    effectiveSwapUnits: count + wednesdays * 2,
  };
}

export function formatSignedCurrency(
  val: number,
  decimals = 0,
  currency: CurrencyCode = 'USD'
): string {
  const sym = CURRENCY_SYMBOLS[currency] || '$';
  const abs = Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return val >= 0 ? `+${sym}${abs}` : `-${sym}${abs}`;
}

export function formatCurrency(
  val: number,
  decimals = 0,
  currency: CurrencyCode = 'USD'
): string {
  const sym = CURRENCY_SYMBOLS[currency] || '$';
  const abs = Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return val < 0 ? `-${sym}${abs}` : `${sym}${abs}`;
}

export function formatSignedUnit(
  rVal: number,
  dollarVal: number,
  unit: DisplayUnit,
  currency: CurrencyCode = 'USD'
): string {
  return unit === '$' ? formatSignedCurrency(dollarVal, 0, currency) : formatSignedR(rVal);
}

export function filterTradesBySystem(trades: TradeRecord[], system: TradingSystem): TradeRecord[] {
  if (system === 'all') return trades;
  return trades.filter((t) => t.system === system);
}

export function filterTradesByPeriod(
  trades: TradeRecord[],
  period: PeriodFilter,
  customRange?: Partial<CustomDateRange>
): TradeRecord[] {
  if (!period || period === 'all') return trades;
  if (period === 'custom') {
    const from = customRange?.from?.trim() || '';
    const to = customRange?.to?.trim() || '';
    if (!from && !to) return trades;
    return trades.filter((t) => {
      if (from && t.date < from) return false;
      if (to && t.date > to) return false;
      return true;
    });
  }
  if (period === '30d' || period === '90d') {
    if (trades.length === 0) return trades;
    const days = period === '30d' ? 30 : 90;
    const maxIso = trades.reduce((m, t) => (t.date > m ? t.date : m), trades[0].date);
    const maxMs = new Date(`${maxIso}T12:00:00Z`).getTime();
    const cutoffMs = maxMs - days * 24 * 60 * 60 * 1000;
    return trades.filter((t) => new Date(`${t.date}T12:00:00Z`).getTime() >= cutoffMs);
  }
  if (/^\d{4}-Q[1-4]$/.test(period)) {
    const yr = period.slice(0, 4);
    const q = Number(period.slice(6));
    const startMo = (q - 1) * 3 + 1;
    const endMo = startMo + 2;
    return trades.filter((t) => {
      if (!t.date.startsWith(yr)) return false;
      const mo = Number(t.date.slice(5, 7));
      return mo >= startMo && mo <= endMo;
    });
  }
  return trades.filter((t) => t.date.startsWith(period));
}

export function filterTradesByInstrument(
  trades: TradeRecord[],
  instrument: InstrumentSymbol | 'all'
): TradeRecord[] {
  if (instrument === 'all') return trades;
  return trades.filter((t) => t.instrument === instrument);
}

export function computeSystemMetrics(
  trades: TradeRecord[],
  system: TradingSystem,
  accountEquity = 100000,
  equityBasis: EquityBasis = 'compounding'
): SystemMetrics {
  const closed = filterTradesBySystem(trades, system)
    .filter((t) => t.status === 'CLOSED')
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.tradeNumber - b.tradeNumber);

  const n = closed.length;
  if (n === 0) {
    return {
      system,
      n: 0,
      wins: 0,
      losses: 0,
      winRate: 0,
      winR: 0,
      lossR: 0,
      endR: 0,
      expectancy: 0,
      expectancyDeltaR: null,
      profitFactor: 0,
      avgWin: 0,
      avgLoss: 0,
      payoffRatio: 0,
      sqn: 0,
      perTradeSharpe: 0,
      stdDevR: 0,
      maxDrawdownR: 0,
      maxDrawdownDate: '—',
      maxDrawdownDurationTrades: 0,
      maxDrawdownDurationDays: 0,
      recoveryFactor: 0,
      tStat: 0,
      pValue: 1,
      pValueLabel: 'n/a',
      longestWinStreak: 0,
      longestLossStreak: 0,
      currentStreak: 0,
      totalFinancing: 0,
      totalCommission: 0,
      totalCosts: 0,
      grossDollars: 0,
      netDollars: 0,
      netEndR: 0,
      financingDragPct: 0,
      avgMaeR: null,
      avgMfeR: null,
      mfeCapturePct: null,
      series: [],
    };
  }

  let wins = 0;
  let losses = 0;
  let winR = 0;
  let lossR = 0;
  let cumR = 0;
  let peakR = 0;
  let peakDate = closed[0].date;
  let peakIdx = 0;
  let maxDd = 0;
  let maxDdDate = closed[0].date;
  let maxDdDurTrades = 0;
  let maxDdDurDays = 0;

  let runningEq = accountEquity;
  let cumDollars = 0;
  let peakDollars = 0;
  let grossDollars = 0;
  let totalFinancing = 0;
  let totalCommission = 0;
  let netEndR = 0;
  let maeSum = 0;
  let maeCount = 0;
  let mfeSum = 0;
  let mfeCount = 0;
  let captureSum = 0;
  let captureCount = 0;

  let curWin = 0;
  let curLoss = 0;
  let maxWinStreak = 0;
  let maxLossStreak = 0;

  const returns: number[] = [];
  const cumSeries: number[] = [];
  const series: EquityPoint[] = [];

  for (let i = 0; i < n; i++) {
    const t = closed[i];
    const r = t.rMultiple;
    returns.push(r);

    const basisEq = equityBasis === 'compounding' ? Math.max(0, runningEq) : accountEquity;
    const riskDollars = basisEq * (t.riskPercent / 100);
    const gDollars = r * riskDollars;
    const fin = computeTradeFinancing(t);
    const comm = computeTradeCommission(t);
    const nDollars = gDollars + fin + comm;
    const nR = riskDollars > 0 ? nDollars / riskDollars : r;
    grossDollars += gDollars;
    totalFinancing += fin;
    totalCommission += comm;
    cumDollars += nDollars;
    if (equityBasis === 'compounding') {
      runningEq = Math.max(0, runningEq + nDollars);
    }
    netEndR += nR;
    if (cumDollars > peakDollars) peakDollars = cumDollars;

    if (typeof t.maeR === 'number' && Number.isFinite(t.maeR)) {
      maeSum += t.maeR;
      maeCount += 1;
    }
    if (typeof t.mfeR === 'number' && Number.isFinite(t.mfeR)) {
      mfeSum += t.mfeR;
      mfeCount += 1;
      if (r > 0 && t.mfeR > 0) {
        captureSum += Math.min(100, (r / t.mfeR) * 100);
        captureCount += 1;
      }
    }

    if (r >= 0) {
      wins += 1;
      winR += r;
      curWin += 1;
      curLoss = 0;
      if (curWin > maxWinStreak) maxWinStreak = curWin;
    } else {
      losses += 1;
      lossR += Math.abs(r);
      curLoss += 1;
      curWin = 0;
      if (curLoss > maxLossStreak) maxLossStreak = curLoss;
    }

    cumR += r;
    cumSeries.push(cumR);
    if (cumR >= peakR) {
      peakR = cumR;
      peakDate = t.date;
      peakIdx = i;
    } else {
      const durTrades = i - peakIdx;
      const durDays = Math.max(
        0,
        Math.round(
          (new Date(`${t.date}T12:00:00Z`).getTime() -
            new Date(`${peakDate}T12:00:00Z`).getTime()) /
            (24 * 60 * 60 * 1000)
        )
      );
      if (durTrades > maxDdDurTrades) maxDdDurTrades = durTrades;
      if (durDays > maxDdDurDays) maxDdDurDays = durDays;
    }

    const dd = peakR - cumR;
    if (dd > maxDd) {
      maxDd = dd;
      maxDdDate = t.date;
    }

    const winStart = Math.max(0, i - 19);
    let smaSum = 0;
    for (let j = winStart; j <= i; j++) smaSum += cumSeries[j];
    const sma20R = smaSum / (i - winStart + 1);

    series.push({
      index: i + 1,
      tradeId: t.id,
      date: t.date,
      instrument: t.instrument,
      tradeR: r,
      cumulativeR: Number(cumR.toFixed(2)),
      sma20R: Number(sma20R.toFixed(2)),
      drawdownR: Number((-dd).toFixed(2)),
      cumulativeDollars: Number(cumDollars.toFixed(2)),
      drawdownDollars: Number((cumDollars - peakDollars).toFixed(2)),
      tradeNetDollars: Number(nDollars.toFixed(2)),
    });
  }

  const expectancy = cumR / n;
  const profitFactor = lossR > 0 ? winR / lossR : winR;
  const winRate = (wins / n) * 100;
  const avgWin = wins > 0 ? winR / wins : 0;
  const avgLoss = losses > 0 ? lossR / losses : 0;
  const payoffRatio = avgLoss > 0 ? avgWin / avgLoss : avgWin;
  const recoveryFactor = maxDd > 0 ? cumR / maxDd : cumR > 0 ? cumR : 0;
  const currentStreak = curWin > 0 ? curWin : curLoss > 0 ? -curLoss : 0;
  const totalCosts = totalFinancing + totalCommission;
  const netDollars = grossDollars + totalCosts;
  const financingDragPct =
    grossDollars > 0 && totalCosts < 0
      ? (Math.abs(totalCosts) / grossDollars) * 100
      : 0;
  const avgMaeR = maeCount > 0 ? maeSum / maeCount : null;
  const avgMfeR = mfeCount > 0 ? mfeSum / mfeCount : null;
  const mfeCapturePct = captureCount > 0 ? captureSum / captureCount : null;

  // Compute dynamic period trend: trailing half minus prior half expectancy
  let expectancyDeltaR: number | null = null;
  if (n >= 6) {
    const mid = Math.floor(n / 2);
    const priorMean = returns.slice(0, mid).reduce((a, b) => a + b, 0) / mid;
    const recentMean = returns.slice(mid).reduce((a, b) => a + b, 0) / (n - mid);
    expectancyDeltaR = recentMean - priorMean;
  }

  const variance =
    n > 1
      ? returns.reduce((acc, v) => acc + Math.pow(v - expectancy, 2), 0) / (n - 1)
      : 0;
  const stdDevR = Math.sqrt(variance);
  const perTradeSharpe = stdDevR > 0 ? expectancy / stdDevR : 0;
  // Van Tharp SQN caps sqrt(N) at 100 trades to avoid sample-size inflation
  const sqn = stdDevR > 0 ? perTradeSharpe * Math.sqrt(Math.min(n, 100)) : 0;
  // True one-sample t-statistic (uncapped)
  const tStat = stdDevR > 0 && n > 1 ? expectancy / (stdDevR / Math.sqrt(n)) : 0;
  const pValue = n > 1 && stdDevR > 0 ? twoTailedPValue(tStat) : 1;

  return {
    system,
    n,
    wins,
    losses,
    winRate,
    winR,
    lossR,
    endR: Number(cumR.toFixed(2)),
    expectancy,
    expectancyDeltaR,
    profitFactor,
    avgWin,
    avgLoss,
    payoffRatio,
    sqn,
    perTradeSharpe,
    stdDevR,
    maxDrawdownR: maxDd,
    maxDrawdownDate: formatShortDate(maxDdDate),
    maxDrawdownDurationTrades: maxDdDurTrades,
    maxDrawdownDurationDays: maxDdDurDays,
    recoveryFactor,
    tStat,
    pValue,
    pValueLabel: n > 1 && stdDevR > 0 ? formatPValueLabel(pValue) : 'n/a',
    longestWinStreak: maxWinStreak,
    longestLossStreak: maxLossStreak,
    currentStreak,
    totalFinancing: Number(totalFinancing.toFixed(2)),
    totalCommission: Number(totalCommission.toFixed(2)),
    totalCosts: Number(totalCosts.toFixed(2)),
    grossDollars: Number(grossDollars.toFixed(2)),
    netDollars: Number(netDollars.toFixed(2)),
    netEndR: Number(netEndR.toFixed(2)),
    financingDragPct: Number(financingDragPct.toFixed(2)),
    avgMaeR: avgMaeR !== null ? Number(avgMaeR.toFixed(2)) : null,
    avgMfeR: avgMfeR !== null ? Number(avgMfeR.toFixed(2)) : null,
    mfeCapturePct: mfeCapturePct !== null ? Number(mfeCapturePct.toFixed(1)) : null,
    series,
  };
}

export function computeRHistogram(trades: TradeRecord[]): RHistogramBin[] {
  const closed = trades.filter((t) => t.status === 'CLOSED');
  const bins: Array<{ label: string; minR: number; maxR: number; isPositive: boolean }> = [
    { label: '≤ -1.5R', minR: -Infinity, maxR: -1.5, isPositive: false },
    { label: '-1.5..-1', minR: -1.5, maxR: -1.0, isPositive: false },
    { label: '-1..-0.5', minR: -1.0, maxR: -0.5, isPositive: false },
    { label: '-0.5..0', minR: -0.5, maxR: 0, isPositive: false },
    { label: '0..+0.5', minR: 0, maxR: 0.5, isPositive: true },
    { label: '+0.5..+1', minR: 0.5, maxR: 1.0, isPositive: true },
    { label: '+1..+1.5', minR: 1.0, maxR: 1.5, isPositive: true },
    { label: '+1.5..+2', minR: 1.5, maxR: 2.0, isPositive: true },
    { label: '+2..+2.5', minR: 2.0, maxR: 2.5, isPositive: true },
    { label: '+2.5..+3', minR: 2.5, maxR: 3.0, isPositive: true },
    { label: '> +3.0R', minR: 3.0, maxR: Infinity, isPositive: true },
  ];

  return bins.map((b) => {
    const count = closed.filter((t) =>
      b.minR === -Infinity
        ? t.rMultiple <= b.maxR
        : b.maxR === Infinity
          ? t.rMultiple > b.minR
          : t.rMultiple > b.minR && t.rMultiple <= b.maxR
    ).length;
    return { ...b, count };
  });
}

export function computeBucketStats<T extends string>(
  trades: TradeRecord[],
  keys: T[],
  selector: (t: TradeRecord) => T
): BucketStat<T>[] {
  const closed = trades.filter((t) => t.status === 'CLOSED');
  const total = closed.length || 1;
  return keys.map((key) => {
    const items = closed.filter((t) => selector(t) === key);
    const count = items.length;
    const wins = items.filter((t) => t.rMultiple >= 0).length;
    const totalR = items.reduce((acc, t) => acc + t.rMultiple, 0);
    return {
      key,
      count,
      pct: (count / total) * 100,
      winRate: count > 0 ? (wins / count) * 100 : 0,
      expectancy: count > 0 ? totalR / count : 0,
      totalR,
    };
  });
}

export function computeGradeBreakdown(trades: TradeRecord[]): BucketStat<TradeGrade>[] {
  return computeBucketStats<TradeGrade>(trades, ['A', 'B', 'C'], (t) => t.grade);
}

export function computeExitBreakdown(trades: TradeRecord[]): BucketStat<ExitReason>[] {
  return computeBucketStats<ExitReason>(trades, ['Planned', 'Signal', 'Negative'], (t) => t.exitReason);
}

export function computeStopHandlingBreakdown(trades: TradeRecord[]): BucketStat<StopHandling>[] {
  return computeBucketStats<StopHandling>(
    trades,
    ['Held Initial Stop', 'Moved to BE', 'Widened / Cut'],
    (t) => t.stopHandling
  );
}

export function computeSetupMatrix(trades: TradeRecord[], filterSystem: TradingSystem): SetupMatrixRow[] {
  const closed = trades.filter((t) => t.status === 'CLOSED');
  const setupIds = Object.keys(SETUP_DEFINITIONS) as SetupId[];

  const rows: SetupMatrixRow[] = setupIds
    .map((setupId) => {
      const def = SETUP_DEFINITIONS[setupId];
      if (filterSystem !== 'all' && def.system !== filterSystem) return null;

      const items = closed.filter((t) => t.setupId === setupId);
      const count = items.length;
      const wins = items.filter((t) => t.rMultiple >= 0).length;
      const winR = items.filter((t) => t.rMultiple >= 0).reduce((a, t) => a + t.rMultiple, 0);
      const lossR = items.filter((t) => t.rMultiple < 0).reduce((a, t) => a + Math.abs(t.rMultiple), 0);
      const totalR = winR - lossR;

      const gradeCounts: Record<TradeGrade, number> = { A: 0, B: 0, C: 0 };
      items.forEach((t) => {
        gradeCounts[t.grade] += 1;
      });
      let modalGrade: TradeGrade = 'A';
      if (gradeCounts.B > gradeCounts.A && gradeCounts.B >= gradeCounts.C) modalGrade = 'B';
      else if (gradeCounts.C > gradeCounts.A && gradeCounts.C > gradeCounts.B) modalGrade = 'C';

      return {
        setupId,
        name: def.name,
        description: def.description,
        system: def.system,
        systemLabel: def.systemLabel,
        count,
        winRate: count > 0 ? (wins / count) * 100 : 0,
        profitFactor: lossR > 0 ? winR / lossR : winR,
        expectancy: count > 0 ? totalR / count : 0,
        modalGrade,
        totalR,
      };
    })
    .filter((r): r is SetupMatrixRow => r !== null);

  return rows.sort((a, b) => b.expectancy - a.expectancy);
}

export interface SymbolBreakdownRow {
  instrument: InstrumentSymbol;
  count: number;
  winRate: number;
  expectancy: number;
  totalR: number;
  financing: number;
  commission: number;
  netDollars: number;
}

export function computeInstrumentBreakdown(
  trades: TradeRecord[],
  accountEquity: number,
  equityBasis: EquityBasis = 'compounding'
): SymbolBreakdownRow[] {
  const closed = trades.filter((t) => t.status === 'CLOSED');
  const seqMap = computeSequentialTradeMap(closed, accountEquity, equityBasis);
  const map = new Map<InstrumentSymbol, TradeRecord[]>();
  for (const t of closed) {
    const arr = map.get(t.instrument) || [];
    arr.push(t);
    map.set(t.instrument, arr);
  }
  const rows: SymbolBreakdownRow[] = [];
  map.forEach((items, instrument) => {
    const count = items.length;
    const wins = items.filter((t) => t.rMultiple >= 0).length;
    const totalR = items.reduce((a, t) => a + t.rMultiple, 0);
    const financing = items.reduce((a, t) => a + computeTradeFinancing(t), 0);
    const commission = items.reduce((a, t) => a + computeTradeCommission(t), 0);
    const netDollars = items.reduce(
      (a, t) => a + (seqMap.get(t.id)?.netDollars ?? computeTradeNetDollars(t, accountEquity)),
      0
    );
    rows.push({
      instrument,
      count,
      winRate: count > 0 ? (wins / count) * 100 : 0,
      expectancy: count > 0 ? totalR / count : 0,
      totalR,
      financing,
      commission,
      netDollars,
    });
  });
  return rows.sort((a, b) => b.totalR - a.totalR);
}

export interface DayOfWeekRow {
  dayIndex: number; // 0=Sun .. 6=Sat
  label: string;
  count: number;
  winRate: number;
  expectancy: number;
  totalR: number;
  netDollars: number;
}

export function computeDayOfWeekBreakdown(
  trades: TradeRecord[],
  accountEquity: number,
  equityBasis: EquityBasis = 'compounding'
): DayOfWeekRow[] {
  const closed = trades.filter((t) => t.status === 'CLOSED');
  const seqMap = computeSequentialTradeMap(closed, accountEquity, equityBasis);
  const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const order = [1, 2, 3, 4, 5, 0, 6];
  return order
    .map((dayIndex) => {
      const items = closed.filter(
        (t) => new Date(`${t.date}T12:00:00Z`).getUTCDay() === dayIndex
      );
      if (items.length === 0 && (dayIndex === 0 || dayIndex === 6)) return null;
      const count = items.length;
      const wins = items.filter((t) => t.rMultiple >= 0).length;
      const totalR = items.reduce((a, t) => a + t.rMultiple, 0);
      const netDollars = items.reduce(
        (a, t) => a + (seqMap.get(t.id)?.netDollars ?? computeTradeNetDollars(t, accountEquity)),
        0
      );
      return {
        dayIndex,
        label: labels[dayIndex],
        count,
        winRate: count > 0 ? (wins / count) * 100 : 0,
        expectancy: count > 0 ? totalR / count : 0,
        totalR,
        netDollars,
      };
    })
    .filter((r): r is DayOfWeekRow => r !== null);
}

export interface SessionBreakdownRow {
  session: TradingSession;
  windowLabel: string;
  count: number;
  winRate: number;
  expectancy: number;
  totalR: number;
  netDollars: number;
}

export function computeSessionBreakdown(
  trades: TradeRecord[],
  accountEquity: number,
  equityBasis: EquityBasis = 'compounding'
): SessionBreakdownRow[] {
  const closed = trades.filter((t) => t.status === 'CLOSED');
  const seqMap = computeSequentialTradeMap(closed, accountEquity, equityBasis);
  const defs: Array<{ session: TradingSession; windowLabel: string }> = [
    { session: 'Asian', windowLabel: '00:00–07:59 UTC' },
    { session: 'London', windowLabel: '08:00–12:59 UTC' },
    { session: 'New York', windowLabel: '13:00–23:59 UTC' },
  ];
  return defs.map(({ session, windowLabel }) => {
    const items = closed.filter((t) => getTradingSession(t.entryTime) === session);
    const count = items.length;
    const wins = items.filter((t) => t.rMultiple >= 0).length;
    const totalR = items.reduce((a, t) => a + t.rMultiple, 0);
    const netDollars = items.reduce(
      (a, t) => a + (seqMap.get(t.id)?.netDollars ?? computeTradeNetDollars(t, accountEquity)),
      0
    );
    return {
      session,
      windowLabel,
      count,
      winRate: count > 0 ? (wins / count) * 100 : 0,
      expectancy: count > 0 ? totalR / count : 0,
      totalR,
      netDollars,
    };
  });
}

export interface CalendarDayCell {
  isoDate: string;
  day: number;
  inMonth: boolean;
  count: number;
  totalR: number;
  netDollars: number;
  financing: number;
}

export function computeDailyCalendarData(
  trades: TradeRecord[],
  monthKey: string,
  accountEquity: number,
  equityBasis: EquityBasis = 'compounding'
): CalendarDayCell[] {
  const [yrStr, moStr] = monthKey.split('-');
  const yr = Number(yrStr);
  const mo = Number(moStr) - 1;
  const firstDay = new Date(Date.UTC(yr, mo, 1));
  const startDow = firstDay.getUTCDay(); // 0=Sun
  const leading = startDow === 0 ? 6 : startDow - 1; // Monday start
  const daysInMonth = new Date(Date.UTC(yr, mo + 1, 0)).getUTCDate();

  const seqMap = computeSequentialTradeMap(trades, accountEquity, equityBasis);

  const byDate = new Map<string, TradeRecord[]>();
  for (const t of trades) {
    if (t.status !== 'CLOSED') continue;
    const arr = byDate.get(t.date) || [];
    arr.push(t);
    byDate.set(t.date, arr);
  }

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < leading; i++) {
    cells.push({
      isoDate: '',
      day: 0,
      inMonth: false,
      count: 0,
      totalR: 0,
      netDollars: 0,
      financing: 0,
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${yrStr}-${moStr}-${String(d).padStart(2, '0')}`;
    const items = byDate.get(iso) || [];
    cells.push({
      isoDate: iso,
      day: d,
      inMonth: true,
      count: items.length,
      totalR: items.reduce((a, t) => a + t.rMultiple, 0),
      netDollars: items.reduce(
        (a, t) => a + (seqMap.get(t.id)?.netDollars ?? computeTradeNetDollars(t, accountEquity)),
        0
      ),
      financing: items.reduce((a, t) => a + computeTradeFinancing(t), 0),
    });
  }

  while (cells.length % 7 !== 0) {
    cells.push({
      isoDate: '',
      day: 0,
      inMonth: false,
      count: 0,
      totalR: 0,
      netDollars: 0,
      financing: 0,
    });
  }
  return cells;
}

// Purely derived Elder 2% / 6% Risk Envelope (configurable via AccountSettings)
export function computeRiskEnvelope(
  trades: TradeRecord[],
  tradeCapPct = 2.0,
  monthlyCapPct = 6.0
): RiskEnvelope {
  const openTrades = trades.filter((t) => t.status === 'OPEN');
  const activeOpenRiskPct = openTrades.reduce((acc, t) => acc + t.riskPercent, 0);

  // Determine the latest calendar month present in the ledger
  const fallbackMonth = new Date().toISOString().slice(0, 7);
  const latestMonth = trades.reduce(
    (m, t) => (t.date && t.date.slice(0, 7) > m ? t.date.slice(0, 7) : m),
    trades.length > 0 ? trades[0].date.slice(0, 7) : fallbackMonth
  );
  const monthLabel = formatMonthLabel(latestMonth);

  // Compute true peak-to-current equity drawdown % during the active month
  // (using each closed trade's realized R * its actual riskPercent)
  const monthClosed = trades
    .filter((t) => t.status === 'CLOSED' && t.date.startsWith(latestMonth))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.tradeNumber - b.tradeNumber);

  let cumPct = 0;
  let peakPct = 0;
  for (const t of monthClosed) {
    cumPct += t.rMultiple * t.riskPercent;
    if (cumPct > peakPct) peakPct = cumPct;
  }
  const monthlyRealizedDrawdownPct = Math.max(0, peakPct - cumPct);
  const totalEnvelopeUsedPct = monthlyRealizedDrawdownPct + activeOpenRiskPct;
  const breaches = trades.filter((t) => t.riskPercent > tradeCapPct).length;

  return {
    monthLabel,
    activeOpenRiskPct: Number(activeOpenRiskPct.toFixed(2)),
    monthlyRealizedDrawdownPct: Number(monthlyRealizedDrawdownPct.toFixed(2)),
    totalEnvelopeUsedPct: Number(totalEnvelopeUsedPct.toFixed(2)),
    monthlyCapPct,
    tradeCapPct,
    headroomPct: Number(Math.max(0, monthlyCapPct - totalEnvelopeUsedPct).toFixed(2)),
    utilizationPct: Number(
      monthlyCapPct > 0 ? Math.min(100, (totalEnvelopeUsedPct / monthlyCapPct) * 100).toFixed(1) : 0
    ),
    compliant: totalEnvelopeUsedPct <= monthlyCapPct && breaches === 0,
    tradeCapBreaches: breaches,
    openCount: openTrades.length,
  };
}

export interface PropFirmStatus {
  startingEquity: number;
  currentEquity: number;
  peakEquity: number;
  profitPct: number;
  profitTargetPct: number;
  targetProgressPct: number;
  latestDate: string;
  latestDayPnl: number;
  latestDayPnlPct: number;
  dailyLossUsedPct: number;
  dailyLossLimitPct: number;
  worstDayDate: string;
  worstDayPnl: number;
  worstDayLossPct: number;
  dailyBreachCount: number;
  tradingDaysCount: number;
  minTradingDays: number;
  bestDayDate: string;
  bestDayPnl: number;
  bestDaySharePct: number;
  consistencyRulePct: number;
  overallDdPct: number;
  maxDrawdownLimitPct: number;
  drawdownMode: DrawdownMode;
  compliantDaily: boolean;
  compliantOverall: boolean;
  compliantMinDays: boolean;
  compliantConsistency: boolean;
  targetReached: boolean;
}

export function computePropFirmStatus(
  trades: TradeRecord[],
  settings: AccountSettings
): PropFirmStatus {
  const closed = trades
    .filter((t) => t.status === 'CLOSED')
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.tradeNumber - b.tradeNumber);

  const startingEquity = Math.max(1, settings.accountEquity);
  const dailyLossLimitPct = settings.dailyLossLimitPct || 5;
  const maxDrawdownLimitPct = settings.maxDrawdownLimitPct || 10;
  const minTradingDays = Math.max(0, Math.round(settings.minTradingDays ?? 4));
  const consistencyRulePct = settings.consistencyRulePct > 0 ? settings.consistencyRulePct : 40;

  let eq = startingEquity;
  let peakEq = startingEquity;
  let maxStaticDdPct = 0;
  let maxTrailingDdPct = 0;
  const pnlByDate = new Map<string, number>();
  const startEqByDate = new Map<string, number>();

  for (const t of closed) {
    if (!startEqByDate.has(t.date)) {
      startEqByDate.set(t.date, Math.max(1, eq));
    }
    const basisEq = settings.equityBasis === 'compounding' ? Math.max(0, eq) : startingEquity;
    const net =
      t.rMultiple * basisEq * (t.riskPercent / 100) +
      computeTradeFinancing(t) +
      computeTradeCommission(t);
    eq = Math.max(0, eq + net);
    if (eq > peakEq) peakEq = eq;

    const staticDd = ((startingEquity - eq) / startingEquity) * 100;
    const trailingDd = peakEq > 0 ? ((peakEq - eq) / peakEq) * 100 : 0;
    if (staticDd > maxStaticDdPct) maxStaticDdPct = staticDd;
    if (trailingDd > maxTrailingDdPct) maxTrailingDdPct = trailingDd;

    pnlByDate.set(t.date, (pnlByDate.get(t.date) || 0) + net);
  }

  let worstDayDate = '—';
  let worstDayPnl = 0;
  let worstDayLossPct = 0;
  let dailyBreachCount = 0;
  let bestDayDate = '—';
  let bestDayPnl = 0;
  let totalPositiveDaysPnl = 0;

  pnlByDate.forEach((dayPnl, d) => {
    const startEq = startEqByDate.get(d) || startingEquity;
    if (dayPnl < 0) {
      const lossPct = (Math.abs(dayPnl) / startEq) * 100;
      if (lossPct > worstDayLossPct) {
        worstDayLossPct = lossPct;
        worstDayPnl = dayPnl;
        worstDayDate = d;
      }
      if (lossPct > dailyLossLimitPct) {
        dailyBreachCount += 1;
      }
    } else if (dayPnl > 0) {
      totalPositiveDaysPnl += dayPnl;
      if (dayPnl > bestDayPnl) {
        bestDayPnl = dayPnl;
        bestDayDate = d;
      }
    }
  });

  const tradingDaysCount = pnlByDate.size;
  const bestDaySharePct =
    totalPositiveDaysPnl > 0 && bestDayPnl > 0
      ? (bestDayPnl / totalPositiveDaysPnl) * 100
      : 0;

  const latestDate =
    closed.length > 0 ? closed[closed.length - 1].date : new Date().toISOString().slice(0, 10);
  const latestDayPnl = pnlByDate.get(latestDate) || 0;
  const dayStartEq = startEqByDate.get(latestDate) || Math.max(1, eq - latestDayPnl);
  const latestDayPnlPct = (latestDayPnl / dayStartEq) * 100;
  const dailyLossUsedPct = latestDayPnl < 0 ? Math.abs(latestDayPnlPct) : 0;

  const currentDdStatic = Math.max(0, ((startingEquity - eq) / startingEquity) * 100);
  const currentDdTrailing = peakEq > 0 ? Math.max(0, ((peakEq - eq) / peakEq) * 100) : 0;
  const overallDdPct =
    settings.drawdownMode === 'trailing'
      ? Math.max(currentDdTrailing, maxTrailingDdPct)
      : Math.max(currentDdStatic, maxStaticDdPct);

  const profitPct = ((eq - startingEquity) / startingEquity) * 100;
  const profitTargetPct = settings.profitTargetPct || 10;
  const targetProgressPct =
    profitTargetPct > 0 ? Math.max(0, Math.min(100, (profitPct / profitTargetPct) * 100)) : 0;

  return {
    startingEquity,
    currentEquity: Number(eq.toFixed(2)),
    peakEquity: Number(peakEq.toFixed(2)),
    profitPct: Number(profitPct.toFixed(2)),
    profitTargetPct,
    targetProgressPct: Number(targetProgressPct.toFixed(1)),
    latestDate,
    latestDayPnl: Number(latestDayPnl.toFixed(2)),
    latestDayPnlPct: Number(latestDayPnlPct.toFixed(2)),
    dailyLossUsedPct: Number(dailyLossUsedPct.toFixed(2)),
    dailyLossLimitPct,
    worstDayDate,
    worstDayPnl: Number(worstDayPnl.toFixed(2)),
    worstDayLossPct: Number(worstDayLossPct.toFixed(2)),
    dailyBreachCount,
    tradingDaysCount,
    minTradingDays,
    bestDayDate,
    bestDayPnl: Number(bestDayPnl.toFixed(2)),
    bestDaySharePct: Number(bestDaySharePct.toFixed(1)),
    consistencyRulePct,
    overallDdPct: Number(overallDdPct.toFixed(2)),
    maxDrawdownLimitPct,
    drawdownMode: settings.drawdownMode || 'static',
    compliantDaily: dailyLossUsedPct <= dailyLossLimitPct && dailyBreachCount === 0,
    compliantOverall: overallDdPct <= maxDrawdownLimitPct,
    compliantMinDays: tradingDaysCount >= minTradingDays,
    compliantConsistency: tradingDaysCount === 0 || bestDaySharePct <= consistencyRulePct,
    targetReached: profitPct >= profitTargetPct,
  };
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate || isoDate.length < 10) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const [, mm, dd] = isoDate.split('-');
  const mIdx = Number(mm) - 1;
  return `${months[mIdx] || mm} ${dd}`;
}

export function formatSignedR(val: number, decimals = 2): string {
  const prefix = val >= 0 ? '+' : '';
  return `${prefix}${val.toFixed(decimals)}R`;
}

export function exportJsonFile(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface ImportedBackup {
  trades?: TradeRecord[];
  diaryEntries?: DiaryEntry[];
  settings?: Partial<AccountSettings>;
  accounts?: PropAccount[];
  customInstruments?: InstrumentSpec[];
  cashFlows?: CashFlowRecord[];
  watchlist?: WatchlistItem[];
  lifeIndex?: LifeIndexEntry[];
  goals?: Record<string, JournalGoals>;
  dailyReviews?: DailyReviewEntry[];
  weeklyReviews?: WeeklyReviewEntry[];
  missedTrades?: MissedTradeRecord[];
  screenshots?: Array<{
    id: string;
    ownerKey: string;
    label: string;
    dataUrl: string;
    createdAt: string;
  }>;
}

export function parseImportedBackup(rawText: string): ImportedBackup {
  const parsed: unknown = JSON.parse(rawText);
  if (Array.isArray(parsed)) {
    const validTrades = parsed.filter(isLikelyTradeRecord);
    if (validTrades.length === 0) {
      throw new Error('JSON array does not contain valid Meridian Ledger trade records.');
    }
    return { trades: validTrades };
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const trades = Array.isArray(obj.trades) ? obj.trades.filter(isLikelyTradeRecord) : undefined;
    const diaryEntries = Array.isArray(obj.diaryEntries)
      ? obj.diaryEntries.filter(isLikelyDiaryEntry)
      : undefined;
    const settings =
      obj.settings && typeof obj.settings === 'object'
        ? (obj.settings as Partial<AccountSettings>)
        : undefined;
    const accounts = Array.isArray(obj.accounts)
      ? (obj.accounts.filter(
          (a): a is PropAccount =>
            Boolean(a && typeof a === 'object' && typeof (a as PropAccount).id === 'string' && typeof (a as PropAccount).name === 'string')
        ))
      : undefined;
    const customInstruments = Array.isArray(obj.customInstruments)
      ? (obj.customInstruments.filter(
          (i): i is InstrumentSpec =>
            Boolean(i && typeof i === 'object' && typeof (i as InstrumentSpec).symbol === 'string' && typeof (i as InstrumentSpec).pointValue === 'number' && (i as InstrumentSpec).pointValue > 0)
        ))
      : undefined;
    const cashFlows = Array.isArray(obj.cashFlows)
      ? obj.cashFlows.filter(
          (c): c is CashFlowRecord =>
            Boolean(
              c &&
                typeof c === 'object' &&
                typeof (c as CashFlowRecord).id === 'string' &&
                typeof (c as CashFlowRecord).date === 'string' &&
                typeof (c as CashFlowRecord).amount === 'number' &&
                (c as CashFlowRecord).amount > 0 &&
                ((c as CashFlowRecord).type === 'Deposit' ||
                  (c as CashFlowRecord).type === 'Bonus' ||
                  (c as CashFlowRecord).type === 'Withdrawal' ||
                  (c as CashFlowRecord).type === 'Payout')
            )
        )
      : undefined;
    const watchlist = Array.isArray(obj.watchlist)
      ? obj.watchlist.filter(
          (w): w is WatchlistItem =>
            Boolean(
              w &&
                typeof w === 'object' &&
                typeof (w as WatchlistItem).id === 'string' &&
                typeof (w as WatchlistItem).pair === 'string'
            )
        )
      : undefined;
    const lifeIndex = Array.isArray(obj.lifeIndex)
      ? obj.lifeIndex.filter(
          (e): e is LifeIndexEntry =>
            Boolean(
              e &&
                typeof e === 'object' &&
                typeof (e as LifeIndexEntry).id === 'string' &&
                typeof (e as LifeIndexEntry).date === 'string' &&
                typeof (e as LifeIndexEntry).total === 'number'
            )
        )
      : undefined;
    let goals: Record<string, JournalGoals> | undefined;
    if (obj.goals && typeof obj.goals === 'object' && !Array.isArray(obj.goals)) {
      const cleaned: Record<string, JournalGoals> = {};
      for (const [k, v] of Object.entries(obj.goals as Record<string, unknown>)) {
        if (v && typeof v === 'object') {
          const g = v as Partial<JournalGoals>;
          cleaned[k] = {
            accountId: typeof g.accountId === 'string' && g.accountId ? g.accountId : k,
            weeklyRTarget: typeof g.weeklyRTarget === 'number' ? g.weeklyRTarget : 3,
            monthlyRTarget: typeof g.monthlyRTarget === 'number' ? g.monthlyRTarget : 10,
            maxTradesPerWeek: typeof g.maxTradesPerWeek === 'number' ? g.maxTradesPerWeek : 8,
            targetWinRatePct: typeof g.targetWinRatePct === 'number' ? g.targetWinRatePct : 48,
            complianceTargetPct: typeof g.complianceTargetPct === 'number' ? g.complianceTargetPct : 90,
            focusNote: typeof g.focusNote === 'string' ? g.focusNote : '',
            updatedAt: typeof g.updatedAt === 'string' ? g.updatedAt : undefined,
          };
        }
      }
      if (Object.keys(cleaned).length > 0) goals = cleaned;
    }
    const dailyReviews = Array.isArray(obj.dailyReviews)
      ? obj.dailyReviews.filter(
          (r): r is DailyReviewEntry =>
            Boolean(
              r &&
                typeof r === 'object' &&
                typeof (r as DailyReviewEntry).id === 'string' &&
                typeof (r as DailyReviewEntry).date === 'string'
            )
        )
      : undefined;
    const weeklyReviews = Array.isArray(obj.weeklyReviews)
      ? obj.weeklyReviews.filter(
          (r): r is WeeklyReviewEntry =>
            Boolean(
              r &&
                typeof r === 'object' &&
                typeof (r as WeeklyReviewEntry).id === 'string' &&
                typeof (r as WeeklyReviewEntry).weekStart === 'string'
            )
        )
      : undefined;
    const missedTrades = Array.isArray(obj.missedTrades)
      ? obj.missedTrades.filter(
          (m): m is MissedTradeRecord =>
            Boolean(
              m &&
                typeof m === 'object' &&
                typeof (m as MissedTradeRecord).id === 'string' &&
                typeof (m as MissedTradeRecord).date === 'string' &&
                typeof (m as MissedTradeRecord).instrument === 'string'
            )
        )
      : undefined;
    const screenshots = Array.isArray(obj.screenshots)
      ? obj.screenshots.filter(
          (s): s is NonNullable<ImportedBackup['screenshots']>[number] =>
            Boolean(
              s &&
                typeof s === 'object' &&
                typeof (s as { id?: unknown }).id === 'string' &&
                typeof (s as { ownerKey?: unknown }).ownerKey === 'string' &&
                typeof (s as { dataUrl?: unknown }).dataUrl === 'string' &&
                (s as { dataUrl: string }).dataUrl.startsWith('data:image/')
            )
        )
      : undefined;
    if (
      (!trades || trades.length === 0) &&
      (!diaryEntries || diaryEntries.length === 0) &&
      (!dailyReviews || dailyReviews.length === 0) &&
      (!weeklyReviews || weeklyReviews.length === 0) &&
      (!missedTrades || missedTrades.length === 0)
    ) {
      throw new Error('Backup JSON must include valid trades, diary entries, reviews, or missed trades.');
    }
    return {
      trades: trades && trades.length > 0 ? trades : undefined,
      diaryEntries: diaryEntries && diaryEntries.length > 0 ? diaryEntries : undefined,
      settings,
      accounts: accounts && accounts.length > 0 ? accounts : undefined,
      customInstruments: customInstruments && customInstruments.length > 0 ? customInstruments : undefined,
      cashFlows: cashFlows && cashFlows.length > 0 ? cashFlows : undefined,
      watchlist: watchlist && watchlist.length > 0 ? watchlist : undefined,
      lifeIndex: lifeIndex && lifeIndex.length > 0 ? lifeIndex : undefined,
      goals,
      dailyReviews: dailyReviews && dailyReviews.length > 0 ? dailyReviews : undefined,
      weeklyReviews: weeklyReviews && weeklyReviews.length > 0 ? weeklyReviews : undefined,
      missedTrades: missedTrades && missedTrades.length > 0 ? missedTrades : undefined,
      screenshots: screenshots && screenshots.length > 0 ? screenshots : undefined,
    };
  }
  throw new Error('Unrecognized backup JSON format.');
}

function isLikelyTradeRecord(item: unknown): item is TradeRecord {
  if (!item || typeof item !== 'object') return false;
  const r = item as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.date === 'string' &&
    typeof r.instrument === 'string' &&
    typeof r.setupId === 'string' &&
    r.setupId in SETUP_DEFINITIONS &&
    typeof r.rMultiple === 'number' &&
    !Number.isNaN(r.rMultiple)
  );
}

function isLikelyDiaryEntry(item: unknown): item is DiaryEntry {
  if (!item || typeof item !== 'object') return false;
  const d = item as Record<string, unknown>;
  return (
    typeof d.id === 'string' &&
    typeof d.date === 'string' &&
    typeof d.title === 'string' &&
    typeof d.body === 'string'
  );
}

export function parseCsvText(rawText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < rawText.length; i++) {
    const ch = rawText[i];
    const next = rawText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      if (ch === '\r') i += 1;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

export type CsvBrokerPreset = 'auto' | 'meridian' | 'legacy-journal' | 'mt4-mt5' | 'ibkr' | 'ctrader';

export interface CsvColumnMapping {
  date: number;
  entryTime: number;
  instrument: number;
  direction: number;
  system: number;
  setup: number;
  entryPrice: number;
  stopPrice: number;
  exitPrice: number;
  targetPrice: number;
  positionSize: number;
  rMultiple: number;
  riskPercent: number;
  maeR: number;
  mfeR: number;
  overnightFinancing: number;
  commission: number;
  nightsHeld: number;
  grade: number;
  exitReason: number;
  stopHandling: number;
  status: number;
  impulseColor: number;
  notes: number;
}

export interface CsvImportQualitySummary {
  totalRows: number;
  legacyDetected: boolean;
  unitNormalizedCount: number;
  sanitizedUrlCount: number;
  rejectedUrlCount: number;
  missingNumericCount: number;
  longNotesCount: number;
  chartLinkCount: number;
  imageLinkCount: number;
  openTradeCount: number;
  metaFieldsCaptured: number;
}

const LEGACY_HEADER_SIGNATURES = [
  'rhtype',
  'entryquality',
  'tradingsystem',
  'charthigher',
  'watchtimeframes',
  'emopre',
  'emopost',
  'elderstrategy',
  'lifeindextotal',
  'stophandling',
];

export function isLegacyJournalCsvHeaders(headers: string[]): boolean {
  const norm = new Set(headers.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, '')));
  let hits = 0;
  for (const sig of LEGACY_HEADER_SIGNATURES) {
    if (norm.has(sig)) hits += 1;
  }
  return hits >= 3;
}

export function detectCsvMapping(
  headers: string[],
  preset: CsvBrokerPreset = 'auto'
): CsvColumnMapping {
  const lower = headers.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const findExactOrSub = (patterns: string[]) => {
    const exact = lower.findIndex((h) => patterns.some((p) => h === p));
    if (exact >= 0) return exact;
    return lower.findIndex((h) => patterns.some((p) => h.includes(p)));
  };

  const effectivePreset: CsvBrokerPreset =
    preset === 'auto' && isLegacyJournalCsvHeaders(headers) ? 'legacy-journal' : preset;

  if (effectivePreset === 'legacy-journal') {
    return {
      date: findExactOrSub(['date']),
      entryTime: findExactOrSub(['entrytimeutc', 'entrytime']),
      instrument: findExactOrSub(['pair', 'instrument', 'symbol']),
      direction: findExactOrSub(['direction', 'side']),
      system: findExactOrSub(['tradingsystem', 'system']),
      setup: findExactOrSub(['rhtype', 'elderstrategy', 'entrytype', 'setup']),
      entryPrice: findExactOrSub(['entry', 'entryprice']),
      stopPrice: findExactOrSub(['sl', 'stoploss', 'stop']),
      exitPrice: findExactOrSub(['exitprice', 'exit']),
      targetPrice: findExactOrSub(['tp', 'takeprofit', 'target']),
      positionSize: findExactOrSub(['positionsize', 'size', 'lots']),
      rMultiple: findExactOrSub(['result', 'realizedr', 'rmultiple']),
      riskPercent: findExactOrSub(['riskpct', 'riskpercent', 'risk']),
      maeR: findExactOrSub(['maer', 'mae']),
      mfeR: findExactOrSub(['mfer', 'mfe']),
      overnightFinancing: findExactOrSub(['overnightfin', 'overnightfinancing', 'swap']),
      commission: findExactOrSub(['commission', 'comm', 'fee']),
      nightsHeld: findExactOrSub(['nightsheld', 'nights']),
      grade: findExactOrSub(['entryquality', 'grade']),
      exitReason: findExactOrSub(['exitreason']),
      stopHandling: findExactOrSub(['stophandling']),
      status: findExactOrSub(['status']),
      impulseColor: findExactOrSub(['weeklyimpulse', 'dailyimpulse', 'impulsesystem', 'impulse']),
      notes: findExactOrSub(['notes', 'note']),
    };
  }

  if (effectivePreset === 'mt4-mt5') {
    return {
      date: findExactOrSub(['closetime', 'opentime', 'time', 'date']),
      entryTime: -1,
      instrument: findExactOrSub(['symbol', 'item', 'instrument']),
      direction: findExactOrSub(['type', 'cmd', 'direction', 'side']),
      system: -1,
      setup: -1,
      entryPrice: findExactOrSub(['openprice', 'price', 'entry']),
      stopPrice: findExactOrSub(['sl', 'stoploss', 'stop']),
      exitPrice: findExactOrSub(['closeprice', 'exitprice', 'exit']),
      targetPrice: findExactOrSub(['tp', 'takeprofit', 'target']),
      positionSize: findExactOrSub(['volume', 'lots', 'size', 'qty']),
      rMultiple: findExactOrSub(['realizedr', 'rmultiple', 'rmult']),
      riskPercent: findExactOrSub(['riskpct', 'riskpercent', 'risk']),
      maeR: findExactOrSub(['maer', 'mae', 'maxadverse']),
      mfeR: findExactOrSub(['mfer', 'mfe', 'maxfavorable']),
      overnightFinancing: findExactOrSub(['swap', 'swaps', 'rollover', 'financing']),
      commission: findExactOrSub(['commission', 'commissions', 'fee', 'fees']),
      nightsHeld: findExactOrSub(['nightsheld', 'nights', 'daysheld']),
      grade: -1,
      exitReason: -1,
      stopHandling: -1,
      status: -1,
      impulseColor: -1,
      notes: findExactOrSub(['comment', 'comments', 'notes', 'note']),
    };
  }

  if (effectivePreset === 'ibkr') {
    return {
      date: findExactOrSub(['datetime', 'tradedate', 'date', 'closetime']),
      entryTime: -1,
      instrument: findExactOrSub(['symbol', 'underlyingsymbol', 'ticker']),
      direction: findExactOrSub(['buysell', 'action', 'side', 'openclose']),
      system: -1,
      setup: -1,
      entryPrice: findExactOrSub(['tprice', 'tradeprice', 'avgprice', 'entryprice', 'entry']),
      stopPrice: findExactOrSub(['stopprice', 'stop', 'sl']),
      exitPrice: findExactOrSub(['cprice', 'closeprice', 'exitprice', 'exit']),
      targetPrice: findExactOrSub(['targetprice', 'target', 'tp']),
      positionSize: findExactOrSub(['quantity', 'qty', 'shares', 'size']),
      rMultiple: findExactOrSub(['realizedr', 'rmultiple', 'rmult']),
      riskPercent: findExactOrSub(['riskpct', 'riskpercent', 'risk']),
      maeR: findExactOrSub(['maer', 'mae']),
      mfeR: findExactOrSub(['mfer', 'mfe']),
      overnightFinancing: findExactOrSub(['financing', 'interest', 'swap']),
      commission: findExactOrSub(['commfee', 'ibcommission', 'commission', 'fee']),
      nightsHeld: findExactOrSub(['nightsheld', 'nights', 'daysheld']),
      grade: -1,
      exitReason: -1,
      stopHandling: -1,
      status: -1,
      impulseColor: -1,
      notes: findExactOrSub(['notescodes', 'notes', 'description', 'code']),
    };
  }

  if (effectivePreset === 'ctrader') {
    return {
      date: findExactOrSub(['closingtimeutc', 'openingtimeutc', 'closingtime', 'openingtime', 'date']),
      entryTime: -1,
      instrument: findExactOrSub(['symbol', 'instrument', 'pair']),
      direction: findExactOrSub(['openingdirection', 'direction', 'side', 'type']),
      system: -1,
      setup: -1,
      entryPrice: findExactOrSub(['entryprice', 'openprice', 'entry']),
      stopPrice: findExactOrSub(['stoploss', 'sl', 'stop']),
      exitPrice: findExactOrSub(['closingprice', 'closeprice', 'exitprice', 'exit']),
      targetPrice: findExactOrSub(['takeprofit', 'tp', 'target']),
      positionSize: findExactOrSub(['closingquantity', 'volume', 'quantity', 'lots']),
      rMultiple: findExactOrSub(['realizedr', 'rmultiple']),
      riskPercent: findExactOrSub(['riskpct', 'risk']),
      maeR: findExactOrSub(['maer', 'mae']),
      mfeR: findExactOrSub(['mfer', 'mfe']),
      overnightFinancing: findExactOrSub(['swap', 'overnight']),
      commission: findExactOrSub(['commission', 'comm', 'fee']),
      nightsHeld: findExactOrSub(['nightsheld', 'nights']),
      grade: -1,
      exitReason: -1,
      stopHandling: -1,
      status: -1,
      impulseColor: -1,
      notes: findExactOrSub(['label', 'comment', 'notes']),
    };
  }

  if (effectivePreset === 'meridian') {
    return {
      date: findExactOrSub(['date']),
      entryTime: findExactOrSub(['entrytimeutc', 'entrytime']),
      instrument: findExactOrSub(['instrument', 'rawsymbol']),
      direction: findExactOrSub(['direction']),
      system: findExactOrSub(['system']),
      setup: findExactOrSub(['setup']),
      entryPrice: findExactOrSub(['entry']),
      stopPrice: findExactOrSub(['stop']),
      exitPrice: findExactOrSub(['exit']),
      targetPrice: findExactOrSub(['target']),
      positionSize: findExactOrSub(['positionsize']),
      rMultiple: findExactOrSub(['realizedr', 'netr']),
      riskPercent: findExactOrSub(['risk']),
      maeR: findExactOrSub(['maer', 'mae']),
      mfeR: findExactOrSub(['mfer', 'mfe']),
      overnightFinancing: findExactOrSub(['overnightfinancing', 'financing']),
      commission: findExactOrSub(['commission']),
      nightsHeld: findExactOrSub(['nightsheld']),
      grade: findExactOrSub(['grade']),
      exitReason: findExactOrSub(['exitreason']),
      stopHandling: findExactOrSub(['stophandling']),
      status: findExactOrSub(['status']),
      impulseColor: findExactOrSub(['impulse', 'impulsecolor']),
      notes: findExactOrSub(['notes']),
    };
  }

  return {
    date: findExactOrSub(['date', 'opentime', 'closetime', 'time', 'executed']),
    entryTime: findExactOrSub(['entrytimeutc', 'entrytime']),
    instrument: findExactOrSub(['instrument', 'symbol', 'ticker', 'product', 'asset', 'pair']),
    direction: findExactOrSub(['direction', 'side', 'action', 'buysell', 'type']),
    system: findExactOrSub(['system', 'methodology']),
    setup: findExactOrSub(['setup', 'pattern', 'strategy']),
    entryPrice: findExactOrSub(['entry', 'openprice', 'entryprice', 'avgprice', 'open']),
    stopPrice: findExactOrSub(['stop', 'sl', 'stoploss', 'stopprice']),
    exitPrice: findExactOrSub(['exit', 'closeprice', 'exitprice', 'close']),
    targetPrice: findExactOrSub(['target', 'tp', 'takeprofit', 'targetprice']),
    positionSize: findExactOrSub(['positionsize', 'size', 'qty', 'quantity', 'lots', 'contracts', 'shares', 'volume', 'amount']),
    rMultiple: findExactOrSub(['realizedr', 'rmultiple', 'rresult', 'rmult']),
    riskPercent: findExactOrSub(['riskpct', 'riskpercent', 'risk']),
    maeR: findExactOrSub(['maer', 'mae', 'maxadverse', 'maxheat']),
    mfeR: findExactOrSub(['mfer', 'mfe', 'maxfavorable', 'peakgain']),
    overnightFinancing: findExactOrSub(['overnightfinancing', 'financing', 'swap', 'rollover', 'overnight', 'carry']),
    commission: findExactOrSub(['commission', 'comm', 'fee', 'fees', 'spreadcost', 'brokerage']),
    nightsHeld: findExactOrSub(['nightsheld', 'nights', 'rollovers', 'daysheld']),
    grade: findExactOrSub(['grade', 'quality']),
    exitReason: findExactOrSub(['exitreason']),
    stopHandling: findExactOrSub(['stophandling']),
    status: findExactOrSub(['status']),
    impulseColor: findExactOrSub(['impulse', 'impulsecolor']),
    notes: findExactOrSub(['notes', 'note', 'comment', 'memo', 'description']),
  };
}

const SYMBOL_ALIAS_GROUPS: Array<{ symbol: InstrumentSymbol; exact: string[]; contains: string[] }> = [
  { symbol: 'EURUSD', exact: ['EURUSD', 'EURUSDM', 'EURUSDR', '6E'], contains: ['EURUSD'] },
  { symbol: 'GBPUSD', exact: ['GBPUSD', 'GBPUSDM', 'GBPUSDR', '6B'], contains: ['GBPUSD'] },
  { symbol: 'USDJPY', exact: ['USDJPY', 'USDJPYM', 'USDJPYR', '6J'], contains: ['USDJPY'] },
  { symbol: 'GBPJPY', exact: ['GBPJPY', 'GBPJPYM', 'GBPJPYR'], contains: ['GBPJPY'] },
  { symbol: 'USDCHF', exact: ['USDCHF', 'USDCHFM', 'USDCHFR', '6S'], contains: ['USDCHF'] },
  { symbol: 'USDCAD', exact: ['USDCAD', 'USDCADM', 'USDCADR', '6C'], contains: ['USDCAD'] },
  { symbol: 'NZDUSD', exact: ['NZDUSD', 'NZDUSDM', 'NZDUSDR', '6N'], contains: ['NZDUSD'] },
  { symbol: 'AUDNZD', exact: ['AUDNZD', 'AUDNZDM', 'AUDNZDR'], contains: ['AUDNZD'] },
  { symbol: 'GER40', exact: ['GER40', 'DE40', 'DE30', 'GER30', 'DAX', 'DAX40', 'FDAX', 'GDAXI'], contains: ['GER40', 'GER30', 'DAX40', 'DE40'] },
  { symbol: 'US30', exact: ['US30', 'DJ30', 'DJI', 'WS30', 'DOW', 'DOW30', 'YM', 'MYM'], contains: ['US30', 'DJ30', 'WS30', 'WALLST'] },
  { symbol: 'UK100', exact: ['UK100', 'FTSE', 'FTSE100', 'GB100'], contains: ['UK100', 'FTSE'] },
  { symbol: 'XAGUSD', exact: ['XAGUSD', 'XAG', 'SILVER', 'SI', 'SIL'], contains: ['XAGUSD', 'SILVER'] },
  { symbol: 'BTCUSD', exact: ['BTCUSD', 'BTCUSDT', 'XBTUSD', 'BTC', 'MBT'], contains: ['BTCUSD', 'BTCUSDT', 'XBTUSD'] },
  { symbol: 'NQ', exact: ['NQ', 'MNQ', 'NDX', 'NAS100', 'US100', 'USTECH', 'USTEC', 'NASDAQ', 'NASDAQ100', 'NQ1'], contains: ['NASDAQ', 'NAS100', 'USTECH', 'USTEC', 'US100', 'NDX100'] },
  { symbol: 'ES', exact: ['ES', 'MES', 'SPX', 'SPX500', 'SP500', 'US500', 'SP5', 'ES1'], contains: ['SPX500', 'SP500', 'US500'] },
  { symbol: 'CL', exact: ['CL', 'MCL', 'WTI', 'USOIL', 'UKOIL', 'CRUDE', 'OIL', 'BRENT'], contains: ['WTI', 'USOIL', 'UKOIL', 'CRUDE', 'BRENT'] },
  { symbol: 'GC', exact: ['GC', 'MGC', 'XAUUSD', 'XAU', 'GOLD'], contains: ['XAUUSD', 'GOLD'] },
  { symbol: 'AAPL', exact: ['AAPL', 'APPLE'], contains: ['APPLE'] },
  { symbol: 'NVDA', exact: ['NVDA', 'NVIDIA'], contains: ['NVIDIA'] },
  { symbol: 'MSFT', exact: ['MSFT', 'MICROSOFT'], contains: ['MICROSOFT'] },
];

export function normalizeSymbol(
  raw: string,
  customInstruments: InstrumentSpec[] = []
): { symbol: InstrumentSymbol; matched: boolean } {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean) return { symbol: 'ES', matched: false };

  // Strip common trailing broker suffixes like .PRO, _CFD, +
  const rawBase = raw
    .toUpperCase()
    .split(/[./\s_-]/)[0]
    .replace(/[^A-Z0-9]/g, '');

  // Check user-defined custom instruments first (exact, then base, then longer substring)
  for (const inst of customInstruments) {
    const key = inst.symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (key && (clean === key || rawBase === key)) {
      return { symbol: inst.symbol.toUpperCase(), matched: true };
    }
  }
  for (const inst of customInstruments) {
    const key = inst.symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (key.length >= 3 && clean.includes(key)) {
      return { symbol: inst.symbol.toUpperCase(), matched: true };
    }
  }

  // Exact symbol/alias match (prevents ES matching TESLA or CL matching ECL)
  for (const group of SYMBOL_ALIAS_GROUPS) {
    if (group.exact.includes(clean) || (rawBase && group.exact.includes(rawBase))) {
      return { symbol: group.symbol, matched: true };
    }
  }

  // Safe contract-month futures prefix match (e.g. NQZ26, MNQH27, ESH26, CLF27, GCG27)
  if (/^(MNQ|NQ)[FGHJKMNQUVXZ]\d{1,2}$/.test(clean)) return { symbol: 'NQ', matched: true };
  if (/^(MES|ES)[FGHJKMNQUVXZ]\d{1,2}$/.test(clean)) return { symbol: 'ES', matched: true };
  if (/^(MCL|CL)[FGHJKMNQUVXZ]\d{1,2}$/.test(clean)) return { symbol: 'CL', matched: true };
  if (/^(MGC|GC)[FGHJKMNQUVXZ]\d{1,2}$/.test(clean)) return { symbol: 'GC', matched: true };

  // Unambiguous multi-char substring fallback
  for (const group of SYMBOL_ALIAS_GROUPS) {
    if (group.contains.some((token) => clean.includes(token))) {
      return { symbol: group.symbol, matched: true };
    }
  }

  return { symbol: 'ES', matched: false };
}

export function detectUnmappedSymbols(
  dataRows: string[][],
  symbolCol: number,
  customInstruments: InstrumentSpec[] = []
): string[] {
  if (symbolCol < 0) return [];
  const unknown = new Set<string>();
  for (const row of dataRows) {
    const raw = (row[symbolCol] || '').trim();
    if (!raw) continue;
    const { matched } = normalizeSymbol(raw, customInstruments);
    if (!matched) unknown.add(raw);
  }
  return Array.from(unknown);
}

export function findDuplicateCsvRows(
  candidates: TradeRecord[],
  existingTrades: TradeRecord[]
): Set<number> {
  const dupes = new Set<number>();
  const signature = (date: string, inst: string, dir: string, entry: number) =>
    `${date}|${inst}|${dir}|${entry.toFixed(4)}`;

  const existingSigs = new Set<string>();
  for (const t of existingTrades) {
    existingSigs.add(signature(t.date, t.instrument, t.direction, t.entryPrice));
  }

  const seenInBatch = new Set<string>();
  candidates.forEach((c, idx) => {
    const sig = signature(c.date, c.instrument, c.direction, c.entryPrice);
    if (existingSigs.has(sig) || seenInBatch.has(sig)) {
      dupes.add(idx);
    }
    seenInBatch.add(sig);
  });
  return dupes;
}

function normalizeIsoDate(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const d = new Date(trimmed);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function parseNum(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const cleaned = raw.replace(/[$,£€\s%]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

const CHART_COLUMN_LABELS: Record<string, string> = {
  charthigher: 'Higher TF',
  chartintermediate: 'Intermediate TF',
  chartentry: 'Entry TF',
  chartexit: 'Exit Chart',
  chartweekly: 'Weekly',
  chartdaily: 'Daily',
  charturl: 'Chart URL',
  chartpost: 'Post-Trade',
};

const KNOWN_NON_CHART_HOSTS = ['cnn.com', 'bbc.com', 'bbc.co.uk', 'example.com', 'localhost'];

const DIRECT_IMAGE_URL_RE = /\.(png|jpe?g|webp|gif|bmp)(\?|$)/i;

function isDirectImageUrl(url: string): boolean {
  return DIRECT_IMAGE_URL_RE.test(url) || /\/storage\/v1\/object\/public\//i.test(url);
}

export function sanitizeChartUrl(
  raw: string
): { url: string | null; status: 'empty' | 'ok' | 'sanitized' | 'rejected' } {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { url: null, status: 'empty' };

  // Must contain an http(s) scheme; comments or pasted essays are rejected cleanly
  if (!/https?:\/\//i.test(trimmed)) return { url: null, status: 'rejected' };

  // Recover doubled TradingView snapshot URLs (e.g. "https://www.tradingviewhttps://www.tradingview.com/x/PV8M2Ob0/.com/...")
  const tvMatch = trimmed.match(/https?:\/\/(?:www\.)?tradingview\.com\/x\/[A-Za-z0-9]+\/?/i);
  const hadDoubleScheme = (trimmed.match(/https?:\/\//gi) || []).length > 1 || /httphttps?:\/\//i.test(trimmed) || /tradingviewhttps?:\/\//i.test(trimmed);
  let candidate = trimmed;
  let sanitized = false;
  if (hadDoubleScheme && tvMatch) {
    candidate = tvMatch[0];
    sanitized = true;
  } else if (hadDoubleScheme) {
    const lastHttps = Math.max(trimmed.lastIndexOf('https://'), trimmed.lastIndexOf('http://'));
    if (lastHttps >= 0) {
      candidate = trimmed.slice(lastHttps).split(/\s/)[0];
      sanitized = true;
    }
  }

  if (/\s/.test(candidate)) return { url: null, status: 'rejected' };

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { url: null, status: 'rejected' };
    }
    const host = parsed.hostname.toLowerCase();
    if (!host.includes('.')) return { url: null, status: 'rejected' };
    if (KNOWN_NON_CHART_HOSTS.some((bad) => host === bad || host.endsWith(`.${bad}`))) {
      return { url: null, status: 'rejected' };
    }
    return { url: parsed.toString(), status: sanitized ? 'sanitized' : 'ok' };
  } catch {
    return { url: null, status: 'rejected' };
  }
}

function normalizeLegacyTags(raw: string): string[] {
  if (!raw) return [];
  const parts = raw
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    // Normalize casing (#TTE and #tte both become #tte) while preserving spacing inside multi-word tags
    const withHash = part.startsWith('#') ? part : `#${part}`;
    const normalized = `#${withHash.slice(1).trim().toLowerCase()}`;
    if (normalized.length > 1 && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
}

function mapLegacySetupId(
  rhType: string,
  entryType: string,
  elderStrategy: string,
  tradingSystem: string
): SetupId {
  const combined = `${rhType} ${entryType} ${elderStrategy}`.toLowerCase();
  if (elderStrategy) {
    const es = elderStrategy.toLowerCase();
    if (es.includes('false breakout') || es.includes('divergence')) return 'triple-screen-fi';
    if (es.includes('fade')) return 'elder-ray-impulse';
    if (es.includes('pullback')) return 'triple-screen-fi';
  }
  if (combined.includes('1-2-3') || combined.includes('123')) return '123-breakout';
  if (combined.includes('tte') || combined.includes("traders trick")) return 'triple-screen-tte';
  if (combined.includes('ross hook') || combined.includes('hook') || combined.includes('rh')) {
    return 'ross-hook';
  }
  if (combined.includes('elder') || tradingSystem.toLowerCase().includes('elder')) {
    return 'triple-screen-fi';
  }
  return 'ross-hook';
}

function mapLegacyGrade(rawGrade: string): TradeGrade {
  const trimmed = rawGrade.trim().toUpperCase();
  if (trimmed === 'A' || trimmed === 'B' || trimmed === 'C') return trimmed;
  const n = Number(trimmed);
  if (Number.isFinite(n)) {
    if (n >= 5) return 'A';
    if (n >= 4) return 'B';
    return 'C';
  }
  return 'B';
}

function mapLegacyExitReason(raw: string, rMultiple: number): ExitReason {
  const l = raw.trim().toLowerCase();
  if (!l) {
    return rMultiple >= 1.5 ? 'Planned' : rMultiple >= 0 ? 'Signal' : 'Negative';
  }
  if (l === 'planned' || l.includes('profit target') || l.includes('target hit') || l.includes('r-multiple')) {
    return 'Planned';
  }
  if (
    l === 'signal' ||
    l.includes('trailing stop') ||
    l.includes('ma cross') ||
    l.includes('opposing hook') ||
    l.includes('starting to turn') ||
    l.includes('signal')
  ) {
    return 'Signal';
  }
  if (
    l === 'negative' ||
    l.includes('stop loss') ||
    l.includes('stop hit') ||
    l.includes('discretionary') ||
    l.includes('manual')
  ) {
    return 'Negative';
  }
  return rMultiple >= 1.5 ? 'Planned' : rMultiple >= 0 ? 'Signal' : 'Negative';
}

function mapLegacyStopHandling(raw: string): StopHandling {
  const l = raw.trim().toLowerCase();
  if (l.includes('widened') || l.includes('away from price') || l.includes('cut')) {
    return 'Widened / Cut';
  }
  if (l.includes('toward price') || l.includes('breakeven') || l.includes('trailing') || l.includes('moved to be')) {
    return 'Moved to BE';
  }
  return 'Held Initial Stop';
}

function mapLegacyImpulseColor(
  weeklyImpulse: string,
  dailyImpulse: string,
  impulseSystem: string,
  direction: TradeDirection
): TradeRecord['impulseColor'] {
  const pick = (weeklyImpulse || dailyImpulse || impulseSystem || '').trim().toLowerCase();
  if (pick.includes('green')) return 'Green';
  if (pick.includes('red')) return 'Red';
  if (pick.includes('blue')) return 'Blue';
  return direction === 'LONG' ? 'Green' : 'Red';
}

function mapLegacyWeeklyTrend(htf: string, direction: TradeDirection): TradeRecord['weeklyTrend'] {
  const l = htf.trim().toLowerCase();
  if (l.includes('bull')) return 'Bullish';
  if (l.includes('bear')) return 'Bearish';
  if (l.includes('neut') || l.includes('range') || l.includes('flat')) return 'Neutral';
  return direction === 'LONG' ? 'Bullish' : 'Bearish';
}

function mapLegacyRuleCompliance(raw: string): 'Yes' | 'Partial' | 'No' | undefined {
  const l = raw.trim().toLowerCase();
  if (!l) return undefined;
  if (l === 'yes' || l === 'true' || l === 'y') return 'Yes';
  if (l === 'no' || l === 'false' || l === 'n') return 'No';
  if (l.includes('part')) return 'Partial';
  return undefined;
}

function mapLegacyTimeframeStack(raw: string): TimeframeStack | undefined {
  const trimmed = raw.trim();
  if (
    trimmed === 'Weekly / Daily / 4hr' ||
    trimmed === 'Daily / 4hr / 1hr' ||
    trimmed === '4hr / 1hr / 15min'
  ) {
    return trimmed;
  }
  return undefined;
}

function mapLegacyElderStrategy(raw: string): ElderStrategy | undefined {
  const trimmed = raw.trim();
  if (
    trimmed === 'False breakout + divergence' ||
    trimmed === 'Pullback to value' ||
    trimmed === 'Fade an extreme'
  ) {
    return trimmed;
  }
  return undefined;
}

export function mapCsvRowsToTrades(
  dataRows: string[][],
  mapping: CsvColumnMapping,
  existingTrades: TradeRecord[],
  defaultRiskPct: number,
  accountId = 'main',
  customInstruments: InstrumentSpec[] = [],
  startTradeNum?: number,
  headers?: string[],
  preset?: CsvBrokerPreset
): TradeRecord[] {
  let nextNum =
    typeof startTradeNum === 'number' && startTradeNum > 0
      ? startTradeNum
      : existingTrades.reduce((m, t) => Math.max(m, t.tradeNumber), 0) + 1;

  const isLegacy =
    preset === 'legacy-journal' ||
    (Boolean(headers && headers.length > 0) &&
      (preset === undefined || preset === 'auto') &&
      isLegacyJournalCsvHeaders(headers!));

  const headerIndex = new Map<string, number>();
  if (headers) {
    headers.forEach((h, idx) => {
      const key = h.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!headerIndex.has(key)) headerIndex.set(key, idx);
    });
  }
  const getByHeader = (row: string[], name: string): string => {
    const idx = headerIndex.get(name.toLowerCase().replace(/[^a-z0-9]/g, ''));
    return idx !== undefined ? (row[idx] || '').trim() : '';
  };

  // Keys already captured in dedicated TradeRecord fields (won't duplicate inside importedMeta)
  const CONSUMED_LEGACY_KEYS = new Set([
    'date',
    'closeddate',
    'pair',
    'session',
    'timeframe',
    'watchtimeframes',
    'direction',
    'tradingsystem',
    'entrythesis',
    'elderstrategy',
    'rules',
    'positionsize',
    'entry',
    'sl',
    'tp',
    'exitprice',
    'exitreason',
    'stophandling',
    'result',
    'pnl',
    'overnightfin',
    'lifeindextotal',
    'readiness',
    'emopre',
    'emopost',
    'tags',
    'notes',
    'charthigher',
    'chartintermediate',
    'chartentry',
    'chartexit',
    'chartweekly',
    'chartdaily',
    'charturl',
    'chartpost',
    'entryquality',
    'htf',
  ]);

  return dataRows
    .filter((r) => r.some((cell) => cell.length > 0))
    .map((row) => {
      const rawSymbolStr = mapping.instrument >= 0 ? (row[mapping.instrument] || '').trim() : '';
      const { symbol: sym } =
        mapping.instrument >= 0
          ? normalizeSymbol(rawSymbolStr, customInstruments)
          : { symbol: 'ES' as InstrumentSymbol };
      const spec = getInstrumentSpec(sym, customInstruments);
      const rawDir = (mapping.direction >= 0 ? row[mapping.direction] : 'LONG') || 'LONG';
      const direction: TradeDirection =
        /short|sell/i.test(rawDir) ? 'SHORT' : 'LONG';

      const entry =
        mapping.entryPrice >= 0 ? parseNum(row[mapping.entryPrice], spec.defaultEntry) : spec.defaultEntry;
      const rawStopStr = mapping.stopPrice >= 0 ? (row[mapping.stopPrice] || '').trim() : '';
      const stop =
        rawStopStr !== ''
          ? parseNum(
              rawStopStr,
              direction === 'LONG' ? entry - spec.defaultStopDist : entry + spec.defaultStopDist
            )
          : direction === 'LONG'
            ? entry - spec.defaultStopDist
            : entry + spec.defaultStopDist;
      const rawExitStr = mapping.exitPrice >= 0 ? (row[mapping.exitPrice] || '').trim() : '';
      const exit = rawExitStr !== '' ? parseNum(rawExitStr, entry) : entry;
      const target =
        mapping.targetPrice >= 0
          ? parseNum(
              row[mapping.targetPrice],
              direction === 'LONG' ? entry + spec.defaultStopDist * 2 : entry - spec.defaultStopDist * 2
            )
          : direction === 'LONG'
            ? entry + spec.defaultStopDist * 2
            : entry - spec.defaultStopDist * 2;
      const stopDist = Math.abs(entry - stop) || spec.defaultStopDist;
      const computedR =
        rawExitStr !== '' && rawStopStr !== ''
          ? direction === 'LONG'
            ? (exit - entry) / stopDist
            : (entry - exit) / stopDist
          : 0;
      const rawRStr = mapping.rMultiple >= 0 ? (row[mapping.rMultiple] || '').trim() : '';
      const parsedR = rawRStr !== '' ? parseNum(rawRStr, NaN) : NaN;
      const rMultiple = Number.isFinite(parsedR)
        ? parsedR
        : Number.isFinite(computedR)
          ? computedR
          : 0;
      const plannedRR = Number(
        (stopDist > 0 ? Math.abs(target - entry) / stopDist : 0).toFixed(2)
      );

      const rawPosStr = mapping.positionSize >= 0 ? (row[mapping.positionSize] || '').trim() : '';
      let positionSize = rawPosStr !== '' ? Math.max(0.0001, parseNum(rawPosStr, 1)) : 1;
      // Normalize mixed FX/CFD raw units (e.g. 5000 -> 0.05 lots, 2500 -> 0.025 lots)
      if (
        (spec.assetClass === 'FX' || spec.assetClass === 'CFD') &&
        spec.unitLabel === 'lots' &&
        positionSize >= 100
      ) {
        positionSize = Number((positionSize / 100000).toFixed(4));
      } else {
        positionSize = Math.max(0.01, Number(positionSize.toFixed(4)));
      }

      const riskPercent =
        mapping.riskPercent >= 0 ? Math.max(0.1, parseNum(row[mapping.riskPercent], defaultRiskPct)) : defaultRiskPct;
      const overnightFinancing =
        mapping.overnightFinancing >= 0 ? parseNum(row[mapping.overnightFinancing], 0) : 0;
      const commission =
        mapping.commission >= 0 ? parseNum(row[mapping.commission], 0) : 0;
      const nightsHeld =
        mapping.nightsHeld >= 0 ? Math.max(0, Math.round(parseNum(row[mapping.nightsHeld], 0))) : 0;

      const rawMae = mapping.maeR >= 0 ? (row[mapping.maeR] || '').trim() : '';
      const rawMfe = mapping.mfeR >= 0 ? (row[mapping.mfeR] || '').trim() : '';
      const parsedMae = rawMae !== '' ? parseNum(rawMae, NaN) : NaN;
      const parsedMfe = rawMfe !== '' ? parseNum(rawMfe, NaN) : NaN;
      const maeR = Number.isFinite(parsedMae) ? Number(parsedMae.toFixed(2)) : undefined;
      const mfeR = Number.isFinite(parsedMfe) ? Number(parsedMfe.toFixed(2)) : undefined;

      const rawEntryTime = mapping.entryTime >= 0 ? (row[mapping.entryTime] || '').trim() : '';
      const entryTimeMatch = rawEntryTime.match(/^(\d{1,2}:\d{2})/);
      const entryTime = entryTimeMatch ? entryTimeMatch[1].padStart(5, '0') : undefined;

      const rawSystem = mapping.system >= 0 ? (row[mapping.system] || '').trim().toLowerCase() : '';
      const system: TradeRecord['system'] =
        rawSystem === 'ross' || rawSystem.includes('joe ross')
          ? 'ross'
          : rawSystem === 'elder' || rawSystem.includes('elder')
            ? 'elder'
            : 'combined';

      let setupId: SetupId = 'triple-screen-tte';
      if (isLegacy) {
        setupId = mapLegacySetupId(
          getByHeader(row, 'rhType'),
          getByHeader(row, 'entryType'),
          getByHeader(row, 'elderStrategy'),
          rawSystem
        );
      } else {
        const rawSetup = mapping.setup >= 0 ? (row[mapping.setup] || '').trim().toLowerCase() : '';
        if (rawSetup) {
          const matchedSetup = (Object.entries(SETUP_DEFINITIONS) as Array<[SetupId, { name: string }]>).find(
            ([sid, def]) =>
              sid.toLowerCase() === rawSetup ||
              def.name.toLowerCase() === rawSetup ||
              def.name.toLowerCase().includes(rawSetup)
          );
          if (matchedSetup) setupId = matchedSetup[0];
        }
      }

      const rawGrade = mapping.grade >= 0 ? (row[mapping.grade] || '').trim() : '';
      const grade: TradeGrade = isLegacy
        ? mapLegacyGrade(rawGrade)
        : (() => {
            const up = rawGrade.toUpperCase();
            return up === 'A' || up === 'B' || up === 'C' ? up : 'B';
          })();

      const rawExitReason = mapping.exitReason >= 0 ? (row[mapping.exitReason] || '').trim() : '';
      const exitReason: ExitReason = isLegacy
        ? mapLegacyExitReason(rawExitReason, rMultiple)
        : (() => {
            const l = rawExitReason.toLowerCase();
            return l === 'planned'
              ? 'Planned'
              : l === 'signal'
                ? 'Signal'
                : l === 'negative'
                  ? 'Negative'
                  : rMultiple >= 1.5
                    ? 'Planned'
                    : rMultiple >= 0
                      ? 'Signal'
                      : 'Negative';
          })();

      const rawStopHandling = mapping.stopHandling >= 0 ? (row[mapping.stopHandling] || '').trim() : '';
      const stopHandling: StopHandling = mapLegacyStopHandling(rawStopHandling);

      const rawClosedDate = isLegacy ? getByHeader(row, 'closedDate') : '';
      const closedDate = rawClosedDate ? normalizeIsoDate(rawClosedDate) : undefined;

      const rawStatus = mapping.status >= 0 ? (row[mapping.status] || '').trim().toUpperCase() : '';
      const status: TradeRecord['status'] =
        rawStatus === 'OPEN'
          ? 'OPEN'
          : isLegacy && rawExitStr === '' && !closedDate && rawRStr === ''
            ? 'OPEN'
            : 'CLOSED';

      const impulseColor: TradeRecord['impulseColor'] = isLegacy
        ? mapLegacyImpulseColor(
            getByHeader(row, 'weeklyImpulse'),
            getByHeader(row, 'dailyImpulse'),
            getByHeader(row, 'impulseSystem'),
            direction
          )
        : (() => {
            const rawImpulse = mapping.impulseColor >= 0 ? (row[mapping.impulseColor] || '').trim().toLowerCase() : '';
            return rawImpulse === 'green'
              ? 'Green'
              : rawImpulse === 'blue'
                ? 'Blue'
                : rawImpulse === 'red'
                  ? 'Red'
                  : direction === 'LONG'
                    ? 'Green'
                    : 'Red';
          })();

      const weeklyTrend: TradeRecord['weeklyTrend'] = isLegacy
        ? mapLegacyWeeklyTrend(getByHeader(row, 'htf'), direction)
        : direction === 'LONG'
          ? 'Bullish'
          : 'Bearish';

      // Extract legacy-specific rich fields, chart links, and lossless importedMeta
      const timeframe = isLegacy ? getByHeader(row, 'timeframe') || undefined : undefined;
      const sessionLabel = isLegacy ? getByHeader(row, 'session') || undefined : undefined;
      const entryThesis = isLegacy ? getByHeader(row, 'entryThesis') || undefined : undefined;
      const timeframeStack = isLegacy
        ? mapLegacyTimeframeStack(getByHeader(row, 'watchTimeframes'))
        : undefined;
      const elderStrategy = isLegacy
        ? mapLegacyElderStrategy(getByHeader(row, 'elderStrategy'))
        : undefined;
      const ruleCompliant = isLegacy ? mapLegacyRuleCompliance(getByHeader(row, 'rules')) : undefined;
      const rawPnlStr = isLegacy ? getByHeader(row, 'pnl') : '';
      const parsedPnl = rawPnlStr !== '' ? parseNum(rawPnlStr, NaN) : NaN;
      const reportedPnl = Number.isFinite(parsedPnl) ? Number(parsedPnl.toFixed(2)) : undefined;

      const rawLifeIdx = isLegacy ? getByHeader(row, 'lifeIndexTotal') : '';
      const parsedLifeIdx = rawLifeIdx !== '' ? parseNum(rawLifeIdx, NaN) : NaN;
      const lifeIndexTotal = Number.isFinite(parsedLifeIdx) ? Math.round(parsedLifeIdx) : undefined;

      const rawReadiness = isLegacy ? getByHeader(row, 'readiness') : '';
      const parsedReadiness = rawReadiness !== '' ? parseNum(rawReadiness, NaN) : NaN;
      const readinessScore = Number.isFinite(parsedReadiness) ? Math.round(parsedReadiness) : undefined;

      const emoPre = isLegacy ? getByHeader(row, 'emoPre') || undefined : undefined;
      const emoPost = isLegacy ? getByHeader(row, 'emoPost') || undefined : undefined;
      const tags = isLegacy ? normalizeLegacyTags(getByHeader(row, 'tags')) : [];

      const chartLinks: ExternalChartLink[] = [];
      const importedMeta: Record<string, string> = {};

      if (isLegacy && headers) {
        const seenUrls = new Set<string>();
        Object.keys(CHART_COLUMN_LABELS).forEach((colKey) => {
          const rawVal = getByHeader(row, colKey);
          if (!rawVal) return;
          const res = sanitizeChartUrl(rawVal);
          if (res.url) {
            if (!seenUrls.has(res.url)) {
              seenUrls.add(res.url);
              chartLinks.push({
                label: CHART_COLUMN_LABELS[colKey],
                url: res.url,
                isImage: isDirectImageUrl(res.url),
              });
            }
          } else {
            // Preserve rejected non-URL strings (e.g. accidental pasted text) without breaking chartLinks
            importedMeta[`${CHART_COLUMN_LABELS[colKey]} (raw)`] =
              rawVal.length > 500 ? `${rawVal.slice(0, 500)}…` : rawVal;
          }
        });

        headers.forEach((h, idx) => {
          const normKey = h.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (!normKey || CONSUMED_LEGACY_KEYS.has(normKey)) return;
          const val = (row[idx] || '').trim();
          if (!val) return;
          importedMeta[h] = val;
        });

        if (rawPosStr !== '' && positionSize !== parseNum(rawPosStr, positionSize)) {
          importedMeta['Original positionSize'] = rawPosStr;
        }
        if (rawStopStr === '') importedMeta['Missing SL'] = 'Defaulted stop used on import';
        if (rawRStr === '' && status === 'CLOSED') importedMeta['Missing R'] = 'No result value in CSV';
      }

      const id = `T-${String(nextNum).padStart(3, '0')}`;
      const num = nextNum;
      nextNum += 1;

      return {
        id,
        tradeNumber: num,
        accountId,
        date: mapping.date >= 0 ? normalizeIsoDate(row[mapping.date] || '') : new Date().toISOString().slice(0, 10),
        ...(closedDate ? { closedDate } : {}),
        ...(entryTime ? { entryTime } : {}),
        ...(timeframe ? { timeframe } : {}),
        ...(sessionLabel ? { sessionLabel } : {}),
        instrument: sym,
        rawSymbol: rawSymbolStr || undefined,
        direction,
        system,
        setupId,
        entryPrice: Number(entry.toFixed(spec.decimals)),
        stopPrice: Number(stop.toFixed(spec.decimals)),
        exitPrice: Number(exit.toFixed(spec.decimals)),
        targetPrice: Number(target.toFixed(spec.decimals)),
        positionSize,
        riskPercent: Number(riskPercent.toFixed(2)),
        plannedRR: Number.isFinite(plannedRR) ? plannedRR : 0,
        rMultiple: Number((Number.isFinite(rMultiple) ? rMultiple : 0).toFixed(2)),
        ...(reportedPnl !== undefined ? { reportedPnl } : {}),
        grade,
        exitReason,
        ...(isLegacy && rawExitReason ? { originalExitReason: rawExitReason } : {}),
        stopHandling,
        ...(ruleCompliant ? { ruleCompliant } : {}),
        status,
        impulseColor,
        weeklyTrend,
        notes: (mapping.notes >= 0 && row[mapping.notes]) || (isLegacy ? '' : 'Imported from CSV.'),
        ...(entryThesis ? { entryThesis } : {}),
        ...(tags.length > 0 ? { tags } : {}),
        ...(emoPre ? { emoPre } : {}),
        ...(emoPost ? { emoPost } : {}),
        ...(chartLinks.length > 0 ? { chartLinks } : {}),
        ...(Object.keys(importedMeta).length > 0 ? { importedMeta } : {}),
        ...(timeframeStack ? { timeframeStack } : {}),
        ...(elderStrategy ? { elderStrategy } : {}),
        ...(lifeIndexTotal !== undefined ? { lifeIndexTotal } : {}),
        ...(readinessScore !== undefined ? { readinessScore } : {}),
        overnightFinancing: Number((Number.isFinite(overnightFinancing) ? overnightFinancing : 0).toFixed(2)),
        commission: Number((Number.isFinite(commission) ? commission : 0).toFixed(2)),
        nightsHeld,
        ...(maeR !== undefined ? { maeR } : {}),
        ...(mfeR !== undefined ? { mfeR } : {}),
      };
    });
}

export function analyzeCsvImportQuality(
  headers: string[],
  dataRows: string[][],
  trades: TradeRecord[],
  customInstruments: InstrumentSpec[] = []
): CsvImportQualitySummary {
  const legacyDetected = isLegacyJournalCsvHeaders(headers);
  const headerIndex = new Map<string, number>();
  headers.forEach((h, idx) => {
    const key = h.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!headerIndex.has(key)) headerIndex.set(key, idx);
  });
  const colIdx = (name: string) => headerIndex.get(name.toLowerCase().replace(/[^a-z0-9]/g, '')) ?? -1;

  let unitNormalizedCount = 0;
  let sanitizedUrlCount = 0;
  let rejectedUrlCount = 0;
  let missingNumericCount = 0;
  let longNotesCount = 0;

  const posIdx = colIdx('positionSize');
  const pairIdx = colIdx('pair') >= 0 ? colIdx('pair') : colIdx('symbol');
  const slIdx = colIdx('sl');
  const resIdx = colIdx('result');
  const notesIdx = colIdx('notes');

  const urlIndices = Object.keys(CHART_COLUMN_LABELS)
    .map((k) => colIdx(k))
    .filter((i) => i >= 0);

  for (const row of dataRows) {
    if (!row.some((c) => c.length > 0)) continue;
    if (posIdx >= 0 && row[posIdx]) {
      const n = parseNum(row[posIdx], NaN);
      const rawSym = pairIdx >= 0 ? (row[pairIdx] || '').trim() : '';
      const spec = getInstrumentSpec(
        rawSym ? normalizeSymbol(rawSym, customInstruments).symbol : 'ES',
        customInstruments
      );
      if (
        Number.isFinite(n) &&
        n >= 100 &&
        (spec.assetClass === 'FX' || spec.assetClass === 'CFD') &&
        spec.unitLabel === 'lots'
      ) {
        unitNormalizedCount += 1;
      }
    }
    if (legacyDetected) {
      const missingSl = slIdx >= 0 && !(row[slIdx] || '').trim();
      const missingRes = resIdx >= 0 && !(row[resIdx] || '').trim();
      if (missingSl || missingRes) missingNumericCount += 1;
    }
    if (notesIdx >= 0 && (row[notesIdx] || '').length > 500) {
      longNotesCount += 1;
    }
    for (const ui of urlIndices) {
      const raw = (row[ui] || '').trim();
      if (!raw) continue;
      const res = sanitizeChartUrl(raw);
      if (res.status === 'sanitized') sanitizedUrlCount += 1;
      else if (res.status === 'rejected') rejectedUrlCount += 1;
    }
  }

  let chartLinkCount = 0;
  let imageLinkCount = 0;
  let openTradeCount = 0;
  const metaKeys = new Set<string>();
  for (const t of trades) {
    if (t.status === 'OPEN') openTradeCount += 1;
    if (t.chartLinks) {
      chartLinkCount += t.chartLinks.length;
      imageLinkCount += t.chartLinks.filter((l) => l.isImage).length;
    }
    if (t.importedMeta) {
      Object.keys(t.importedMeta).forEach((k) => metaKeys.add(k));
    }
  }

  return {
    totalRows: trades.length,
    legacyDetected,
    unitNormalizedCount,
    sanitizedUrlCount,
    rejectedUrlCount,
    missingNumericCount,
    longNotesCount,
    chartLinkCount,
    imageLinkCount,
    openTradeCount,
    metaFieldsCaptured: metaKeys.size,
  };
}

export function exportTradesCsv(
  trades: TradeRecord[],
  accountEquity = 100000,
  currency: CurrencyCode = 'USD',
  equityBasis: EquityBasis = 'compounding'
) {
  const sym = CURRENCY_SYMBOLS[currency] || '$';
  const seqMap = computeSequentialTradeMap(trades, accountEquity, equityBasis);
  const headers = [
    'ID',
    'Date',
    'Entry Time (UTC)',
    'Session',
    'Instrument',
    'Broker Symbol',
    'Direction',
    'System',
    'Setup',
    'Entry',
    'Stop',
    'Exit',
    'Target',
    'Position Size',
    'Risk %',
    'Planned R:R',
    'Realized R',
    'MAE (R)',
    'MFE (R)',
    'Nights Held',
    `Overnight Financing (${sym})`,
    `Commission (${sym})`,
    'Net R',
    'Scale-Out Legs',
    'Grade',
    'Exit Reason',
    'Stop Handling',
    'Status',
    'Impulse',
    'Notes',
  ];
  const escape = (val: string | number) => {
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };
  const lines = [
    headers.join(','),
    ...trades.map((t) => {
      const legsLabel = (t.exitLegs || [])
        .map((l) => `${l.fractionPct}%@${l.exitPrice}(${l.rMultiple}R)`)
        .join(' | ');
      const netR = seqMap.get(t.id)?.netR ?? computeTradeNetR(t, accountEquity);
      return [
        t.id,
        t.date,
        t.entryTime ?? '',
        getTradingSession(t.entryTime) ?? '',
        t.instrument,
        t.rawSymbol ?? t.instrument,
        t.direction,
        t.system,
        SETUP_DEFINITIONS[t.setupId].name,
        t.entryPrice,
        t.stopPrice,
        t.exitPrice,
        t.targetPrice,
        t.positionSize,
        t.riskPercent,
        t.plannedRR,
        t.rMultiple,
        t.maeR !== undefined ? t.maeR.toFixed(2) : '',
        t.mfeR !== undefined ? t.mfeR.toFixed(2) : '',
        t.nightsHeld ?? 0,
        computeTradeFinancing(t).toFixed(2),
        computeTradeCommission(t).toFixed(2),
        netR.toFixed(2),
        legsLabel,
        t.grade,
        t.exitReason,
        t.stopHandling,
        t.status,
        t.impulseColor,
        t.notes,
      ]
        .map(escape)
        .join(',');
    }),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `meridian-ledger-trades-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
