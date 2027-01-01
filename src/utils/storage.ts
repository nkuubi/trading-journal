import {
  AccountSettings,
  CashFlowRecord,
  DailyReviewEntry,
  DiaryEntry,
  InstrumentSpec,
  JournalGoals,
  LifeIndexEntry,
  MissedTradeRecord,
  PropAccount,
  TradeRecord,
  WatchlistItem,
  WeeklyReviewEntry,
} from '../types';
import { buildSeedTrades, INITIAL_DIARY_ENTRIES } from '../data/seedTrades';

const TRADES_KEY = 'meridian-ledger-trades-v1';
const DIARY_KEY = 'meridian-ledger-diary-v1';
const SETTINGS_KEY = 'meridian-ledger-settings-v1';
const ACCOUNTS_KEY = 'meridian-ledger-accounts-v1';
const INSTRUMENTS_KEY = 'meridian-ledger-custom-instruments-v1';
const CASH_FLOWS_KEY = 'meridian-ledger-cashflows-v1';
const WATCHLIST_KEY = 'meridian-ledger-watchlist-v1';
const LIFE_INDEX_KEY = 'meridian-ledger-lifeindex-v1';
const GOALS_KEY = 'meridian-ledger-goals-v1';
const DAILY_REVIEWS_KEY = 'meridian-ledger-daily-reviews-v1';
const WEEKLY_REVIEWS_KEY = 'meridian-ledger-weekly-reviews-v1';
const MISSED_TRADES_KEY = 'meridian-ledger-missed-trades-v1';
const AUTO_SYNC_KEY = 'meridian-ledger-auto-sync-v1';
const UPDATED_KEY = 'meridian-ledger-updated-v1';

export function getDefaultGoals(accountId: string): JournalGoals {
  return {
    accountId,
    weeklyRTarget: 3,
    monthlyRTarget: 10,
    maxTradesPerWeek: 8,
    targetWinRatePct: 48,
    complianceTargetPct: 90,
    focusNote: 'Wait for Triple Screen alignment and keep risk within 2%/6% limits.',
  };
}

export const DEFAULT_ACCOUNTS: PropAccount[] = [
  {
    id: 'main',
    name: 'iFOREX Funded 100K',
    brokerName: 'iFOREX',
    phase: 'Funded',
    currency: 'USD',
    accountEquity: 100000,
    defaultRiskPct: 1.25,
    tradeCapPct: 2.0,
    monthlyCapPct: 6.0,
    dailyLossLimitPct: 5.0,
    maxDrawdownLimitPct: 10.0,
    drawdownMode: 'static',
    profitTargetPct: 10.0,
    minTradingDays: 4,
    consistencyRulePct: 40,
    ruinThresholdPct: 20,
    displayUnit: 'R',
    equityBasis: 'compounding',
  },
];

export const DEFAULT_ACCOUNT_SETTINGS: AccountSettings = {
  activeAccountId: 'main',
  accountEquity: 100000,
  defaultRiskPct: 1.25,
  monthlyCapPct: 6.0,
  tradeCapPct: 2.0,
  dailyLossLimitPct: 5.0,
  maxDrawdownLimitPct: 10.0,
  drawdownMode: 'static',
  profitTargetPct: 10.0,
  minTradingDays: 4,
  consistencyRulePct: 40,
  ruinThresholdPct: 20,
  displayUnit: 'R',
  equityBasis: 'compounding',
  currency: 'USD',
  brokerName: 'iFOREX',
};

export interface StorageResult {
  ok: boolean;
  error?: string;
}

