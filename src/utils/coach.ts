import {
  AccountSettings,
  DailyReviewEntry,
  DevilsAdvocateReport,
  DiaryEntry,
  LifeIndexEntry,
  MissedTradeRecord,
  PeriodDebriefReport,
  SavedCoachDebrief,
  SetupId,
  TradeCritiqueReport,
  TradeDirection,
  TradeGrade,
  TradeRecord,
  TradingSystem,
  WeeklyReviewEntry,
} from '../types';
import { SETUP_DEFINITIONS } from '../data/seedTrades';
import {
  computeExitBreakdown,
  computeGradeBreakdown,
  computeInstrumentBreakdown,
  computeSessionBreakdown,
  computeSetupMatrix,
  computeStopHandlingBreakdown,
  computeSystemMetrics,
  getTradingSession,
} from './analytics';
import { getLifeIndexGate, lifeIndexToReadiness } from './tradingRules';
import { listScreenshots } from './screenshots';
import { supabase } from './supabase';

const COACH_HISTORY_KEY = 'meridian-ledger-coach-history-v1';
const MAX_SAVED_DEBRIEFS = 25;

export interface CoachImagePayload {
  label: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  data: string;
}

export interface CoachApiResult<T> {
  ok: true;
  generatedAt: string;
  report: T;
}

export interface CoachApiError {
  ok: false;
  error: string;
  status: number;
  unconfigured?: boolean;
}

const CANONICAL_RULEBOOK_SUMMARY = {
  tripleScreen: 'Screen 1 sets tide (MACD-H/EMA-13); Screen 2 finds wave/pullback to value; Screen 3 times entry.',
  impulseSystem: 'Never buy on Red bars; never short on Green bars. Blue after opposite color grants permission.',
  joeRoss: '1-2-3 High/Low, Ross Hook continuation, Traders Trick Entry (TTE), Ledges (3-10 bars), Ranges (21+ bars with 0.146/0.236 envelopes).',
  hybridHonesty: 'If logging a Combined trade, confirm both Ross alone and Elder alone would independently justify entry.',
  lifeIndexGates: '32-40 Optimal (full risk), 24-31 Good (standard), 16-23 Marginal (50% size, A-grade only), 0-15 Poor (stand aside).',
};

