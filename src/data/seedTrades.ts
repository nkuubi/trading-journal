import {
  ConcreteSystem,
  DiaryEntry,
  ExitReason,
  InstrumentSymbol,
  SetupDefinition,
  SetupId,
  StopHandling,
  TradeGrade,
  TradeRecord,
} from '../types';

export const SETUP_DEFINITIONS: Record<SetupId, SetupDefinition> = {
  'triple-screen-tte': {
    id: 'triple-screen-tte',
    name: "Triple Screen + Traders' Trick Entry (TTE)",
    description: 'Weekly MACD-H slope + Daily Stoch (14,N,3,3) / Force Index aligned with TTE',
    system: 'combined',
    systemLabel: 'HYBRID',
  },
  'ross-hook': {
    id: 'ross-hook',
    name: 'Ross Hook (RH) Continuation',
    description: 'First pullback after 1-2-3 breakout with TTE trigger',
    system: 'ross',
    systemLabel: 'JOE ROSS',
  },
  'triple-screen-fi': {
    id: 'triple-screen-fi',
    name: 'Triple Screen · Force Index + Stoch',
    description: 'EMA-13 pullback with Force Index < 0 & Daily Stoch (14,N,3,3) < 30',
    system: 'elder',
    systemLabel: 'ELDER',
  },
  '123-breakout': {
    id: '123-breakout',
    name: '1-2-3 High / Low Breakout',
    description: 'Law of Charts reversal after congestion ledge break',
    system: 'ross',
    systemLabel: 'JOE ROSS',
  },
  'elder-ray-impulse': {
    id: 'elder-ray-impulse',
    name: 'Elder-Ray Divergence + Impulse',
    description: 'Bear Power higher low with Impulse shift off Red',
    system: 'elder',
    systemLabel: 'ELDER',
  },
};

export const INSTRUMENTS: InstrumentSymbol[] = ['ES', 'NQ', 'CL', 'AAPL', 'NVDA'];

const BASE_PRICES: Record<InstrumentSymbol, { price: number; riskStep: number; decimals: number; defaultSize: number }> = {
  ES: { price: 5940, riskStep: 8.5, decimals: 2, defaultSize: 2 },
  NQ: { price: 21120, riskStep: 36, decimals: 2, defaultSize: 1 },
  CL: { price: 71.4, riskStep: 0.72, decimals: 2, defaultSize: 2 },
  AAPL: { price: 234.5, riskStep: 3.1, decimals: 2, defaultSize: 120 },
  NVDA: { price: 138.2, riskStep: 3.8, decimals: 2, defaultSize: 100 },
  GC: { price: 2645, riskStep: 12.5, decimals: 2, defaultSize: 1 },
  EURUSD: { price: 1.062, riskStep: 0.0045, decimals: 4, defaultSize: 1 },
  MSFT: { price: 428, riskStep: 5.4, decimals: 2, defaultSize: 75 },
};

// Deterministic PRNG (Mulberry32) so initial dataset is identical on every load
function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function distributeRoundedValues(total: number, count: number, minVal: number, maxVal: number, rng: () => number): number[] {
  const weights: number[] = [];
  for (let i = 0; i < count; i++) {
    weights.push(0.55 + rng() * 0.9);
  }
  const weightSum = weights.reduce((acc, w) => acc + w, 0);
  const raw = weights.map((w) => {
    const scaled = (w / weightSum) * total;
    return Math.min(maxVal, Math.max(minVal, scaled));
  });

  // Normalize to hit exact total
  const rawSum = raw.reduce((acc, v) => acc + v, 0);
  const factor = total / rawSum;
  const rounded = raw.map((v) => Math.max(minVal, Math.min(maxVal, Number((v * factor).toFixed(2)))));

  const currentSum = rounded.reduce((acc, v) => acc + v, 0);
  const diff = Number((total - currentSum).toFixed(2));
  if (rounded.length > 0) {
    rounded[rounded.length - 1] = Number((rounded[rounded.length - 1] + diff).toFixed(2));
  }
  return rounded;
}

interface SetupBucketSpec {
  setupId: SetupId;
  wins: number;
  losses: number;
  winRTotal: number;
  lossRTotal: number;
}