function handleWriteError(err: unknown): StorageResult {
  const isQuota =
    err instanceof DOMException &&
    (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
  return {
    ok: false,
    error: isQuota
      ? 'Browser storage quota is full. Export a JSON backup now to avoid losing changes.'
      : 'Unable to save to browser storage. Export a JSON backup to keep your changes safe.',
  };
}

export function loadTrades(): TradeRecord[] {
  try {
    const raw = localStorage.getItem(TRADES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fallback to seed data if storage is unavailable or corrupted
  }
  const seeded = buildSeedTrades();
  saveTrades(seeded);
  return seeded;
}

export function saveTrades(trades: TradeRecord[]): StorageResult {
  try {
    localStorage.setItem(TRADES_KEY, JSON.stringify(trades));
    localStorage.setItem(UPDATED_KEY, new Date().toISOString());
    return { ok: true };
  } catch (err) {
    return handleWriteError(err);
  }
}

export function loadDiaryEntries(): DiaryEntry[] {
  try {
    const raw = localStorage.getItem(DIARY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Fallback to initial entries
  }
  saveDiaryEntries(INITIAL_DIARY_ENTRIES);
  return INITIAL_DIARY_ENTRIES;
}

export function saveDiaryEntries(entries: DiaryEntry[]): StorageResult {
  try {
    localStorage.setItem(DIARY_KEY, JSON.stringify(entries));
    return { ok: true };
  } catch (err) {
    return handleWriteError(err);
  }
}

export function loadAccounts(): PropAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((a: Partial<PropAccount>) => ({
          ...DEFAULT_ACCOUNTS[0],
          ...a,
          id: typeof a.id === 'string' && a.id ? a.id : 'main',
          name: typeof a.name === 'string' && a.name ? a.name : 'Trading Account',
        }));
      }
    }
  } catch {
    // Fallback to default
  }
  const legacy = loadAccountSettings();
  const seeded: PropAccount[] = [
    {
      ...DEFAULT_ACCOUNTS[0],
      brokerName: legacy.brokerName,
      currency: legacy.currency,
      accountEquity: legacy.accountEquity,
      defaultRiskPct: legacy.defaultRiskPct,
      tradeCapPct: legacy.tradeCapPct,
      monthlyCapPct: legacy.monthlyCapPct,
      dailyLossLimitPct: legacy.dailyLossLimitPct,
      maxDrawdownLimitPct: legacy.maxDrawdownLimitPct,
      drawdownMode: legacy.drawdownMode,
      profitTargetPct: legacy.profitTargetPct,
      minTradingDays: legacy.minTradingDays,
      consistencyRulePct: legacy.consistencyRulePct,
      ruinThresholdPct: legacy.ruinThresholdPct,
      displayUnit: legacy.displayUnit,
      equityBasis: legacy.equityBasis,
    },
  ];
  saveAccounts(seeded);
  return seeded;
}

export function saveAccounts(accounts: PropAccount[]): StorageResult {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
    return { ok: true };
  } catch (err) {
    return handleWriteError(err);
  }
}

export function loadCustomInstruments(): InstrumentSpec[] {
  try {
    const raw = localStorage.getItem(INSTRUMENTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (i): i is InstrumentSpec =>
            Boolean(i && typeof i.symbol === 'string' && typeof i.pointValue === 'number' && i.pointValue > 0)
        );
      }
    }
  } catch {
    // Fallback empty
  }
  return [];
}

export function saveCustomInstruments(instruments: InstrumentSpec[]): StorageResult {
  try {
    localStorage.setItem(INSTRUMENTS_KEY, JSON.stringify(instruments));
    return { ok: true };
  } catch (err) {
    return handleWriteError(err);
  }
}

export function loadCashFlows(): CashFlowRecord[] {
  try {
    const raw = localStorage.getItem(CASH_FLOWS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (c): c is CashFlowRecord =>
            Boolean(
              c &&
                typeof c.id === 'string' &&
                typeof c.date === 'string' &&
                typeof c.amount === 'number' &&
                c.amount > 0 &&
                (c.type === 'Deposit' ||
                  c.type === 'Bonus' ||
                  c.type === 'Withdrawal' ||
                  c.type === 'Payout')
            )
        );
      }
    }
  } catch {
    // Fallback empty
  }
  return [];
}

export function saveCashFlows(cashFlows: CashFlowRecord[]): StorageResult {
  try {
    localStorage.setItem(CASH_FLOWS_KEY, JSON.stringify(cashFlows));
    return { ok: true };
  } catch (err) {
    return handleWriteError(err);
  }
}

export function loadWatchlist(): WatchlistItem[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (w): w is WatchlistItem =>
            Boolean(w && typeof w.id === 'string' && typeof w.pair === 'string')
        );
      }
    }
  } catch {
    // Fallback empty
  }
  return [];
}

export function saveWatchlist(items: WatchlistItem[]): StorageResult {
  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(items));
    return { ok: true };
  } catch (err) {
    return handleWriteError(err);
  }
}