function trimText(value: string | undefined, maxLen = 280): string | undefined {
  if (!value) return undefined;
  const cleaned = value.trim().replace(/\s+/g, ' ');
  if (!cleaned) return undefined;
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

function summarizeTradeForCoach(t: TradeRecord) {
  return {
    id: t.id,
    date: t.date,
    closedDate: t.closedDate,
    instrument: t.instrument,
    direction: t.direction,
    system: t.system,
    setup: SETUP_DEFINITIONS[t.setupId]?.name ?? t.setupId,
    session: t.sessionLabel ?? getTradingSession(t.entryTime) ?? undefined,
    timeframe: t.timeframe,
    status: t.status,
    r: t.rMultiple,
    plannedRR: t.plannedRR,
    riskPct: t.riskPercent,
    grade: t.grade,
    exitReason: t.exitReason,
    originalExit: trimText(t.originalExitReason, 80),
    stopHandling: t.stopHandling,
    ruleCompliant: t.ruleCompliant,
    impulse: t.impulseColor,
    weeklyTrend: t.weeklyTrend,
    maeR: t.maeR,
    mfeR: t.mfeR,
    lifeIndexTotal: t.lifeIndexTotal,
    readiness: t.readinessScore,
    emoPre: t.emoPre,
    emoPost: t.emoPost,
    tags: t.tags?.slice(0, 6),
    thesis: trimText(t.entryThesis, 180),
    notes: trimText(t.notes, 260),
    hasChartLinks: Boolean(t.chartLinks?.length || (t.screenshotCount ?? 0) > 0),
  };
}

export function buildDebriefPayload(params: {
  trades: TradeRecord[];
  diaryEntries: DiaryEntry[];
  missedTrades: MissedTradeRecord[];
  lifeIndexEntries: LifeIndexEntry[];
  dailyReviews?: DailyReviewEntry[];
  weeklyReviews?: WeeklyReviewEntry[];
  settings: AccountSettings;
  activeSystem: TradingSystem;
  periodLabel: string;
}) {
  const {
    trades,
    diaryEntries,
    missedTrades,
    lifeIndexEntries,
    dailyReviews = [],
    weeklyReviews = [],
    settings,
    activeSystem,
    periodLabel,
  } = params;

  const closedTrades = trades.filter((t) => t.status === 'CLOSED');
  const metrics = computeSystemMetrics(trades, activeSystem, settings.accountEquity, settings.equityBasis);

  // Pick up to 75 most recent trades so payload stays fast & compact
  const recentTrades = trades
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 75)
    .map(summarizeTradeForCoach);

  const missedSummary = {
    total: missedTrades.length,
    disciplineSaves: missedTrades.filter((m) => m.disciplineSave).length,
    missedWinners: missedTrades.filter((m) => m.outcome === 'Winner').length,
    avoidedLosers: missedTrades.filter((m) => m.outcome === 'Loser').length,
    recent: missedTrades
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 20)
      .map((m) => ({
        date: m.date,
        instrument: m.instrument,
        direction: m.direction,
        setup: SETUP_DEFINITIONS[m.setupId]?.name ?? m.setupId,
        outcome: m.outcome,
        hypotheticalR: m.hypotheticalR,
        reason: m.reason,
        disciplineSave: m.disciplineSave,
        notes: trimText(m.notes, 180),
      })),
  };

  const emotionTransitions: Record<string, { count: number; totalR: number }> = {};
  for (const t of closedTrades) {
    if (!t.emoPre && !t.emoPost) continue;
    const key = `${t.emoPre ?? 'Unknown'} -> ${t.emoPost ?? 'Unknown'}`;
    if (!emotionTransitions[key]) emotionTransitions[key] = { count: 0, totalR: 0 };
    emotionTransitions[key].count += 1;
    emotionTransitions[key].totalR = Number((emotionTransitions[key].totalR + t.rMultiple).toFixed(2));
  }

  return {
    periodLabel,
    activeSystem,
    riskPolicy: {
      tradeCapPct: settings.tradeCapPct,
      monthlyCapPct: settings.monthlyCapPct,
      dailyLossLimitPct: settings.dailyLossLimitPct,
      maxDrawdownLimitPct: settings.maxDrawdownLimitPct,
      defaultRiskPct: settings.defaultRiskPct,
      broker: settings.brokerName,
    },
    rulebook: CANONICAL_RULEBOOK_SUMMARY,
    deterministicStats: {
      totalTrades: trades.length,
      closedTrades: closedTrades.length,
      openTrades: trades.length - closedTrades.length,
      netR: Number(metrics.endR.toFixed(2)),
      netEndR: Number(metrics.netEndR.toFixed(2)),
      expectancyR: Number(metrics.expectancy.toFixed(2)),
      winRatePct: Number(metrics.winRate.toFixed(1)),
      profitFactor: Number.isFinite(metrics.profitFactor) ? Number(metrics.profitFactor.toFixed(2)) : null,
      maxDrawdownR: Number(metrics.maxDrawdownR.toFixed(2)),
      totalCostsDollars: Number(metrics.totalCosts.toFixed(2)),
      financingDragPct: Number(metrics.financingDragPct.toFixed(1)),
      bySetup: computeSetupMatrix(trades, activeSystem).map((s) => ({
        name: s.name,
        n: s.count,
        winRatePct: Number(s.winRate.toFixed(1)),
        expectancyR: Number(s.expectancy.toFixed(2)),
      })),
      byGrade: computeGradeBreakdown(trades).map((g) => ({
        grade: g.key,
        n: g.count,
        winRatePct: Number(g.winRate.toFixed(1)),
        avgR: Number(g.expectancy.toFixed(2)),
      })),
      bySession: computeSessionBreakdown(trades, settings.accountEquity, settings.equityBasis).map((s) => ({
        session: s.session,
        n: s.count,
        winRatePct: Number(s.winRate.toFixed(1)),
        avgR: Number(s.expectancy.toFixed(2)),
      })),
      byStopHandling: computeStopHandlingBreakdown(trades).map((s) => ({
        label: s.key,
        n: s.count,
        winRatePct: Number(s.winRate.toFixed(1)),
        avgR: Number(s.expectancy.toFixed(2)),
      })),
      byExitReason: computeExitBreakdown(trades).map((s) => ({
        label: s.key,
        n: s.count,
        avgR: Number(s.expectancy.toFixed(2)),
      })),
      byInstrument: computeInstrumentBreakdown(trades, settings.accountEquity, settings.equityBasis)
        .slice(0, 12)
        .map((i) => ({
          instrument: i.instrument,
          n: i.count,
          winRatePct: Number(i.winRate.toFixed(1)),
          netR: Number(i.totalR.toFixed(2)),
        })),
      emotionTransitions,
    },
    tradesSample: recentTrades,
    tradesOmittedCount: Math.max(0, trades.length - recentTrades.length),
    diaryEntries: diaryEntries
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 20)
      .map((d) => ({
        date: d.date,
        mood: d.mood,
        impulse: d.impulseRead,
        regime: d.marketRegime,
        ruleCompliance: d.ruleCompliance,
        lesson: trimText(d.lesson, 200),
        body: trimText(d.body, 220),
      })),
    lifeIndexRecent: lifeIndexEntries
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 20)
      .map((l) => ({
        date: l.date,
        total: l.total,
        readiness: lifeIndexToReadiness(l.total),
        gate: getLifeIndexGate(l.total).label,
      })),
    dailyReviewsRecent: dailyReviews
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 10)
      .map((r) => ({
        date: r.date,
        followedPlan: r.followedPlan,
        bestExecution: trimText(r.bestExecution, 140),
        biggestMistake: trimText(r.biggestMistake, 140),
        tomorrowFocus: trimText(r.tomorrowFocus, 140),
      })),
    weeklyReviewsRecent: weeklyReviews
      .slice()
      .sort((a, b) => b.weekStart.localeCompare(a.weekStart))
      .slice(0, 6)
      .map((r) => ({
        weekStart: r.weekStart,
        weekEnd: r.weekEnd,
        grade: r.grade,
        netR: r.netR,
        compliancePct: r.compliancePct,
        keyWins: trimText(r.wins, 160),
        keyMistakes: trimText(r.mistakes, 160),
        nextWeekPlan: trimText(r.nextWeekPlan, 160),
      })),
    missedSetups: missedSummary,
  };
}

