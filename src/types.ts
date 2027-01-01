export type ActiveView =
  | 'performance'
  | 'trade-log'
  | 'edge-lab'
  | 'setup-checklist'
  | 'watchlist'
  | 'elder-diary'
  | 'risk-simulator'
  | 'rulebook';

export const ALL_ACCOUNTS_KEY = '__ALL__';

export interface CustomDateRange {
  from: string;
  to: string;
}

export type SyncStatus =
  | 'disabled'
  | 'signed-out'
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error';

export type TradingSystem = 'all' | 'ross' | 'elder' | 'combined';

export type ConcreteSystem = 'ross' | 'elder' | 'combined';

export type PeriodFilter = string; // 'all' | '30d' | '90d' | 'YYYY-MM' | 'YYYY-Q1'..'YYYY-Q4'

export type DisplayUnit = 'R' | '$';

export type CurrencyCode = 'USD' | 'GBP' | 'EUR';

export type EquityBasis = 'compounding' | 'static';

export type DrawdownMode = 'static' | 'trailing';

export interface PropAccount {
  id: string;
  name: string;
  brokerName: string;
  phase: 'Challenge' | 'Funded' | 'Personal';
  currency: CurrencyCode;
  accountEquity: number;
  defaultRiskPct: number;
  tradeCapPct: number;
  monthlyCapPct: number;
  dailyLossLimitPct: number;
  maxDrawdownLimitPct: number;
  drawdownMode: DrawdownMode;
  profitTargetPct: number;
  minTradingDays: number;
  consistencyRulePct: number;
  ruinThresholdPct: number;
  displayUnit: DisplayUnit;
  equityBasis: EquityBasis;
  updatedAt?: string;
}

export interface AccountSettings {
  activeAccountId: string;
  accountEquity: number;
  defaultRiskPct: number;
  monthlyCapPct: number;
  tradeCapPct: number;
  dailyLossLimitPct: number;
  maxDrawdownLimitPct: number;
  drawdownMode: DrawdownMode;
  profitTargetPct: number;
  minTradingDays: number;
  consistencyRulePct: number;
  ruinThresholdPct: number;
  displayUnit: DisplayUnit;
  equityBasis: EquityBasis;
  currency: CurrencyCode;
  brokerName: string;
  updatedAt?: string;
}

export type SetupId =
  | 'triple-screen-tte'
  | 'ross-hook'
  | 'triple-screen-fi'
  | '123-breakout'
  | 'elder-ray-impulse';

export type TradeDirection = 'LONG' | 'SHORT';

export type TradeGrade = 'A' | 'B' | 'C';

export type ExitReason = 'Planned' | 'Signal' | 'Negative';

export type StopHandling = 'Held Initial Stop' | 'Moved to BE' | 'Widened / Cut';

export type BuiltInInstrumentSymbol =
  | 'ES'
  | 'NQ'
  | 'CL'
  | 'AAPL'
  | 'NVDA'
  | 'GC'
  | 'EURUSD'
  | 'MSFT';

export type InstrumentSymbol = string;

export type TradingSession = 'Asian' | 'London' | 'New York';

export interface ExitLeg {
  id: string;
  date: string; // YYYY-MM-DD
  fractionPct: number; // % of position closed (e.g. 50)
  exitPrice: number;
  rMultiple: number;
}

export interface InstrumentSpec {
  symbol: InstrumentSymbol;
  name: string;
  assetClass: 'Futures' | 'Equity' | 'FX' | 'CFD';
  pointValue: number; // $ per 1.0 price move per contract/share/lot
  unitLabel: 'contracts' | 'shares' | 'lots';
  defaultEntry: number;
  defaultStopDist: number;
  decimals: number;
  isCustom?: boolean;
  updatedAt?: string;
}

export interface SetupDefinition {
  id: SetupId;
  name: string;
  description: string;
  system: ConcreteSystem;
  systemLabel: 'HYBRID' | 'JOE ROSS' | 'ELDER';
}

export interface ExternalChartLink {
  label: string;
  url: string;
  isImage: boolean;
}