export function loadLifeIndex(): LifeIndexEntry[] {
  try {
    const raw = localStorage.getItem(LIFE_INDEX_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (e): e is LifeIndexEntry =>
            Boolean(
              e &&
                typeof e.id === 'string' &&
                typeof e.date === 'string' &&
                typeof e.total === 'number'
            )
        );
      }
    }
  } catch {
    // Fallback empty
  }
  return [];
}

export function saveLifeIndex(entries: LifeIndexEntry[]): StorageResult {
  try {
    localStorage.setItem(LIFE_INDEX_KEY, JSON.stringify(entries));
    return { ok: true };
  } catch (err) {
    return handleWriteError(err);
  }
}

export function loadGoals(): Record<string, JournalGoals> {
  try {
    const raw = localStorage.getItem(GOALS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: Record<string, JournalGoals> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (v && typeof v === 'object') {
            const g = v as Partial<JournalGoals>;
            out[k] = {
              ...getDefaultGoals(k),
              ...g,
              accountId: typeof g.accountId === 'string' && g.accountId ? g.accountId : k,
            };
          }
        }
        return out;
      }
    }
  } catch {
    // Fallback empty
  }
  return {};
}

export function saveGoals(goals: Record<string, JournalGoals>): StorageResult {
  try {
    localStorage.setItem(GOALS_KEY, JSON.stringify(goals));
    return { ok: true };
  } catch (err) {
    return handleWriteError(err);
  }
}

export function loadDailyReviews(): DailyReviewEntry[] {
  try {
    const raw = localStorage.getItem(DAILY_REVIEWS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (r): r is DailyReviewEntry =>
            Boolean(r && typeof r.id === 'string' && typeof r.date === 'string')
        );
      }
    }
  } catch {
    // Fallback empty
  }
  return [];
}

export function saveDailyReviews(reviews: DailyReviewEntry[]): StorageResult {
  try {
    localStorage.setItem(DAILY_REVIEWS_KEY, JSON.stringify(reviews));
    return { ok: true };
  } catch (err) {
    return handleWriteError(err);
  }
}

export function loadWeeklyReviews(): WeeklyReviewEntry[] {
  try {
    const raw = localStorage.getItem(WEEKLY_REVIEWS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (r): r is WeeklyReviewEntry =>
            Boolean(r && typeof r.id === 'string' && typeof r.weekStart === 'string')
        );
      }
    }
  } catch {
    // Fallback empty
  }
  return [];
}

export function saveWeeklyReviews(reviews: WeeklyReviewEntry[]): StorageResult {
  try {
    localStorage.setItem(WEEKLY_REVIEWS_KEY, JSON.stringify(reviews));
    return { ok: true };
  } catch (err) {
    return handleWriteError(err);
  }
}

export function loadMissedTrades(): MissedTradeRecord[] {
  try {
    const raw = localStorage.getItem(MISSED_TRADES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (m): m is MissedTradeRecord =>
            Boolean(m && typeof m.id === 'string' && typeof m.date === 'string' && typeof m.instrument === 'string')
        );
      }
    }
  } catch {
    // Fallback empty
  }
  return [];
}

export function saveMissedTrades(items: MissedTradeRecord[]): StorageResult {
  try {
    localStorage.setItem(MISSED_TRADES_KEY, JSON.stringify(items));
    return { ok: true };
  } catch (err) {
    return handleWriteError(err);
  }
}

export function loadAutoSyncEnabled(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_SYNC_KEY);
    if (raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveAutoSyncEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_SYNC_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore
  }
}