export function buildTradeCritiquePayload(
  trade: TradeRecord,
  allTrades: TradeRecord[],
  settings: AccountSettings,
  externalSkippedLabels: string[] = []
) {
  const peersSameSetup = allTrades.filter(
    (t) => t.id !== trade.id && t.status === 'CLOSED' && t.setupId === trade.setupId
  );
  const peersSameInst = allTrades.filter(
    (t) => t.id !== trade.id && t.status === 'CLOSED' && t.instrument === trade.instrument
  );
  const peerAvg = (list: TradeRecord[]) =>
    list.length > 0 ? Number((list.reduce((s, t) => s + t.rMultiple, 0) / list.length).toFixed(2)) : null;
  const peerWinRate = (list: TradeRecord[]) =>
    list.length > 0
      ? Number(((list.filter((t) => t.rMultiple >= 0).length / list.length) * 100).toFixed(1))
      : null;

  // Pick compact non-bloated subset of importedMeta for rule-focused critique
  const compactMeta: Record<string, string> = {};
  if (trade.importedMeta) {
    Object.entries(trade.importedMeta).forEach(([k, v]) => {
      if (k.includes('(raw)')) return;
      if (Object.keys(compactMeta).length >= 24) return;
      compactMeta[k] = v.length > 80 ? `${v.slice(0, 80)}…` : v;
    });
  }

  return {
    rulebook: CANONICAL_RULEBOOK_SUMMARY,
    riskPolicy: {
      tradeCapPct: settings.tradeCapPct,
      monthlyCapPct: settings.monthlyCapPct,
      defaultRiskPct: settings.defaultRiskPct,
    },
    trade: {
      ...summarizeTradeForCoach(trade),
      entryPrice: trade.entryPrice,
      stopPrice: trade.stopPrice,
      exitPrice: trade.exitPrice,
      targetPrice: trade.targetPrice,
      positionSize: trade.positionSize,
      timeframeStack: trade.timeframeStack,
      elderStrategy: trade.elderStrategy,
      apgarScore: trade.apgarScore,
      hybridHonestyPassed: trade.hybridHonestyPassed,
      checklistScore: trade.checklistScore,
      overnightFinancing: trade.overnightFinancing,
      commission: trade.commission,
      reportedPnl: trade.reportedPnl,
      extraSetupDetails: Object.keys(compactMeta).length > 0 ? compactMeta : undefined,
      externalChartsUnavailableForVision:
        externalSkippedLabels.length > 0 ? externalSkippedLabels : undefined,
    },
    peerContext: {
      sameSetup: {
        n: peersSameSetup.length,
        winRatePct: peerWinRate(peersSameSetup),
        avgR: peerAvg(peersSameSetup),
      },
      sameInstrument: {
        n: peersSameInst.length,
        winRatePct: peerWinRate(peersSameInst),
        avgR: peerAvg(peersSameInst),
      },
    },
  };
}