export interface TradeRecord {
  id: string;
  accountId?: string; // Defaults to 'main' when omitted
  tradeNumber: number;
  date: string; // YYYY-MM-DD
  closedDate?: string; // YYYY-MM-DD
  entryTime?: string; // HH:MM UTC
  timeframe?: string; // e.g. M15, H1, H4, D1
  sessionLabel?: string; // e.g. Asian, London, New York, Overlap
  instrument: InstrumentSymbol;
  rawSymbol?: string; // Preserves original broker ticker (e.g. US30, GER40, XAUUSD)
  direction: TradeDirection;
  system: ConcreteSystem;
  setupId: SetupId;
  entryPrice: number;
  stopPrice: number;
  exitPrice: number;
  targetPrice: number;
  positionSize: number;
  riskPercent: number;
  plannedRR: number;
  rMultiple: number;
  reportedPnl?: number; // Broker/journal reported currency P&L from import
  grade: TradeGrade;
  exitReason: ExitReason;
  originalExitReason?: string; // Exact exit phrasing preserved from imported CSV
  stopHandling: StopHandling;
  ruleCompliant?: 'Yes' | 'Partial' | 'No';
  status: 'CLOSED' | 'OPEN';
  impulseColor: 'Green' | 'Blue' | 'Red';
  weeklyTrend: 'Bullish' | 'Bearish' | 'Neutral';
  notes: string;
  entryThesis?: string;
  tags?: string[];
  emoPre?: string;
  emoPost?: string;
  chartLinks?: ExternalChartLink[];
  importedMeta?: Record<string, string>; // Lossless key/value capture of extra CSV columns
  checklistScore?: string;
  overnightFinancing?: number; // Signed currency amount (negative = fee/debit, positive = credit/swap)
  commission?: number;         // Signed currency amount (negative = commission/spread fee)
  nightsHeld?: number;         // Number of overnight rollovers held
  maeR?: number;               // Max Adverse Excursion in R (<= 0)
  mfeR?: number;               // Max Favorable Excursion in R (>= 0)
  exitLegs?: ExitLeg[];        // Optional partial closes / scale-outs
  currentPrice?: number;       // Optional manual mark-to-market price for OPEN positions
  screenshotCount?: number;    // Number of attached screenshots in IndexedDB / Supabase Storage
  timeframeStack?: TimeframeStack;
  elderStrategy?: ElderStrategy;
  apgarScore?: number;         // Elder Trade Apgar 0-10 when False breakout + divergence
  lifeIndexTotal?: number;     // Pre-trade Life Index score (0-40)
  readinessScore?: number;     // Derived readiness (1-10)
  hybridHonestyPassed?: boolean;
  updatedAt?: string;
}

export type DiaryMood = 'Disciplined' | 'Focused' | 'Cautious' | 'Hesitant' | 'Impulsive';

export interface DiaryEntry {
  id: string;
  accountId?: string; // Defaults to 'main' when omitted
  date: string; // YYYY-MM-DD
  title: string;
  mood: DiaryMood;
  impulseRead: 'Green' | 'Blue' | 'Red';
  marketRegime: 'Trending' | 'Congestion' | 'Reversal' | 'Volatile';
  linkedTradeIds: string[];
  gradeSummary: string;
  body: string;
  lesson: string;
  ruleCompliance: boolean;
  screenshotCount?: number;
  updatedAt?: string;
}

export type CashFlowType = 'Deposit' | 'Bonus' | 'Withdrawal' | 'Payout';

export interface CashFlowRecord {
  id: string;
  accountId?: string; // Defaults to 'main' when omitted
  date: string; // YYYY-MM-DD
  type: CashFlowType;
  amount: number; // Positive magnitude; Deposit/Bonus add, Withdrawal/Payout subtract
  note: string;
  updatedAt?: string;
}

export type TimeframeStack =
  | 'Weekly / Daily / 4hr'
  | 'Daily / 4hr / 1hr'
  | '4hr / 1hr / 15min';

export type ImpulseReading =
  | 'Green'
  | 'Red'
  | 'Blue after Red'
  | 'Blue after Green'
  | 'Blue (other)';

export type ElderStrategy =
  | 'False breakout + divergence'
  | 'Pullback to value'
  | 'Fade an extreme';

export type PriceVsValue = 'Below value' | 'In value zone' | 'Above value';

export type WatchlistSide = 'Long only' | 'Short only' | 'Stand aside';
export type WatchlistImpulse = 'Green' | 'Blue' | 'Red';
export type WatchlistStoch = 'Below lower line' | 'Inside lines' | 'Above upper line';
export type WatchlistStatus = 'Waiting' | 'Armed' | 'Triggered' | 'Dead';

export interface WatchlistItem {
  id: string;
  accountId?: string;
  pair: string;
  timeframeStack: TimeframeStack;
  side: WatchlistSide | '';
  higherImpulse: WatchlistImpulse | '';
  intermediateImpulse: WatchlistImpulse | '';
  stoch: WatchlistStoch | '';
  status: WatchlistStatus;
  trigger: string;
  stop: string;
  target: string;
  notes: string;
  updatedAt?: string;
}

export interface WatchlistDraft {
  pair: string;
  direction: TradeDirection;
  timeframeStack: TimeframeStack;
  higherImpulse: ImpulseReading | '';
  intermediateImpulse: ImpulseReading | '';
  entryPrice?: number;
  stopPrice?: number;
  targetPrice?: number;
  notes: string;
}

export interface LifeIndexEntry {
  id: string;
  accountId?: string;
  date: string; // YYYY-MM-DD
  selections: Record<string, number>;
  total: number; // 0-40
  domains: Record<string, number>;
  updatedAt?: string;
}