export function loadAccountSettings(): AccountSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AccountSettings>;
      if (parsed && typeof parsed === 'object') {
        return {
          activeAccountId:
            typeof parsed.activeAccountId === 'string' && parsed.activeAccountId
              ? parsed.activeAccountId
              : 'main',
          accountEquity:
            typeof parsed.accountEquity === 'number' && parsed.accountEquity > 0
              ? parsed.accountEquity
              : DEFAULT_ACCOUNT_SETTINGS.accountEquity,
          defaultRiskPct:
            typeof parsed.defaultRiskPct === 'number' && parsed.defaultRiskPct > 0
              ? parsed.defaultRiskPct
              : DEFAULT_ACCOUNT_SETTINGS.defaultRiskPct,
          monthlyCapPct:
            typeof parsed.monthlyCapPct === 'number' && parsed.monthlyCapPct > 0
              ? parsed.monthlyCapPct
              : DEFAULT_ACCOUNT_SETTINGS.monthlyCapPct,
          tradeCapPct:
            typeof parsed.tradeCapPct === 'number' && parsed.tradeCapPct > 0
              ? parsed.tradeCapPct
              : DEFAULT_ACCOUNT_SETTINGS.tradeCapPct,
          dailyLossLimitPct:
            typeof parsed.dailyLossLimitPct === 'number' && parsed.dailyLossLimitPct > 0
              ? parsed.dailyLossLimitPct
              : DEFAULT_ACCOUNT_SETTINGS.dailyLossLimitPct,
          maxDrawdownLimitPct:
            typeof parsed.maxDrawdownLimitPct === 'number' && parsed.maxDrawdownLimitPct > 0
              ? parsed.maxDrawdownLimitPct
              : DEFAULT_ACCOUNT_SETTINGS.maxDrawdownLimitPct,
          drawdownMode: parsed.drawdownMode === 'trailing' ? 'trailing' : 'static',
          profitTargetPct:
            typeof parsed.profitTargetPct === 'number' && parsed.profitTargetPct > 0
              ? parsed.profitTargetPct
              : DEFAULT_ACCOUNT_SETTINGS.profitTargetPct,
          minTradingDays:
            typeof parsed.minTradingDays === 'number' && parsed.minTradingDays >= 0
              ? parsed.minTradingDays
              : DEFAULT_ACCOUNT_SETTINGS.minTradingDays,
          consistencyRulePct:
            typeof parsed.consistencyRulePct === 'number' && parsed.consistencyRulePct > 0
              ? parsed.consistencyRulePct
              : DEFAULT_ACCOUNT_SETTINGS.consistencyRulePct,
          ruinThresholdPct:
            typeof parsed.ruinThresholdPct === 'number' && parsed.ruinThresholdPct > 0
              ? parsed.ruinThresholdPct
              : DEFAULT_ACCOUNT_SETTINGS.ruinThresholdPct,
          displayUnit: parsed.displayUnit === '$' ? '$' : 'R',
          equityBasis: parsed.equityBasis === 'static' ? 'static' : 'compounding',
          currency:
            parsed.currency === 'GBP' || parsed.currency === 'EUR' ? parsed.currency : 'USD',
          brokerName:
            typeof parsed.brokerName === 'string' && parsed.brokerName.trim().length > 0
              ? parsed.brokerName
              : DEFAULT_ACCOUNT_SETTINGS.brokerName,
          updatedAt:
            typeof parsed.updatedAt === 'string' && parsed.updatedAt
              ? parsed.updatedAt
              : undefined,
        };
      }
    }
  } catch {
    // Fallback to defaults
  }
  return DEFAULT_ACCOUNT_SETTINGS;
}

export function saveAccountSettings(settings: AccountSettings): StorageResult {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return { ok: true };
  } catch (err) {
    return handleWriteError(err);
  }
}

export interface PendingDeletes {
  trades: string[];
  diary: string[];
  accounts: string[];
  instruments: string[];
  cashFlows: string[];
  watchlist: string[];
  lifeIndex: string[];
  dailyReviews: string[];
  weeklyReviews: string[];
  missedTrades: string[];
}

const PENDING_DELETES_KEY = 'meridian-ledger-pending-deletes-v1';

const EMPTY_TOMBSTONES: PendingDeletes = {
  trades: [],
  diary: [],
  accounts: [],
  instruments: [],
  cashFlows: [],
  watchlist: [],
  lifeIndex: [],
  dailyReviews: [],
  weeklyReviews: [],
  missedTrades: [],
};