export interface DevilsAdvocateDraft {
  instrument: string;
  direction: TradeDirection;
  setupId: SetupId;
  system: string;
  session?: string;
  timeframeStack?: string;
  impulseColor: 'Green' | 'Blue' | 'Red';
  higherImpulse?: string;
  intermediateImpulse?: string;
  elderStrategy?: string;
  riskPercent: number;
  plannedRR: number;
  computedGrade: TradeGrade;
  checklistPassed: number;
  checklistTotal: number;
  lifeIndexTotal?: number;
  apgarScore?: number;
  dualImpulseVeto?: boolean;
  notes: string;
}

export function buildDevilsAdvocatePayload(
  draft: DevilsAdvocateDraft,
  trades: TradeRecord[],
  settings: AccountSettings
) {
  const closed = trades.filter((t) => t.status === 'CLOSED');
  const sliceStats = (list: TradeRecord[]) => ({
    n: list.length,
    wins: list.filter((t) => t.rMultiple >= 0).length,
    losses: list.filter((t) => t.rMultiple < 0).length,
    winRatePct:
      list.length > 0
        ? Number(((list.filter((t) => t.rMultiple >= 0).length / list.length) * 100).toFixed(1))
        : null,
    avgR:
      list.length > 0
        ? Number((list.reduce((s, t) => s + t.rMultiple, 0) / list.length).toFixed(2))
        : null,
    netR: Number(list.reduce((s, t) => s + t.rMultiple, 0).toFixed(2)),
    recentIds: list
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6)
      .map((t) => `${t.id}(${t.rMultiple >= 0 ? '+' : ''}${t.rMultiple}R)`),
  });

  const sameSetup = closed.filter((t) => t.setupId === draft.setupId);
  const sameInst = closed.filter((t) => t.instrument === draft.instrument);
  const sameImpulseDir = closed.filter(
    (t) => t.impulseColor === draft.impulseColor && t.direction === draft.direction
  );
  const sameGrade = closed.filter((t) => t.grade === draft.computedGrade);
  const sameSession = draft.session
    ? closed.filter((t) => (t.sessionLabel ?? getTradingSession(t.entryTime)) === draft.session)
    : [];
  const worstRecentLosses = closed
    .filter((t) => t.rMultiple < 0)
    .sort((a, b) => a.rMultiple - b.rMultiple)
    .slice(0, 5)
    .map(summarizeTradeForCoach);

  return {
    rulebook: CANONICAL_RULEBOOK_SUMMARY,
    riskPolicy: {
      tradeCapPct: settings.tradeCapPct,
      monthlyCapPct: settings.monthlyCapPct,
      defaultRiskPct: settings.defaultRiskPct,
    },
    plannedTrade: {
      ...draft,
      setupName: SETUP_DEFINITIONS[draft.setupId]?.name ?? draft.setupId,
      notes: trimText(draft.notes, 240),
    },
    historicalSlices: {
      allClosed: sliceStats(closed),
      sameSetup: sliceStats(sameSetup),
      sameInstrument: sliceStats(sameInst),
      sameImpulseAndDirection: sliceStats(sameImpulseDir),
      sameGrade: sliceStats(sameGrade),
      sameSession: draft.session ? sliceStats(sameSession) : null,
    },
    worstPastLosses: worstRecentLosses,
  };
}

function parseDataUrl(dataUrl: string): { mimeType: CoachImagePayload['mimeType']; data: string } | null {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  return {
    mimeType: match[1] as CoachImagePayload['mimeType'],
    data: match[2],
  };
}

async function fetchExternalImageAsBase64(url: string): Promise<{ mimeType: CoachImagePayload['mimeType']; data: string } | null> {
  try {
    const resp = await fetch(url, { mode: 'cors' });
    if (!resp.ok) return null;
    const contentType = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(contentType)) return null;
    const blob = await resp.blob();
    if (blob.size > 3_500_000) return null;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('read error'));
      reader.readAsDataURL(blob);
    });
    return parseDataUrl(dataUrl);
  } catch {
    return null;
  }
}