export interface RiskSimParams {
  startingEquity: number;
  riskPerTradePct: number;
  monthlyCapPct: number;
  winRatePct: number;
  avgWinR: number;
  avgLossR: number;
  tradesPerRun: number;
  simulations: number;
  mode: 'parametric' | 'bootstrap';
  useNetR: boolean;
  ruinThresholdPct: number;
}

export interface JournalGoals {
  accountId: string;
  weeklyRTarget: number;
  monthlyRTarget: number;
  maxTradesPerWeek: number;
  targetWinRatePct: number;
  complianceTargetPct: number;
  focusNote: string;
  updatedAt?: string;
}

export interface DailyReviewEntry {
  id: string;
  accountId?: string;
  date: string; // YYYY-MM-DD
  followedPlan: 'Yes' | 'Partial' | 'No';
  bestExecution: string;
  biggestMistake: string;
  tomorrowFocus: string;
  updatedAt?: string;
}

export interface WeeklyReviewEntry {
  id: string;
  accountId?: string;
  weekStart: string; // YYYY-MM-DD
  weekEnd: string;   // YYYY-MM-DD
  grade: TradeGrade;
  netR: number;
  tradeCount: number;
  compliancePct: number;
  wins: string;
  mistakes: string;
  nextWeekPlan: string;
  updatedAt?: string;
}

export type MissedTradeReason =
  | 'Hesitation / Fear'
  | 'Missed Limit Order'
  | 'Away from Desk'
  | 'Hit Risk Cap'
  | 'Filtered by Impulse'
  | 'Low Life Index'
  | 'Other';

export type MissedTradeOutcome = 'Winner' | 'Loser' | 'Scratch' | 'Pending';

export interface MissedTradeRecord {
  id: string;
  accountId?: string;
  date: string; // YYYY-MM-DD
  instrument: InstrumentSymbol;
  direction: TradeDirection;
  setupId: SetupId;
  entryPrice?: number;
  stopPrice?: number;
  targetPrice?: number;
  plannedRR?: number;
  outcome: MissedTradeOutcome;
  hypotheticalR: number; // Signed R outcome if taken (+ for missed winner, - for avoided loser)
  reason: MissedTradeReason;
  disciplineSave: boolean; // True when skipping followed rules (e.g. risk cap, Impulse red, low Life Index)
  notes: string;
  screenshotCount?: number;
  updatedAt?: string;
}

export interface TradeLogDrillFilter {
  setupId?: SetupId | 'all';
  grade?: TradeGrade | 'all';
  exitReason?: ExitReason | 'all';
  stopHandling?: StopHandling | 'all';
  instrument?: InstrumentSymbol | 'all';
  session?: TradingSession | 'all';
  status?: 'all' | 'CLOSED' | 'OPEN';
  date?: string | null;
  tradeId?: string | null;
}

export interface CoachBehavioralLeak {
  title: string;
  severity: 'high' | 'medium' | 'low';
  evidence: string;
  tradeIds: string[];
  ruleRef: string;
}

export interface PeriodDebriefReport {
  headline: string;
  overallVerdict: 'Strong Discipline' | 'Mixed Execution' | 'Drift Detected' | 'Insufficient Sample';
  sampleConfidence: 'Solid' | 'Moderate' | 'Low / Anecdotal';
  sampleNote: string;
  executiveSummary: string;
  behavioralLeaks: CoachBehavioralLeak[];
  psychologySignal: {
    summary: string;
    readinessCorrelation: string;
    emotionalPattern: string;
  };
  missedSetupInsight: {
    summary: string;
    frictionPattern: string;
  };
  nextWeekFocus: Array<{
    rule: string;
    measurableTarget: string;
    why: string;
  }>;
  strengthsToKeep: string[];
}

export interface SavedCoachDebrief {
  id: string;
  accountId: string;
  createdAt: string;
  label: string;
  tradeCount: number;
  closedCount: number;
  netR: number;
  report: PeriodDebriefReport;
}

export interface TradeCritiqueReport {
  headline: string;
  processScore: number;
  gradeAssessment: 'Grade Verified' | 'Over-Graded' | 'Under-Graded';
  verdictSummary: string;
  ruleChecks: Array<{
    rule: string;
    status: 'pass' | 'warn' | 'fail' | 'unknown';
    finding: string;
  }>;
  biasesAndPatterns: string[];
  chartObservations: string[];
  actionableTakeaway: string;
  reflectionQuestion: string;
}

export interface DevilsAdvocateReport {
  riskAlertLevel: 'clear' | 'caution' | 'high-risk';
  headline: string;
  historicalContext: string;
  challengeQuestions: Array<{
    question: string;
    basedOn: string;
    tradeIds: string[];
  }>;
  blindSpots: string[];
  permissionCheck: string;
}