const BUCKETS: SetupBucketSpec[] = [
  { setupId: 'triple-screen-tte', wins: 18, losses: 8, winRTotal: 40.9, lossRTotal: 11.8 },
  { setupId: 'ross-hook', wins: 23, losses: 15, winRTotal: 47.2, lossRTotal: 18.3 },
  { setupId: 'triple-screen-fi', wins: 18, losses: 13, winRTotal: 34.1, lossRTotal: 14.9 },
  { setupId: '123-breakout', wins: 14, losses: 12, winRTotal: 25.1, lossRTotal: 12.5 },
  { setupId: 'elder-ray-impulse', wins: 10, losses: 11, winRTotal: 17.2, lossRTotal: 10.7 },
];

const TRADING_NOTES_WIN: Record<SetupId, string[]> = {
  'triple-screen-tte': [
    'Weekly MACD-H sloped cleanly higher; Daily Stoch pulled back below 30 before TTE buy-stop triggered above prior bar high.',
    'Textbook alignment: screen 1 tide confirmed, Force Index dipped negative into EMA-13 value zone, TTE filled on morning expansion.',
    'Entered on 2nd bar TTE off the congestion ledge with full size inside 1.5% risk budget. Scaled out at upper channel.',
  ],
  'ross-hook': [
    'Clean 1-2-3 low followed by shallow three-bar hook. TTE entry filled above hook pivot with tight stop below bar 2 low.',
    'Hook formed on contracting volume above rising EMA-13. Resumed impulse cleanly toward measured move objective.',
    'Strong trend-day continuation following morning ledge break. Trailed stop beneath consecutive swing lows.',
  ],
  'triple-screen-fi': [
    'Daily 2-day Force Index plunged below zero while Weekly trend stayed firmly bullish. Bought buy-stop above prior high.',
    'Value zone pullback into EMA-13 held on closing basis. Stochastic crossed up with momentum confirmation.',
    'Disciplined limit-to-stop entry after overnight shakeout cleared weak longs; target hit inside session.',
  ],
  '123-breakout': [
    'Clean 1-2-3 bottom following five-day congestion range. Breakout above point 2 held on first retest.',
    'Law of Charts reversal confirmed after extended sell-off failed to make new lows. Captured swing back to ledge top.',
    'Point 3 formed higher low with diminishing range. Entered on violation of point 2 high.',
  ],
  'elder-ray-impulse': [
    'Bullish divergence on Bear Power histogram as price dipped below EMA-13. Impulse shifted Red to Blue prior to entry.',
    'Second Bear Power trough noticeably shallower while price tested support. Risk strictly capped beneath divergence low.',
    'Faded exhaustion swing after Impulse turned Blue on expanding breadth.',
  ],
};

const TRADING_NOTES_LOSS: Record<SetupId, string[]> = {
  'triple-screen-tte': [
    'Triggered TTE on false morning break; intraday volume failed to follow through. Stopped out cleanly at initial protective order.',
    'Weekly momentum flattened post-entry. Closed at structural stop without widening risk.',
  ],
  'ross-hook': [
    'Hook chopped into broader congestion ledge before breaking down. Respected initial stop below pivot.',
    'Entered late after three-bar drift; immediate reversal took out protective stop.',
  ],
  'triple-screen-fi': [
    'Force Index remained depressed through two additional sessions as macro news drove liquidation.',
    'Stopped out on opening range sweep prior to bounce. Order placement slightly tight vs ATR.',
  ],
  '123-breakout': [
    'False breakout above point 2 (bull trap). Exited quickly once price closed back inside congestion box.',
    'Congestion range proved wider than anticipated; stopped out cleanly inside plan.',
  ],
  'elder-ray-impulse': [
    'Entered early while Impulse bar still carried transitional blue risk; divergence failed to hold.',
    'Counter-trend bounce stalled at declining EMA-13. Accepted initial loss cleanly.',
  ],
};