export async function extractImagesForTrade(
  trade: TradeRecord,
  maxImages = 3
): Promise<{ images: CoachImagePayload[]; skippedExternalLabels: string[] }> {
  const images: CoachImagePayload[] = [];
  const skippedExternalLabels: string[] = [];

  const localShots = await listScreenshots(`trade:${trade.id}`);
  for (const shot of localShots) {
    if (images.length >= maxImages) break;
    const parsed = parseDataUrl(shot.dataUrl);
    if (parsed) {
      images.push({
        label: shot.label || 'Trade Screenshot',
        ...parsed,
      });
    }
  }

  if (trade.chartLinks && images.length < maxImages) {
    for (const link of trade.chartLinks) {
      if (!link.isImage) continue;
      if (images.length >= maxImages) break;
      const fetched = await fetchExternalImageAsBase64(link.url);
      if (fetched) {
        images.push({
          label: link.label,
          ...fetched,
        });
      } else {
        skippedExternalLabels.push(link.label);
      }
    }
  }

  return { images, skippedExternalLabels };
}

type CoachAuthorization =
  | { ok: true; authorization: string }
  | { ok: false; status: number; error: string };

async function getCoachAuthorization(): Promise<CoachAuthorization> {
  if (!supabase) {
    return {
      ok: false,
      status: 503,
      error: 'AI Coach requires Supabase sign-in to be configured.',
    };
  }
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      return {
        ok: false,
        status: 401,
        error: 'Unable to verify your sign-in. Please sign in again.',
      };
    }
    if (!data.session) {
      return { ok: false, status: 401, error: 'Sign in to your journal to use AI Coach.' };
    }
    return { ok: true, authorization: `Bearer ${data.session.access_token}` };
  } catch {
    return {
      ok: false,
      status: 401,
      error: 'Unable to verify your sign-in. Please sign in again.',
    };
  }
}

export async function checkCoachAvailability(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  const auth = await getCoachAuthorization();
  if (!auth.ok) return false;
  try {
    const resp = await fetch('/api/coach/status', {
      method: 'GET',
      headers: { Authorization: auth.authorization },
    });
    if (!resp.ok) return false;
    const data = (await resp.json()) as { configured?: boolean };
    return Boolean(data.configured);
  } catch {
    return false;
  }
}

async function postCoach<T>(
  mode: 'debrief' | 'trade-critique' | 'devils-advocate',
  payload: Record<string, unknown>,
  images: CoachImagePayload[] = []
): Promise<CoachApiResult<T> | CoachApiError> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      status: 0,
      error: 'You are currently offline. AI Review Coach requires an internet connection.',
    };
  }
  const auth = await getCoachAuthorization();
  if (!auth.ok) {
    return { ok: false, status: auth.status, error: auth.error };
  }
  try {
    const resp = await fetch('/api/coach', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: auth.authorization,
      },
      body: JSON.stringify({ mode, payload, images }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      generatedAt?: string;
      report?: T;
    };
    if (!resp.ok || !data.report) {
      return {
        ok: false,
        status: resp.status,
        unconfigured: data.code === 'COACH_UNCONFIGURED',
        error: data.error || 'AI Review Coach could not complete this request.',
      };
    }
    return {
      ok: true,
      generatedAt: data.generatedAt || new Date().toISOString(),
      report: data.report,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      error: 'Could not reach the review service. Please try again.',
    };
  }
}

export function requestPeriodDebrief(payload: Record<string, unknown>) {
  return postCoach<PeriodDebriefReport>('debrief', payload);
}

export function requestTradeCritique(
  payload: Record<string, unknown>,
  images: CoachImagePayload[] = []
) {
  return postCoach<TradeCritiqueReport>('trade-critique', payload, images);
}

export function requestDevilsAdvocate(payload: Record<string, unknown>) {
  return postCoach<DevilsAdvocateReport>('devils-advocate', payload);
}

export function loadSavedDebriefs(): SavedCoachDebrief[] {
  try {
    const raw = localStorage.getItem(COACH_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedCoachDebrief[]) : [];
  } catch {
    return [];
  }
}

export function saveDebriefToHistory(entry: SavedCoachDebrief): SavedCoachDebrief[] {
  const existing = loadSavedDebriefs();
  const next = [entry, ...existing.filter((d) => d.id !== entry.id)].slice(0, MAX_SAVED_DEBRIEFS);
  try {
    localStorage.setItem(COACH_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return next;
}

export function deleteSavedDebrief(id: string): SavedCoachDebrief[] {
  const next = loadSavedDebriefs().filter((d) => d.id !== id);
  try {
    localStorage.setItem(COACH_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors gracefully
  }
  return next;
}