export function loadPendingDeletes(): PendingDeletes {
  try {
    const raw = localStorage.getItem(PENDING_DELETES_KEY);
    if (!raw)
      return {
        trades: [],
        diary: [],
        accounts: [],
        instruments: [],
        cashFlows: [],
        watchlist: [],
        lifeIndex: [],
        dailyReviews: [],
        weeklyReviews: [],
        missedTrades: [],
      };
    const parsed = JSON.parse(raw) as Partial<PendingDeletes>;
    return {
      trades: Array.isArray(parsed.trades) ? parsed.trades.map(String) : [],
      diary: Array.isArray(parsed.diary) ? parsed.diary.map(String) : [],
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts.map(String) : [],
      instruments: Array.isArray(parsed.instruments) ? parsed.instruments.map(String) : [],
      cashFlows: Array.isArray(parsed.cashFlows) ? parsed.cashFlows.map(String) : [],
      watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist.map(String) : [],
      lifeIndex: Array.isArray(parsed.lifeIndex) ? parsed.lifeIndex.map(String) : [],
      dailyReviews: Array.isArray(parsed.dailyReviews) ? parsed.dailyReviews.map(String) : [],
      weeklyReviews: Array.isArray(parsed.weeklyReviews) ? parsed.weeklyReviews.map(String) : [],
      missedTrades: Array.isArray(parsed.missedTrades) ? parsed.missedTrades.map(String) : [],
    };
  } catch {
    return {
      ...EMPTY_TOMBSTONES,
      trades: [],
      diary: [],
      accounts: [],
      instruments: [],
      cashFlows: [],
      watchlist: [],
      lifeIndex: [],
      dailyReviews: [],
      weeklyReviews: [],
      missedTrades: [],
    };
  }
}

export function savePendingDeletes(pending: PendingDeletes): void {
  try {
    localStorage.setItem(PENDING_DELETES_KEY, JSON.stringify(pending));
  } catch {
    // Best effort
  }
}

export function recordPendingDeletes(kind: keyof PendingDeletes, ids: string[]): PendingDeletes {
  const cur = loadPendingDeletes();
  const merged = new Set([...cur[kind], ...ids]);
  const next: PendingDeletes = { ...cur, [kind]: Array.from(merged) };
  savePendingDeletes(next);
  return next;
}

export function clearPendingDeletes(kind: keyof PendingDeletes, ids: string[]): PendingDeletes {
  const cur = loadPendingDeletes();
  const removeSet = new Set(ids);
  const next: PendingDeletes = { ...cur, [kind]: cur[kind].filter((id) => !removeSet.has(id)) };
  savePendingDeletes(next);
  return next;
}

export function clearAllPendingDeletes(): void {
  try {
    localStorage.removeItem(PENDING_DELETES_KEY);
  } catch {
    // Ignore
  }
}

export function getLastUpdatedLabel(): string {
  try {
    const raw = localStorage.getItem(UPDATED_KEY);
    if (raw) {
      const d = new Date(raw);
      if (!isNaN(d.getTime())) {
        return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
      }
    }
  } catch {
    // Ignore
  }
  return '2026-12-27 19:30 UTC';
}

export function resetAllData(): {
  trades: TradeRecord[];
  diary: DiaryEntry[];
  settings: AccountSettings;
  accounts: PropAccount[];
  cashFlows: CashFlowRecord[];
  watchlist: WatchlistItem[];
  lifeIndex: LifeIndexEntry[];
  goals: Record<string, JournalGoals>;
  dailyReviews: DailyReviewEntry[];
  weeklyReviews: WeeklyReviewEntry[];
  missedTrades: MissedTradeRecord[];
} {
  const trades = buildSeedTrades();
  const diary = INITIAL_DIARY_ENTRIES;
  const accounts = DEFAULT_ACCOUNTS;
  const settings = DEFAULT_ACCOUNT_SETTINGS;
  const cashFlows: CashFlowRecord[] = [];
  const watchlist: WatchlistItem[] = [];
  const lifeIndex: LifeIndexEntry[] = [];
  const goals: Record<string, JournalGoals> = {};
  const dailyReviews: DailyReviewEntry[] = [];
  const weeklyReviews: WeeklyReviewEntry[] = [];
  const missedTrades: MissedTradeRecord[] = [];
  saveTrades(trades);
  saveDiaryEntries(diary);
  saveAccounts(accounts);
  saveAccountSettings(settings);
  saveCashFlows(cashFlows);
  saveWatchlist(watchlist);
  saveLifeIndex(lifeIndex);
  saveGoals(goals);
  saveDailyReviews(dailyReviews);
  saveWeeklyReviews(weeklyReviews);
  saveMissedTrades(missedTrades);
  return {
    trades,
    diary,
    settings,
    accounts,
    cashFlows,
    watchlist,
    lifeIndex,
    goals,
    dailyReviews,
    weeklyReviews,
    missedTrades,
  };
}