function generateTradingDates(count: number): string[] {
  // Generate 142 trade dates evenly distributed from 2026-10-02 to 2026-12-26 (weekdays)
  const start = new Date('2026-10-02T12:00:00Z');
  const end = new Date('2026-12-26T12:00:00Z');
  const weekdays: string[] = [];
  const cur = new Date(start);
  while (cur <= end) {
    const day = cur.getUTCDay();
    if (day !== 0 && day !== 6) {
      weekdays.push(cur.toISOString().slice(0, 10));
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  const dates: string[] = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.min(weekdays.length - 1, Math.floor((i / count) * weekdays.length));
    dates.push(weekdays[idx]);
  }
  return dates;
}

export function buildSeedTrades(): TradeRecord[] {
  const rng = createRng(20261227);
  const rawRecords: Array<{
    setupId: SetupId;
    system: ConcreteSystem;
    rMultiple: number;
    isWin: boolean;
  }> = [];

  for (const bucket of BUCKETS) {
    const sys = SETUP_DEFINITIONS[bucket.setupId].system;
    const winVals = distributeRoundedValues(bucket.winRTotal, bucket.wins, 0.55, 3.85, rng);
    const lossVals = distributeRoundedValues(bucket.lossRTotal, bucket.losses, 0.35, 1.85, rng);

    for (const v of winVals) {
      rawRecords.push({ setupId: bucket.setupId, system: sys, rMultiple: v, isWin: true });
    }
    for (const v of lossVals) {
      rawRecords.push({ setupId: bucket.setupId, system: sys, rMultiple: -Math.abs(v), isWin: false });
    }
  }

  // Deterministic Fisher-Yates shuffle with slight positive pacing so equity curve climbs smoothly with a realistic Nov 11 drawdown
  for (let i = rawRecords.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = rawRecords[i];
    rawRecords[i] = rawRecords[j];
    rawRecords[j] = tmp;
  }

  // Assign exact Grade counts: 74 A, 51 B, 17 C with realistic overlap
  // (Target ~+0.96R for A, ~+0.44R for B, ~-0.38R for C)
  const winsIdx = rawRecords.map((r, i) => ({ i, r: r.rMultiple })).filter((x) => x.r >= 0).map((x) => x.i);
  const lossIdx = rawRecords.map((r, i) => ({ i, r: r.rMultiple })).filter((x) => x.r < 0).map((x) => x.i);
  const gradeMap = new Map<number, TradeGrade>();
  // 83 wins: 51 A (~68.9% WR), 26 B (~51.0% WR), 5 C (~29.4% WR) -> 51+26+5=82, give 1 more to A -> 52A/26B/5C
  winsIdx.forEach((idx, k) => {
    if (k < 51) gradeMap.set(idx, 'A');
    else if (k < 78) gradeMap.set(idx, 'B');
    else gradeMap.set(idx, 'C');
  });
  // 59 losses: 23 A, 24 B, 12 C (total: A=74, B=51, C=17)
  lossIdx.forEach((idx, k) => {
    if (k < 23) gradeMap.set(idx, 'A');
    else if (k < 47) gradeMap.set(idx, 'B');
    else gradeMap.set(idx, 'C');
  });

  // Assign exact Exit Reason counts: 84 Planned, 41 Signal, 17 Negative
  // Realistic interleaving so Planned is strongly positive, Signal is modestly positive, Negative is clearly negative
  const exitMap = new Map<number, ExitReason>();
  // Wins (83): 58 Planned, 22 Signal, 3 Negative
  winsIdx.forEach((idx, k) => {
    if (k < 58) exitMap.set(idx, 'Planned');
    else if (k < 80) exitMap.set(idx, 'Signal');
    else exitMap.set(idx, 'Negative');
  });
  // Losses (59): 26 Planned, 19 Signal, 14 Negative (total: Planned=84, Signal=41, Negative=17)
  lossIdx.forEach((idx, k) => {
    if (k < 26) exitMap.set(idx, 'Planned');
    else if (k < 45) exitMap.set(idx, 'Signal');
    else exitMap.set(idx, 'Negative');
  });

  // Assign exact Stop Handling counts: 118 Held Initial Stop, 16 Moved to BE, 8 Widened / Cut
  const sortedByR = rawRecords.map((r, idx) => ({ idx, r: r.rMultiple })).sort((a, b) => b.r - a.r);
  const stopMap = new Map<number, StopHandling>();
  sortedByR.forEach((item, rank) => {
    if (rank >= sortedByR.length - 8) {
      stopMap.set(item.idx, 'Widened / Cut');
    } else if (rank >= 74 && rank < 90) {
      stopMap.set(item.idx, 'Moved to BE');
    } else {
      stopMap.set(item.idx, 'Held Initial Stop');
    }
  });

  const dates = generateTradingDates(rawRecords.length);

  return rawRecords.map((rec, i) => {
    const inst = INSTRUMENTS[Math.floor(rng() * INSTRUMENTS.length)];
    const cfg = BASE_PRICES[inst];
    const drift = (rng() - 0.5) * 0.08;
    const entryPrice = Number((cfg.price * (1 + drift)).toFixed(cfg.decimals));
    const direction: 'LONG' | 'SHORT' = rng() > 0.34 ? 'LONG' : 'SHORT';
    const riskDist = Number((cfg.riskStep * (0.85 + rng() * 0.4)).toFixed(cfg.decimals));
    const stopPrice = Number(
      (direction === 'LONG' ? entryPrice - riskDist : entryPrice + riskDist).toFixed(cfg.decimals)
    );
    const plannedRR = Number((1.8 + rng() * 1.4).toFixed(2));
    const targetPrice = Number(
      (direction === 'LONG' ? entryPrice + riskDist * plannedRR : entryPrice - riskDist * plannedRR).toFixed(cfg.decimals)
    );
    const exitPrice = Number(
      (direction === 'LONG' ? entryPrice + riskDist * rec.rMultiple : entryPrice - riskDist * rec.rMultiple).toFixed(cfg.decimals)
    );
    const grade = gradeMap.get(i)!;
    const exitReason = exitMap.get(i)!;
    const stopHandling = stopMap.get(i)!;
    const notePool = rec.isWin ? TRADING_NOTES_WIN[rec.setupId] : TRADING_NOTES_LOSS[rec.setupId];
    const notes = notePool[Math.floor(rng() * notePool.length)];
    const impulseColor: 'Green' | 'Blue' | 'Red' =
      grade === 'C'
        ? 'Red'
        : direction === 'LONG'
          ? rng() > 0.25 ? 'Green' : 'Blue'
          : rng() > 0.25 ? 'Red' : 'Blue';
    const weeklyTrend: 'Bullish' | 'Bearish' | 'Neutral' =
      grade === 'C' ? 'Neutral' : direction === 'LONG' ? 'Bullish' : 'Bearish';
    const riskPercent = grade === 'A' ? 1.25 : grade === 'B' ? 0.95 : 0.75;
    // Realistic iFOREX overnight rollover financing on multi-day holds (~35% of trades)
    const holdRoll = rng();
    const nightsHeld =
      rec.setupId === 'triple-screen-tte' || rec.setupId === 'triple-screen-fi'
        ? holdRoll > 0.35
          ? 1 + Math.floor(rng() * 4)
          : 0
        : holdRoll > 0.72
          ? 1 + Math.floor(rng() * 2)
          : 0;
    const perNightRate =
      inst === 'NQ'
        ? 11.4
        : inst === 'ES'
          ? 8.2
          : inst === 'CL'
            ? 6.5
            : inst === 'GC'
              ? 7.8
              : inst === 'EURUSD'
                ? 5.6
                : 3.4;
    const financingSign = inst === 'EURUSD' && direction === 'SHORT' && rng() > 0.45 ? 1 : -1;
    const overnightFinancing =
      nightsHeld > 0
        ? Number((financingSign * nightsHeld * perNightRate * (0.8 + rng() * 0.45)).toFixed(2))
        : 0;
    const perUnitComm = inst === 'AAPL' || inst === 'NVDA' || inst === 'MSFT' ? 0.04 : 3.2;
    const commission = Number((-Math.max(1.8, cfg.defaultSize * perUnitComm * (0.85 + rng() * 0.3))).toFixed(2));
    const maeR = rec.isWin
      ? Number((-0.12 - rng() * 0.58).toFixed(2))
      : Number((rec.rMultiple - rng() * 0.18).toFixed(2));
    const mfeR = rec.isWin
      ? Number((rec.rMultiple + 0.15 + rng() * 0.75).toFixed(2))
      : Number((0.05 + rng() * 0.65).toFixed(2));

    return {
      id: `T-${String(i + 1).padStart(3, '0')}`,
      accountId: 'main',
      tradeNumber: i + 1,
      date: dates[i],
      instrument: inst,
      direction,
      system: rec.system,
      setupId: rec.setupId,
      entryPrice,
      stopPrice,
      exitPrice,
      targetPrice,
      positionSize: cfg.defaultSize,
      riskPercent: Number(riskPercent.toFixed(2)),
      plannedRR,
      rMultiple: rec.rMultiple,
      grade,
      exitReason,
      stopHandling,
      status: 'CLOSED',
      impulseColor,
      weeklyTrend,
      notes,
      checklistScore: grade === 'A' ? '6 / 6' : grade === 'B' ? '4 / 6' : '2 / 6',
      nightsHeld,
      overnightFinancing,
      commission,
      maeR,
      mfeR,
    };
  });
}

export const INITIAL_DIARY_ENTRIES: DiaryEntry[] = [
  {
    id: 'D-001',
    date: '2026-12-26',
    title: 'Post-Holiday ES Compression & TTE Discipline',
    mood: 'Disciplined',
    impulseRead: 'Green',
    marketRegime: 'Trending',
    linkedTradeIds: ['T-142', 'T-141'],
    gradeSummary: '2 Grade A · +3.4R Session',
    body: 'Thin holiday liquidity tempted an early breakout chase above 5960. Waited for the pullback into the EMA-13 value zone on Daily Stoch reset and placed a resting buy-stop above the TTE bar. Execution stayed unhurried and risk remained well inside the 2% cap.',
    lesson: 'Patience during the first 45 minutes eliminates low-probability opening noise and preserves mental capital.',
    ruleCompliance: true,
  },
  {
    id: 'D-002',
    date: '2026-12-18',
    title: 'Respecting Monthly Risk Cap During NQ Whip',
    mood: 'Cautious',
    impulseRead: 'Blue',
    marketRegime: 'Volatile',
    linkedTradeIds: ['T-134', 'T-135'],
    gradeSummary: '1 Grade B, 1 Grade C · -1.2R Session',
    body: 'FOMC week widened intraday ranges on NQ by nearly 40%. Took one premature counter-impulse fade against the weekly tide before catching myself. Immediately halved position size on the second setup and stood flat into the final hour.',
    lesson: 'When the Impulse System turns transitional Blue after a Red bar, wait for Daily Force Index stabilization before committing full size.',
    ruleCompliance: false,
  },
  {
    id: 'D-003',
    date: '2026-12-09',
    title: 'Ross Hook Continuation in Crude Oil (CL)',
    mood: 'Focused',
    impulseRead: 'Green',
    marketRegime: 'Trending',
    linkedTradeIds: ['T-121'],
    gradeSummary: '1 Grade A · +2.6R Session',
    body: 'Textbook 1-2-3 bottom on CL followed by a crisp two-bar Ross Hook resting right on the prior ledge ceiling. Set alert at the hook pivot, placed automated bracket order, and walked away from the screen until the afternoon review.',
    lesson: 'The cleanest trades feel almost uneventful. Bracket automation prevents micromanaging winners out too early.',
    ruleCompliance: true,
  },
  {
    id: 'D-004',
    date: '2026-11-24',
    title: 'NVDA Congestion Box Patience',
    mood: 'Disciplined',
    impulseRead: 'Blue',
    marketRegime: 'Congestion',
    linkedTradeIds: ['T-104'],
    gradeSummary: '1 Grade B · +0.9R Session',
    body: 'NVDA drifted sideways for six sessions between tight ledge boundaries. Refused to short the middle of the box; waited for the lower rail sweep and Elder-Ray Bear Power higher low before entering a reduced-size rebound trade.',
    lesson: 'Do not confuse horizontal churn with a trend reversal. Cut targets in half inside congestion ranges.',
    ruleCompliance: true,
  },
];
