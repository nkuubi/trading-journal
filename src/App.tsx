/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  AccountSettings,
  ActiveView,
  ALL_ACCOUNTS_KEY,
  CashFlowRecord,
  DailyReviewEntry,
  DiaryEntry,
  InstrumentSpec,
  JournalGoals,
  LifeIndexEntry,
  MissedTradeRecord,
  PropAccount,
  SyncStatus,
  TradeGrade,
  TradeLogDrillFilter,
  TradeRecord,
  TradingSystem,
  WatchlistDraft,
  WatchlistItem,
  WeeklyReviewEntry,
} from './types';
import { ImportedBackup } from './utils/analytics';
import {
  clearAllPendingDeletes,
  clearPendingDeletes,
  getDefaultGoals,
  getLastUpdatedLabel,
  loadAccounts,
  loadAccountSettings,
  loadAutoSyncEnabled,
  loadCashFlows,
  loadCustomInstruments,
  loadDailyReviews,
  loadDiaryEntries,
  loadGoals,
  loadLifeIndex,
  loadMissedTrades,
  loadPendingDeletes,
  loadTrades,
  loadWatchlist,
  loadWeeklyReviews,
  recordPendingDeletes,
  resetAllData,
  saveAccounts,
  saveAccountSettings,
  saveAutoSyncEnabled,
  saveCashFlows,
  saveCustomInstruments,
  saveDailyReviews,
  saveDiaryEntries,
  saveGoals,
  saveLifeIndex,
  saveMissedTrades,
  saveTrades,
  saveWatchlist,
  saveWeeklyReviews,
  StorageResult,
} from './utils/storage';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CommandPalette, WorkspaceModalTab } from './components/CommandPalette';

const PerformanceEdgeView = lazy(() =>
  import('./components/PerformanceEdgeView').then((m) => ({ default: m.PerformanceEdgeView }))
);
const TradeLogView = lazy(() =>
  import('./components/TradeLogView').then((m) => ({ default: m.TradeLogView }))
);
const SetupChecklistView = lazy(() =>
  import('./components/SetupChecklistView').then((m) => ({ default: m.SetupChecklistView }))
);
const WatchlistView = lazy(() =>
  import('./components/WatchlistView').then((m) => ({ default: m.WatchlistView }))
);
const ElderDiaryView = lazy(() =>
  import('./components/ElderDiaryView').then((m) => ({ default: m.ElderDiaryView }))
);
const RiskSimulatorView = lazy(() =>
  import('./components/RiskSimulatorView').then((m) => ({ default: m.RiskSimulatorView }))
);
const RulebookView = lazy(() =>
  import('./components/RulebookView').then((m) => ({ default: m.RulebookView }))
);
const EdgeLabView = lazy(() =>
  import('./components/EdgeLabView').then((m) => ({ default: m.EdgeLabView }))
);
import {
  deleteAccountFromSupabase,
  deleteCashFlowFromSupabase,
  deleteCustomInstrumentFromSupabase,
  deleteDailyReviewFromSupabase,
  deleteDiaryEntryFromSupabase,
  deleteLifeIndexEntryFromSupabase,
  deleteMissedTradeFromSupabase,
  deleteScreenshotFromSupabase,
  deleteTradesFromSupabase,
  deleteWatchlistItemFromSupabase,
  deleteWeeklyReviewFromSupabase,
  isSupabaseConfigured,
  mergeWorkspaceSnapshots,
  pullWorkspaceFromSupabase,
  pushFullWorkspaceToSupabase,
  subscribeWorkspaceRealtime,
  supabase,
  SupabaseAuthUser,
  syncAccountsToSupabase,
  syncCashFlowsToSupabase,
  syncCustomInstrumentToSupabase,
  syncDailyReviewToSupabase,
  syncDiaryEntryToSupabase,
  syncGoalsToSupabase,
  syncLifeIndexToSupabase,
  syncMissedTradeToSupabase,
  syncMissingLocalScreenshotsToSupabase,
  syncSettingsToSupabase,
  syncTradesToSupabase,
  syncWatchlistToSupabase,
  syncWeeklyReviewToSupabase,
  uploadScreenshotToSupabase,
  WorkspaceSnapshot,
} from './utils/supabase';
import {
  deleteScreenshotsForOwner,
  listAllScreenshots,
  saveScreenshot,
} from './utils/screenshots';

interface ToastState {
  message: string;
  undo?: () => void;
}

const VALID_VIEWS: ActiveView[] = [
  'performance',
  'trade-log',
  'edge-lab',
  'setup-checklist',
  'watchlist',
  'elder-diary',
  'risk-simulator',
  'rulebook',
];

function parseHashRoute(): { view: ActiveView; tradeId: string | null } {
  if (typeof window === 'undefined') return { view: 'performance', tradeId: null };
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return { view: 'performance', tradeId: null };
  if (raw.startsWith('trade/')) {
    const id = decodeURIComponent(raw.slice(6)).trim();
    return { view: 'trade-log', tradeId: id || null };
  }
  const found = VALID_VIEWS.find((v) => v === raw);
  return { view: found ?? 'performance', tradeId: null };
}

function writeHashRoute(view: ActiveView, tradeId?: string | null): void {
  if (typeof window === 'undefined') return;
  const target =
    view === 'trade-log' && tradeId
      ? `#/trade/${encodeURIComponent(tradeId)}`
      : `#/${view}`;
  if (window.location.hash !== target) {
    window.history.replaceState(null, '', target);
  }
}

export default function App() {
  const initialRoute = useMemo(() => parseHashRoute(), []);
  const [activeView, setActiveView] = useState<ActiveView>(initialRoute.view);
  const [activeSystem, setActiveSystem] = useState<TradingSystem>('all');
  const [drillFilter, setDrillFilter] = useState<TradeLogDrillFilter | null>(
    initialRoute.tradeId ? { tradeId: initialRoute.tradeId } : null
  );

  const [trades, setTrades] = useState<TradeRecord[]>(() => loadTrades());
  const [diaryEntries, setDiaryEntries] = useState<DiaryEntry[]>(() => loadDiaryEntries());
  const [cashFlows, setCashFlows] = useState<CashFlowRecord[]>(() => loadCashFlows());
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>(() => loadWatchlist());
  const [lifeIndex, setLifeIndex] = useState<LifeIndexEntry[]>(() => loadLifeIndex());
  const [goalsMap, setGoalsMap] = useState<Record<string, JournalGoals>>(() => loadGoals());
  const [dailyReviews, setDailyReviews] = useState<DailyReviewEntry[]>(() => loadDailyReviews());
  const [weeklyReviews, setWeeklyReviews] = useState<WeeklyReviewEntry[]>(() =>
    loadWeeklyReviews()
  );
  const [missedTrades, setMissedTrades] = useState<MissedTradeRecord[]>(() =>
    loadMissedTrades()
  );
  const [watchlistDraft, setWatchlistDraft] = useState<WatchlistDraft | null>(null);
  const [accounts, setAccounts] = useState<PropAccount[]>(() => loadAccounts());
  const [customInstruments, setCustomInstruments] = useState<InstrumentSpec[]>(() =>
    loadCustomInstruments()
  );
  const [settings, setSettings] = useState<AccountSettings>(() => loadAccountSettings());
  const [lastUpdated, setLastUpdated] = useState<string>(() => getLastUpdatedLabel());
  const [toast, setToast] = useState<ToastState | null>(null);
  const [cloudUser, setCloudUser] = useState<SupabaseAuthUser | null>(null);
  const [cloudSyncBusy, setCloudSyncBusy] = useState(false);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(() => loadAutoSyncEnabled());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    isSupabaseConfigured ? 'signed-out' : 'disabled'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastPayloadBytes, setLastPayloadBytes] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [headerModalRequest, setHeaderModalRequest] = useState<{
    tab: WorkspaceModalTab;
    nonce: number;
  } | null>(null);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Listen to browser hash navigation
  useEffect(() => {
    const onHash = () => {
      const parsed = parseHashRoute();
      setActiveView(parsed.view);
      if (parsed.tradeId) {
        setDrillFilter({ tradeId: parsed.tradeId });
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const cloudUserRef = useRef<SupabaseAuthUser | null>(null);
  const suppressNextPushRef = useRef(false);
  const autoPushTimerRef = useRef<number | null>(null);
  const stateRef = useRef({
    trades,
    diaryEntries,
    cashFlows,
    watchlist,
    lifeIndex,
    goalsMap,
    dailyReviews,
    weeklyReviews,
    missedTrades,
    accounts,
    customInstruments,
    settings,
  });
  const initialPulledUserRef = useRef<string | null>(null);
  const syncInFlightRef = useRef(false);
  const syncRequestedRef = useRef(false);
  const backgroundPullRef = useRef<() => void>(() => {});

  useEffect(() => {
    cloudUserRef.current = cloudUser;
  }, [cloudUser]);

  useEffect(() => {
    stateRef.current = {
      trades,
      diaryEntries,
      cashFlows,
      watchlist,
      lifeIndex,
      goalsMap,
      dailyReviews,
      weeklyReviews,
      missedTrades,
      accounts,
      customInstruments,
      settings,
    };
  }, [
    trades,
    diaryEntries,
    cashFlows,
    watchlist,
    lifeIndex,
    goalsMap,
    dailyReviews,
    weeklyReviews,
    missedTrades,
    accounts,
    customInstruments,
    settings,
  ]);

  const isAllAccounts = settings.activeAccountId === ALL_ACCOUNTS_KEY;
  const writeAccountId = isAllAccounts
    ? accounts[0]?.id || 'main'
    : settings.activeAccountId;

  const activeTrades = useMemo(
    () =>
      isAllAccounts
        ? trades
        : trades.filter((t) => (t.accountId ?? 'main') === settings.activeAccountId),
    [trades, settings.activeAccountId, isAllAccounts]
  );

  const activeDiaryEntries = useMemo(
    () =>
      isAllAccounts
        ? diaryEntries
        : diaryEntries.filter((e) => (e.accountId ?? 'main') === settings.activeAccountId),
    [diaryEntries, settings.activeAccountId, isAllAccounts]
  );

  const activeCashFlows = useMemo(
    () =>
      isAllAccounts
        ? cashFlows
        : cashFlows.filter((c) => (c.accountId ?? 'main') === settings.activeAccountId),
    [cashFlows, settings.activeAccountId, isAllAccounts]
  );

  const activeWatchlist = useMemo(
    () =>
      isAllAccounts
        ? watchlist
        : watchlist.filter((w) => (w.accountId ?? 'main') === settings.activeAccountId),
    [watchlist, settings.activeAccountId, isAllAccounts]
  );

  const activeLifeIndex = useMemo(
    () =>
      isAllAccounts
        ? lifeIndex
        : lifeIndex.filter((l) => (l.accountId ?? 'main') === settings.activeAccountId),
    [lifeIndex, settings.activeAccountId, isAllAccounts]
  );

  const activeDailyReviews = useMemo(
    () =>
      isAllAccounts
        ? dailyReviews
        : dailyReviews.filter((r) => (r.accountId ?? 'main') === settings.activeAccountId),
    [dailyReviews, settings.activeAccountId, isAllAccounts]
  );

  const activeWeeklyReviews = useMemo(
    () =>
      isAllAccounts
        ? weeklyReviews
        : weeklyReviews.filter((r) => (r.accountId ?? 'main') === settings.activeAccountId),
    [weeklyReviews, settings.activeAccountId, isAllAccounts]
  );

  const activeMissedTrades = useMemo(
    () =>
      isAllAccounts
        ? missedTrades
        : missedTrades.filter((m) => (m.accountId ?? 'main') === settings.activeAccountId),
    [missedTrades, settings.activeAccountId, isAllAccounts]
  );

  const activeGoals = useMemo<JournalGoals>(
    () => goalsMap[writeAccountId] ?? getDefaultGoals(writeAccountId),
    [goalsMap, writeAccountId]
  );

  const goalsProgress = useMemo(() => {
    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);
    const monthPrefix = todayIso.slice(0, 7);
    const day = now.getDay();
    const mon = new Date(now);
    mon.setDate(now.getDate() - ((day + 6) % 7));
    const weekStartIso = mon.toISOString().slice(0, 10);

    const weekTradesList = activeTrades.filter((t) => t.date >= weekStartIso && t.date <= todayIso);
    const weekClosed = weekTradesList.filter((t) => t.status === 'CLOSED');
    const monthClosed = activeTrades.filter(
      (t) => t.status === 'CLOSED' && t.date.startsWith(monthPrefix)
    );
    const allClosed = activeTrades.filter((t) => t.status === 'CLOSED');
    const wins = allClosed.filter((t) => t.rMultiple >= 0).length;
    const compliantDiary = activeDiaryEntries.filter((d) => d.ruleCompliance).length;

    return {
      weekR: weekClosed.reduce((sum, t) => sum + t.rMultiple, 0),
      monthR: monthClosed.reduce((sum, t) => sum + t.rMultiple, 0),
      weekTrades: weekTradesList.length,
      winRatePct: allClosed.length > 0 ? (wins / allClosed.length) * 100 : 0,
      compliancePct:
        activeDiaryEntries.length > 0 ? (compliantDiary / activeDiaryEntries.length) * 100 : 100,
    };
  }, [activeTrades, activeDiaryEntries]);

  const nextTradeNumber = useMemo(
    () => trades.reduce((m, t) => Math.max(m, t.tradeNumber), 0) + 1,
    [trades]
  );

  useEffect(() => {
    if (!toast) return;
    const duration = toast.undo ? 6000 : 3500;
    const timer = window.setTimeout(() => setToast(null), duration);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = useCallback((message: string, undo?: () => void) => {
    setToast({ message, undo });
  }, []);

  const checkStorage = useCallback(
    (res: StorageResult) => {
      if (!res.ok && res.error) {
        notify(res.error);
      }
    },
    [notify]
  );

  const buildCurrentSnapshot = useCallback((): WorkspaceSnapshot => {
    const s = stateRef.current;
    return {
      settings: s.settings,
      accounts: s.accounts,
      customInstruments: s.customInstruments,
      trades: s.trades,
      diaryEntries: s.diaryEntries,
      cashFlows: s.cashFlows,
      watchlist: s.watchlist,
      lifeIndex: s.lifeIndex,
      goals: Object.values(s.goalsMap),
      dailyReviews: s.dailyReviews,
      weeklyReviews: s.weeklyReviews,
      missedTrades: s.missedTrades,
    };
  }, []);

  const applyCloudSnapshot = useCallback(
    (snap: WorkspaceSnapshot) => {
      suppressNextPushRef.current = true;
      if (snap.accounts.length > 0) {
        setAccounts(snap.accounts);
        checkStorage(saveAccounts(snap.accounts));
      }
      if (snap.customInstruments.length > 0) {
        setCustomInstruments(snap.customInstruments);
        checkStorage(saveCustomInstruments(snap.customInstruments));
      }
      setTrades(snap.trades);
      checkStorage(saveTrades(snap.trades));
      setDiaryEntries(snap.diaryEntries);
      checkStorage(saveDiaryEntries(snap.diaryEntries));
      setCashFlows(snap.cashFlows);
      checkStorage(saveCashFlows(snap.cashFlows));
      setWatchlist(snap.watchlist);
      checkStorage(saveWatchlist(snap.watchlist));
      setLifeIndex(snap.lifeIndex);
      checkStorage(saveLifeIndex(snap.lifeIndex));
      const nextGoals: Record<string, JournalGoals> = {};
      for (const g of snap.goals) {
        nextGoals[g.accountId || 'main'] = g;
      }
      setGoalsMap(nextGoals);
      checkStorage(saveGoals(nextGoals));
      setDailyReviews(snap.dailyReviews);
      checkStorage(saveDailyReviews(snap.dailyReviews));
      setWeeklyReviews(snap.weeklyReviews);
      checkStorage(saveWeeklyReviews(snap.weeklyReviews));
      setMissedTrades(snap.missedTrades);
      checkStorage(saveMissedTrades(snap.missedTrades));
      if (snap.settings) {
        setSettings((prev) => {
          const merged = { ...prev, ...snap.settings };
          checkStorage(saveAccountSettings(merged));
          return merged;
        });
      }
      setLastUpdated(getLastUpdatedLabel());
      setDrillFilter(null);
      window.setTimeout(() => {
        suppressNextPushRef.current = false;
      }, 250);
    },
    [checkStorage]
  );

  const flushPendingDeletes = useCallback(async (userId: string) => {
    const pending = loadPendingDeletes();
    if (pending.accounts.length > 0) {
      for (const accId of pending.accounts) {
        const res = await deleteAccountFromSupabase(userId, accId);
        if (res.ok) clearPendingDeletes('accounts', [accId]);
      }
    }
    if (pending.instruments.length > 0) {
      for (const sym of pending.instruments) {
        const res = await deleteCustomInstrumentFromSupabase(userId, sym);
        if (res.ok) clearPendingDeletes('instruments', [sym]);
      }
    }
    if (pending.trades.length > 0) {
      const res = await deleteTradesFromSupabase(userId, pending.trades);
      if (res.ok) clearPendingDeletes('trades', pending.trades);
    }
    if (pending.diary.length > 0) {
      for (const dId of pending.diary) {
        const res = await deleteDiaryEntryFromSupabase(userId, dId);
        if (res.ok) clearPendingDeletes('diary', [dId]);
      }
    }
    if (pending.cashFlows.length > 0) {
      for (const cfId of pending.cashFlows) {
        const res = await deleteCashFlowFromSupabase(userId, cfId);
        if (res.ok) clearPendingDeletes('cashFlows', [cfId]);
      }
    }
    if (pending.watchlist.length > 0) {
      for (const wId of pending.watchlist) {
        const res = await deleteWatchlistItemFromSupabase(userId, wId);
        if (res.ok) clearPendingDeletes('watchlist', [wId]);
      }
    }
    if (pending.lifeIndex.length > 0) {
      for (const lId of pending.lifeIndex) {
        const res = await deleteLifeIndexEntryFromSupabase(userId, lId);
        if (res.ok) clearPendingDeletes('lifeIndex', [lId]);
      }
    }
    if (pending.dailyReviews.length > 0) {
      for (const id of pending.dailyReviews) {
        const res = await deleteDailyReviewFromSupabase(userId, id);
        if (res.ok) clearPendingDeletes('dailyReviews', [id]);
      }
    }
    if (pending.weeklyReviews.length > 0) {
      for (const id of pending.weeklyReviews) {
        const res = await deleteWeeklyReviewFromSupabase(userId, id);
        if (res.ok) clearPendingDeletes('weeklyReviews', [id]);
      }
    }
    if (pending.missedTrades.length > 0) {
      for (const id of pending.missedTrades) {
        const res = await deleteMissedTradeFromSupabase(userId, id);
        if (res.ok) clearPendingDeletes('missedTrades', [id]);
      }
    }
    if (pending.screenshots.length > 0) {
      for (const id of pending.screenshots) {
        const res = await deleteScreenshotFromSupabase(userId, id);
        if (res.ok) clearPendingDeletes('screenshots', [id]);
      }
    }
  }, []);

  const stripTombstonedRemote = useCallback((remote: WorkspaceSnapshot): WorkspaceSnapshot => {
    const pending = loadPendingDeletes();
    const delAcc = new Set(pending.accounts);
    const delInst = new Set(pending.instruments.map((s) => s.toUpperCase()));
    const delTrades = new Set(pending.trades);
    const delDiary = new Set(pending.diary);
    const delCashFlows = new Set(pending.cashFlows);
    const delWatchlist = new Set(pending.watchlist);
    const delLifeIndex = new Set(pending.lifeIndex);
    const delDaily = new Set(pending.dailyReviews);
    const delWeekly = new Set(pending.weeklyReviews);
    const delMissed = new Set(pending.missedTrades);
    return {
      settings: remote.settings,
      accounts: remote.accounts.filter((a) => !delAcc.has(a.id)),
      customInstruments: remote.customInstruments.filter(
        (i) => !delInst.has(i.symbol.toUpperCase())
      ),
      trades: remote.trades.filter((t) => !delTrades.has(t.id)),
      diaryEntries: remote.diaryEntries.filter((d) => !delDiary.has(d.id)),
      cashFlows: remote.cashFlows.filter((c) => !delCashFlows.has(c.id)),
      watchlist: remote.watchlist.filter((w) => !delWatchlist.has(w.id)),
      lifeIndex: remote.lifeIndex.filter((l) => !delLifeIndex.has(l.id)),
      goals: remote.goals,
      dailyReviews: remote.dailyReviews.filter((r) => !delDaily.has(r.id)),
      weeklyReviews: remote.weeklyReviews.filter((r) => !delWeekly.has(r.id)),
      missedTrades: remote.missedTrades.filter((m) => !delMissed.has(m.id)),
    };
  }, []);

  const handleCloudPull = useCallback(
    async (silent = false) => {
      const user = cloudUserRef.current;
      if (!user) return;
      if (!navigator.onLine) {
        setSyncStatus('offline');
        return;
      }
      if (syncInFlightRef.current) {
        syncRequestedRef.current = true;
        return;
      }
      syncInFlightRef.current = true;
      setCloudSyncBusy(true);
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        await flushPendingDeletes(user.id);
        const res = await pullWorkspaceFromSupabase(user.id);
        if (!res.ok || !res.data) {
          setSyncStatus('error');
          setSyncError(res.error || 'Failed to pull data from Supabase.');
          if (!silent) notify(res.error || 'Failed to pull data from Supabase.');
          return;
        }
        const cleanedRemote = stripTombstonedRemote(res.data);
        const { merged, hasLocalAdditions } = mergeWorkspaceSnapshots(
          buildCurrentSnapshot(),
          cleanedRemote
        );
        applyCloudSnapshot(merged);
        if (hasLocalAdditions) {
          const pushRes = await pushFullWorkspaceToSupabase(user.id, merged);
          if (!pushRes.ok) {
            setSyncStatus('error');
            setSyncError(pushRes.error || 'Failed to upload local changes.');
            return;
          }
          if (pushRes.data) {
            setLastPayloadBytes(pushRes.data.payloadBytes);
            setLastSyncedAt(pushRes.data.updatedAt);
          }
        } else {
          setLastSyncedAt(new Date().toISOString());
          setLastPayloadBytes(new TextEncoder().encode(JSON.stringify(merged)).length);
        }
        const screenshots = await syncMissingLocalScreenshotsToSupabase(
          user.id,
          await listAllScreenshots()
        );
        if (!screenshots.ok) {
          setSyncStatus('error');
          setSyncError(`Screenshot sync warning: ${screenshots.error}`);
          return;
        }
        setSyncStatus('synced');
        setSyncMessage(`Synced ${merged.trades.length} trades across ${merged.accounts.length} account(s).`);
        if (!silent) {
          notify(
            `Merged ${merged.trades.length} trades and ${merged.accounts.length} accounts from Supabase.`
          );
        }
      } finally {
        syncInFlightRef.current = false;
        setCloudSyncBusy(false);
        if (syncRequestedRef.current) {
          syncRequestedRef.current = false;
          window.setTimeout(() => backgroundPullRef.current(), 0);
        }
      }
    },
    [applyCloudSnapshot, buildCurrentSnapshot, flushPendingDeletes, stripTombstonedRemote, notify]
  );

  const handleCloudPush = useCallback(
    async (silent = false) => {
      const user = cloudUserRef.current;
      if (!user) return;
      if (!navigator.onLine) {
        setSyncStatus('offline');
        return;
      }
      if (syncInFlightRef.current) {
        syncRequestedRef.current = true;
        return;
      }
      syncInFlightRef.current = true;
      setCloudSyncBusy(true);
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        await flushPendingDeletes(user.id);
        const res = await pushFullWorkspaceToSupabase(user.id, buildCurrentSnapshot(), {
          pruneRemote: !silent,
        });
        if (!res.ok) {
          setSyncStatus('error');
          setSyncError(res.error || 'Failed to push data to Supabase.');
          if (!silent) notify(res.error || 'Failed to push data to Supabase.');
          return;
        }
        if (res.data) {
          setLastPayloadBytes(res.data.payloadBytes);
          setLastSyncedAt(res.data.updatedAt);
        }
        setSyncStatus('synced');
        const shotRes = await syncMissingLocalScreenshotsToSupabase(
          user.id,
          await listAllScreenshots()
        );
        if (!shotRes.ok) {
          setSyncStatus('error');
          setSyncError(`Screenshot sync warning: ${shotRes.error}`);
          if (!silent) notify(`Records synced; screenshot upload warning: ${shotRes.error}`);
          return;
        }
        const uploadedCount = shotRes.data ?? 0;
        if (!silent) {
          setSyncMessage(
            uploadedCount > 0
              ? `Uploaded workspace + ${uploadedCount} chart screenshot(s).`
              : 'Local workspace pushed to Supabase.'
          );
          notify(
            uploadedCount > 0
              ? `Synced workspace and uploaded ${uploadedCount} chart screenshot${uploadedCount === 1 ? '' : 's'} to Supabase.`
              : 'Synced local workspace and pruned deleted records in Supabase.'
          );
        } else {
          setSyncMessage(
            uploadedCount > 0
              ? `Background sync uploaded ${uploadedCount} chart screenshot(s).`
              : 'Background sync completed.'
          );
        }
      } finally {
        syncInFlightRef.current = false;
        setCloudSyncBusy(false);
        if (syncRequestedRef.current) {
          syncRequestedRef.current = false;
          window.setTimeout(() => backgroundPullRef.current(), 0);
        }
      }
    },
    [buildCurrentSnapshot, flushPendingDeletes, notify]
  );

  const handleToggleAutoSync = useCallback(
    (enabled: boolean) => {
      setAutoSyncEnabled(enabled);
      saveAutoSyncEnabled(enabled);
      notify(enabled ? 'Background sync enabled.' : 'Background sync paused.');
    },
    [notify]
  );

  useEffect(() => {
    backgroundPullRef.current = () => {
      void handleCloudPull(true);
    };
  }, [handleCloudPull]);

  // Listen to Supabase auth session changes (only active when env vars are set)
  useEffect(() => {
    const client = supabase;
    if (!client) {
      setSyncStatus('disabled');
      return;
    }

    let active = true;
    const syncOnSignIn = async (user: SupabaseAuthUser) => {
      if (initialPulledUserRef.current === user.id) return;
      initialPulledUserRef.current = user.id;
      if (syncInFlightRef.current) {
        syncRequestedRef.current = true;
        return;
      }
      syncInFlightRef.current = true;
      setCloudSyncBusy(true);
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        await flushPendingDeletes(user.id);
        const res = await pullWorkspaceFromSupabase(user.id);
        if (!active) return;
        if (!res.ok || !res.data) {
          initialPulledUserRef.current = null;
          setSyncStatus('error');
          setSyncError(res.error || 'Initial sync failed.');
          return;
        }
        const cleanedRemote = stripTombstonedRemote(res.data);
        const hasCloudData =
          cleanedRemote.trades.length > 0 ||
          cleanedRemote.accounts.length > 0 ||
          cleanedRemote.diaryEntries.length > 0 ||
          cleanedRemote.cashFlows.length > 0 ||
          cleanedRemote.watchlist.length > 0 ||
          cleanedRemote.lifeIndex.length > 0 ||
          cleanedRemote.goals.length > 0 ||
          cleanedRemote.dailyReviews.length > 0 ||
          cleanedRemote.weeklyReviews.length > 0 ||
          cleanedRemote.missedTrades.length > 0 ||
          cleanedRemote.settings !== null;
        if (hasCloudData) {
          const { merged, hasLocalAdditions } = mergeWorkspaceSnapshots(
            buildCurrentSnapshot(),
            cleanedRemote
          );
          applyCloudSnapshot(merged);
          if (hasLocalAdditions) {
            const pRes = await pushFullWorkspaceToSupabase(user.id, merged);
            if (!pRes.ok) {
              initialPulledUserRef.current = null;
              setSyncStatus('error');
              setSyncError(pRes.error || 'Initial upload failed.');
              return;
            }
            if (pRes.data) {
              setLastPayloadBytes(pRes.data.payloadBytes);
              setLastSyncedAt(pRes.data.updatedAt);
            }
          } else {
            setLastSyncedAt(new Date().toISOString());
            setLastPayloadBytes(new TextEncoder().encode(JSON.stringify(merged)).length);
          }
          setSyncStatus('synced');
          setSyncMessage(`Merged ${merged.trades.length} trades with Supabase.`);
          notify(`Merged ${merged.trades.length} trades with Supabase.`);
        } else {
          const pRes = await pushFullWorkspaceToSupabase(user.id, buildCurrentSnapshot());
          if (!pRes.ok) {
            initialPulledUserRef.current = null;
            setSyncStatus('error');
            setSyncError(pRes.error || 'Initial cloud workspace setup failed.');
            return;
          }
          if (pRes.data) {
            setLastPayloadBytes(pRes.data.payloadBytes);
            setLastSyncedAt(pRes.data.updatedAt);
          }
          const allShots = await listAllScreenshots();
          await syncMissingLocalScreenshotsToSupabase(user.id, allShots);
          setSyncStatus('synced');
          setSyncMessage('Initialized Supabase cloud workspace.');
          notify('Initialized your Supabase cloud workspace with local data.');
        }
      } finally {
        syncInFlightRef.current = false;
        if (active) setCloudSyncBusy(false);
        if (syncRequestedRef.current) {
          syncRequestedRef.current = false;
          window.setTimeout(() => backgroundPullRef.current(), 0);
        }
      }
    };

    void client.auth.getSession().then(({ data }) => {
      if (!active) return;
      const user = data.session?.user ?? null;
      setCloudUser(user);
      if (user) {
        void syncOnSignIn(user);
      } else {
        setSyncStatus('signed-out');
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const user = session?.user ?? null;
      setCloudUser(user);
      if (!user) {
        initialPulledUserRef.current = null;
        setSyncStatus('signed-out');
      } else {
        void syncOnSignIn(user);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [applyCloudSnapshot, buildCurrentSnapshot, flushPendingDeletes, stripTombstonedRemote, notify]);

  // Supabase Realtime cross-device live pull
  useEffect(() => {
    if (!cloudUser || !autoSyncEnabled || !isOnline) return;
    return subscribeWorkspaceRealtime(cloudUser.id, () => {
      void handleCloudPull(true);
    });
  }, [cloudUser, autoSyncEnabled, isOnline, handleCloudPull]);

  useEffect(() => {
    if (!cloudUser || !autoSyncEnabled || !isOnline || initialPulledUserRef.current !== cloudUser.id) {
      return;
    }
    const syncWhenVisible = () => {
      if (document.visibilityState === 'visible') void handleCloudPull(true);
    };
    syncWhenVisible();
    window.addEventListener('focus', syncWhenVisible);
    document.addEventListener('visibilitychange', syncWhenVisible);
    const intervalId = window.setInterval(syncWhenVisible, 60_000);
    return () => {
      window.removeEventListener('focus', syncWhenVisible);
      document.removeEventListener('visibilitychange', syncWhenVisible);
      window.clearInterval(intervalId);
    };
  }, [cloudUser, autoSyncEnabled, isOnline, handleCloudPull]);

  // Debounced auto-push on local edits (after initial sign-in pull completes)
  useEffect(() => {
    if (!cloudUser || !autoSyncEnabled || initialPulledUserRef.current !== cloudUser.id) return;
    if (suppressNextPushRef.current) return;
    if (!isOnline) {
      setSyncStatus('offline');
      return;
    }
    if (autoPushTimerRef.current !== null) {
      window.clearTimeout(autoPushTimerRef.current);
    }
    autoPushTimerRef.current = window.setTimeout(() => {
      void handleCloudPush(true);
    }, 1800);
    return () => {
      if (autoPushTimerRef.current !== null) {
        window.clearTimeout(autoPushTimerRef.current);
      }
    };
  }, [
    trades,
    diaryEntries,
    cashFlows,
    watchlist,
    lifeIndex,
    goalsMap,
    dailyReviews,
    weeklyReviews,
    missedTrades,
    accounts,
    customInstruments,
    settings,
    cloudUser,
    autoSyncEnabled,
    isOnline,
    handleCloudPush,
  ]);

  const reportSyncFailure = useCallback(
    (res: { ok: boolean; error?: string }) => {
      if (!res.ok && res.error) {
        notify(`Cloud sync warning: ${res.error}`);
      }
    },
    [notify]
  );

  const handleUpdateSettings = useCallback(
    (next: AccountSettings) => {
      const now = new Date().toISOString();
      const stampedNext: AccountSettings = { ...next, updatedAt: now };
      setSettings(stampedNext);
      checkStorage(saveAccountSettings(stampedNext));
      // Mirror active account parameter updates back into accounts[]
      setAccounts((prev) => {
        const updated = prev.map((a) =>
          a.id === next.activeAccountId
            ? {
                ...a,
                brokerName: next.brokerName,
                accountEquity: next.accountEquity,
                defaultRiskPct: next.defaultRiskPct,
                tradeCapPct: next.tradeCapPct,
                monthlyCapPct: next.monthlyCapPct,
                dailyLossLimitPct: next.dailyLossLimitPct,
                maxDrawdownLimitPct: next.maxDrawdownLimitPct,
                drawdownMode: next.drawdownMode,
                profitTargetPct: next.profitTargetPct,
                minTradingDays: next.minTradingDays,
                consistencyRulePct: next.consistencyRulePct,
                equityBasis: next.equityBasis,
                currency: next.currency,
                ruinThresholdPct: next.ruinThresholdPct,
                updatedAt: now,
              }
            : a
        );
        checkStorage(saveAccounts(updated));
        const uid = cloudUserRef.current?.id;
        if (uid) {
          void syncAccountsToSupabase(uid, updated).then(reportSyncFailure);
        }
        return updated;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) {
        void syncSettingsToSupabase(uid, stampedNext).then(reportSyncFailure);
      }
    },
    [checkStorage, reportSyncFailure]
  );

  const handleSwitchAccount = useCallback(
    (accountId: string) => {
      if (accountId === ALL_ACCOUNTS_KEY) {
        setSettings((prev) => {
          const next: AccountSettings = {
            ...prev,
            activeAccountId: ALL_ACCOUNTS_KEY,
            updatedAt: new Date().toISOString(),
          };
          checkStorage(saveAccountSettings(next));
          return next;
        });
        setDrillFilter(null);
        notify('Viewing All Accounts combined.');
        return;
      }
      const target = accounts.find((a) => a.id === accountId);
      if (!target) return;
      setSettings((prev) => {
        const next: AccountSettings = {
          ...prev,
          activeAccountId: target.id,
          brokerName: target.brokerName,
          accountEquity: target.accountEquity,
          defaultRiskPct: target.defaultRiskPct,
          tradeCapPct: target.tradeCapPct,
          monthlyCapPct: target.monthlyCapPct,
          dailyLossLimitPct: target.dailyLossLimitPct,
          maxDrawdownLimitPct: target.maxDrawdownLimitPct,
          drawdownMode: target.drawdownMode,
          profitTargetPct: target.profitTargetPct,
          minTradingDays: target.minTradingDays,
          consistencyRulePct: target.consistencyRulePct,
          equityBasis: target.equityBasis,
          currency: target.currency,
          ruinThresholdPct: target.ruinThresholdPct,
        };
        checkStorage(saveAccountSettings(next));
        const uid = cloudUserRef.current?.id;
        if (uid) void syncSettingsToSupabase(uid, next).then(reportSyncFailure);
        return next;
      });
      setDrillFilter(null);
      notify(`Switched to account: ${target.name} (${target.currency}).`);
    },
    [accounts, checkStorage, notify, reportSyncFailure]
  );

  const handleCreateAccount = useCallback(
    (input: Omit<PropAccount, 'id'>) => {
      const id = `acc-${Date.now()}`;
      const created: PropAccount = { ...input, id };
      setAccounts((prev) => {
        const next = [...prev, created];
        checkStorage(saveAccounts(next));
        const uid = cloudUserRef.current?.id;
        if (uid) void syncAccountsToSupabase(uid, [created]).then(reportSyncFailure);
        return next;
      });
      setSettings((prev) => {
        const next: AccountSettings = {
          ...prev,
          activeAccountId: id,
          brokerName: created.brokerName,
          accountEquity: created.accountEquity,
          defaultRiskPct: created.defaultRiskPct,
          tradeCapPct: created.tradeCapPct,
          monthlyCapPct: created.monthlyCapPct,
          dailyLossLimitPct: created.dailyLossLimitPct,
          maxDrawdownLimitPct: created.maxDrawdownLimitPct,
          drawdownMode: created.drawdownMode,
          profitTargetPct: created.profitTargetPct,
          minTradingDays: created.minTradingDays,
          consistencyRulePct: created.consistencyRulePct,
          equityBasis: created.equityBasis,
          currency: created.currency,
          ruinThresholdPct: created.ruinThresholdPct,
        };
        checkStorage(saveAccountSettings(next));
        const uid = cloudUserRef.current?.id;
        if (uid) void syncSettingsToSupabase(uid, next).then(reportSyncFailure);
        return next;
      });
      setDrillFilter(null);
      notify(`Created account "${created.name}" (${created.currency}).`);
    },
    [checkStorage, notify, reportSyncFailure]
  );

  const handleUpdateAccount = useCallback(
    (updated: PropAccount) => {
      setAccounts((prev) => {
        const next = prev.map((a) => (a.id === updated.id ? updated : a));
        checkStorage(saveAccounts(next));
        const uid = cloudUserRef.current?.id;
        if (uid) void syncAccountsToSupabase(uid, [updated]).then(reportSyncFailure);
        return next;
      });
      if (updated.id === settings.activeAccountId) {
        setSettings((prev) => {
          const next: AccountSettings = {
            ...prev,
            brokerName: updated.brokerName,
            drawdownMode: updated.drawdownMode,
            accountEquity: updated.accountEquity,
            currency: updated.currency,
            minTradingDays: updated.minTradingDays,
            consistencyRulePct: updated.consistencyRulePct,
          };
          checkStorage(saveAccountSettings(next));
          const uid = cloudUserRef.current?.id;
          if (uid) void syncSettingsToSupabase(uid, next).then(reportSyncFailure);
          return next;
        });
      }
      notify(`Updated account "${updated.name}" (${updated.phase}).`);
    },
    [settings.activeAccountId, checkStorage, notify, reportSyncFailure]
  );

  const handleDeleteAccount = useCallback(
    (accountId: string) => {
      if (accounts.length <= 1) return;
      const target = accounts.find((a) => a.id === accountId);
      const remaining = accounts.filter((a) => a.id !== accountId);
      const removedTradeIds = stateRef.current.trades
        .filter((t) => (t.accountId ?? 'main') === accountId)
        .map((t) => t.id);
      const removedDiaryIds = stateRef.current.diaryEntries
        .filter((e) => (e.accountId ?? 'main') === accountId)
        .map((e) => e.id);

      setAccounts(remaining);
      checkStorage(saveAccounts(remaining));
      setTrades((prev) => {
        const next = prev.filter((t) => (t.accountId ?? 'main') !== accountId);
        checkStorage(saveTrades(next));
        return next;
      });
      setDiaryEntries((prev) => {
        const next = prev.filter((e) => (e.accountId ?? 'main') !== accountId);
        checkStorage(saveDiaryEntries(next));
        return next;
      });
      setCashFlows((prev) => {
        const next = prev.filter((c) => (c.accountId ?? 'main') !== accountId);
        checkStorage(saveCashFlows(next));
        return next;
      });
      setWatchlist((prev) => {
        const next = prev.filter((w) => (w.accountId ?? 'main') !== accountId);
        checkStorage(saveWatchlist(next));
        return next;
      });
      setLifeIndex((prev) => {
        const next = prev.filter((l) => (l.accountId ?? 'main') !== accountId);
        checkStorage(saveLifeIndex(next));
        return next;
      });
      setGoalsMap((prev) => {
        const next = { ...prev };
        delete next[accountId];
        checkStorage(saveGoals(next));
        return next;
      });
      setDailyReviews((prev) => {
        const next = prev.filter((r) => (r.accountId ?? 'main') !== accountId);
        checkStorage(saveDailyReviews(next));
        return next;
      });
      setWeeklyReviews((prev) => {
        const next = prev.filter((r) => (r.accountId ?? 'main') !== accountId);
        checkStorage(saveWeeklyReviews(next));
        return next;
      });

      const removedMissedIds = missedTrades
        .filter((m) => (m.accountId ?? 'main') === accountId)
        .map((m) => m.id);
      setMissedTrades((prev) => {
        const next = prev.filter((m) => (m.accountId ?? 'main') !== accountId);
        checkStorage(saveMissedTrades(next));
        return next;
      });

      const uid = cloudUserRef.current?.id;
      // Clean up orphaned chart screenshots locally & in Supabase Storage
      void (async () => {
        const ownerKeys = [
          ...removedTradeIds.map((id) => `trade:${id}`),
          ...removedDiaryIds.map((id) => `diary:${id}`),
          ...removedMissedIds.map((id) => `missed:${id}`),
        ];
        for (const key of ownerKeys) {
          const deletedShotIds = await deleteScreenshotsForOwner(key);
          if (uid) {
            for (const sId of deletedShotIds) {
              recordPendingDeletes('screenshots', [sId]);
              if (navigator.onLine) {
                void deleteScreenshotFromSupabase(uid, sId).then((res) => {
                  if (res.ok) clearPendingDeletes('screenshots', [sId]);
                });
              }
            }
          }
        }
      })();

      if (uid && navigator.onLine) {
        void deleteAccountFromSupabase(uid, accountId).then((res) => {
          if (!res.ok) {
            recordPendingDeletes('accounts', [accountId]);
            reportSyncFailure(res);
          }
        });
      } else {
        recordPendingDeletes('accounts', [accountId]);
      }
      if (settings.activeAccountId === accountId && remaining[0]) {
        const fb = remaining[0];
        setSettings((prev) => {
          const next: AccountSettings = {
            ...prev,
            activeAccountId: fb.id,
            brokerName: fb.brokerName,
            accountEquity: fb.accountEquity,
            defaultRiskPct: fb.defaultRiskPct,
            tradeCapPct: fb.tradeCapPct,
            monthlyCapPct: fb.monthlyCapPct,
            dailyLossLimitPct: fb.dailyLossLimitPct,
            maxDrawdownLimitPct: fb.maxDrawdownLimitPct,
            drawdownMode: fb.drawdownMode,
            profitTargetPct: fb.profitTargetPct,
            minTradingDays: fb.minTradingDays,
            consistencyRulePct: fb.consistencyRulePct,
            equityBasis: fb.equityBasis,
            currency: fb.currency,
            ruinThresholdPct: fb.ruinThresholdPct,
          };
          checkStorage(saveAccountSettings(next));
          if (uid) void syncSettingsToSupabase(uid, next).then(reportSyncFailure);
          return next;
        });
      }
      if (target) notify(`Deleted account "${target.name}".`);
    },
    [accounts, settings.activeAccountId, checkStorage, notify, reportSyncFailure]
  );

  const handleAddCustomInstrument = useCallback(
    (inst: InstrumentSpec) => {
      const upper = inst.symbol.trim().toUpperCase();
      const normalized = { ...inst, symbol: upper, isCustom: true };
      setCustomInstruments((prev) => {
        if (prev.some((i) => i.symbol.toUpperCase() === upper)) return prev;
        const next = [...prev, normalized];
        checkStorage(saveCustomInstruments(next));
        const uid = cloudUserRef.current?.id;
        if (uid) void syncCustomInstrumentToSupabase(uid, normalized).then(reportSyncFailure);
        return next;
      });
      notify(`Added custom instrument ${upper}.`);
    },
    [checkStorage, notify, reportSyncFailure]
  );

  const handleDeleteCustomInstrument = useCallback(
    (symbol: string) => {
      const upper = symbol.toUpperCase();
      setCustomInstruments((prev) => {
        const next = prev.filter((i) => i.symbol.toUpperCase() !== upper);
        checkStorage(saveCustomInstruments(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid && navigator.onLine) {
        void deleteCustomInstrumentFromSupabase(uid, upper).then((res) => {
          if (!res.ok) {
            recordPendingDeletes('instruments', [upper]);
            reportSyncFailure(res);
          }
        });
      } else {
        recordPendingDeletes('instruments', [upper]);
      }
      notify(`Removed custom instrument ${upper}.`);
    },
    [checkStorage, notify, reportSyncFailure]
  );

  const handleAddTrade = useCallback(
    (trade: TradeRecord) => {
      const stamped = {
        ...trade,
        accountId:
          trade.accountId && trade.accountId !== ALL_ACCOUNTS_KEY
            ? trade.accountId
            : writeAccountId,
        updatedAt: trade.updatedAt || new Date().toISOString(),
      };
      setTrades((prev) => {
        const next = [...prev, stamped];
        checkStorage(saveTrades(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) void syncTradesToSupabase(uid, [stamped]).then(reportSyncFailure);
      setLastUpdated(getLastUpdatedLabel());
    },
    [checkStorage, reportSyncFailure, writeAccountId]
  );

  const handleDuplicateTrade = useCallback(
    (source: TradeRecord): TradeRecord => {
      const num = stateRef.current.trades.reduce((m, t) => Math.max(m, t.tradeNumber), 0) + 1;
      const cloned: TradeRecord = {
        ...source,
        id: `T-${String(num).padStart(3, '0')}`,
        tradeNumber: num,
        accountId:
          source.accountId && source.accountId !== ALL_ACCOUNTS_KEY
            ? source.accountId
            : writeAccountId,
        date: new Date().toISOString().slice(0, 10),
        screenshotCount: 0,
        exitLegs: undefined,
        notes: source.notes ? `${source.notes} (Duplicated from ${source.id})` : `Duplicated from ${source.id}`,
        updatedAt: new Date().toISOString(),
      };
      setTrades((prev) => {
        const next = [...prev, cloned];
        checkStorage(saveTrades(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) void syncTradesToSupabase(uid, [cloned]).then(reportSyncFailure);
      setLastUpdated(getLastUpdatedLabel());
      notify(`Duplicated ${source.id} as ${cloned.id}.`);
      return cloned;
    },
    [checkStorage, reportSyncFailure, notify, writeAccountId]
  );

  const handleBulkAddTrades = useCallback(
    (newTrades: TradeRecord[]) => {
      const now = new Date().toISOString();
      const stamped = newTrades.map((t) => (t.updatedAt ? t : { ...t, updatedAt: now }));
      setTrades((prev) => {
        const next = [...prev, ...stamped];
        checkStorage(saveTrades(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) void syncTradesToSupabase(uid, stamped).then(reportSyncFailure);
      setLastUpdated(getLastUpdatedLabel());
    },
    [checkStorage, reportSyncFailure]
  );

  const handleUpdateTrade = useCallback(
    (updated: TradeRecord) => {
      const stamped = { ...updated, updatedAt: new Date().toISOString() };
      setTrades((prev) => {
        const next = prev.map((t) => (t.id === stamped.id ? stamped : t));
        checkStorage(saveTrades(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) void syncTradesToSupabase(uid, [stamped]).then(reportSyncFailure);
      setLastUpdated(getLastUpdatedLabel());
    },
    [checkStorage, reportSyncFailure]
  );

  const handleDeleteTrade = useCallback(
    (trade: TradeRecord) => {
      setTrades((prev) => {
        const next = prev.filter((t) => t.id !== trade.id);
        checkStorage(saveTrades(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid && navigator.onLine) {
        void deleteTradesFromSupabase(uid, [trade.id]).then((res) => {
          if (!res.ok) {
            recordPendingDeletes('trades', [trade.id]);
            reportSyncFailure(res);
          }
        });
      } else {
        recordPendingDeletes('trades', [trade.id]);
      }
      setLastUpdated(getLastUpdatedLabel());
      notify(`Deleted trade ${trade.id}.`, () => {
        clearPendingDeletes('trades', [trade.id]);
        setTrades((prev) => {
          if (prev.some((t) => t.id === trade.id)) return prev;
          const next = [...prev, trade].sort((a, b) => a.tradeNumber - b.tradeNumber);
          checkStorage(saveTrades(next));
          return next;
        });
        const restoreUid = cloudUserRef.current?.id;
        if (restoreUid) void syncTradesToSupabase(restoreUid, [trade]).then(reportSyncFailure);
        setLastUpdated(getLastUpdatedLabel());
        setToast({ message: `Restored trade ${trade.id}.` });
      });
    },
    [notify, checkStorage, reportSyncFailure]
  );

  const handleBulkDeleteTrades = useCallback(
    (ids: string[]) => {
      const idSet = new Set(ids);
      let removed: TradeRecord[] = [];
      setTrades((prev) => {
        removed = prev.filter((t) => idSet.has(t.id));
        const next = prev.filter((t) => !idSet.has(t.id));
        checkStorage(saveTrades(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid && navigator.onLine) {
        void deleteTradesFromSupabase(uid, ids).then((res) => {
          if (!res.ok) {
            recordPendingDeletes('trades', ids);
            reportSyncFailure(res);
          }
        });
      } else {
        recordPendingDeletes('trades', ids);
      }
      setLastUpdated(getLastUpdatedLabel());
      notify(`Deleted ${ids.length} trades.`, () => {
        clearPendingDeletes('trades', ids);
        setTrades((prev) => {
          const existing = new Set(prev.map((t) => t.id));
          const toRestore = removed.filter((t) => !existing.has(t.id));
          const next = [...prev, ...toRestore].sort((a, b) => a.tradeNumber - b.tradeNumber);
          checkStorage(saveTrades(next));
          return next;
        });
        const restoreUid = cloudUserRef.current?.id;
        if (restoreUid && removed.length > 0) {
          void syncTradesToSupabase(restoreUid, removed).then(reportSyncFailure);
        }
        setLastUpdated(getLastUpdatedLabel());
        setToast({ message: `Restored ${removed.length} trades.` });
      });
    },
    [notify, checkStorage, reportSyncFailure]
  );

  const handleBulkUpdateTrades = useCallback(
    (ids: string[], patch: Partial<TradeRecord>, summary?: string) => {
      const idSet = new Set(ids);
      const stamp = new Date().toISOString();
      const updatedRows = stateRef.current.trades
        .filter((t) => idSet.has(t.id))
        .map((t) => ({ ...t, ...patch, updatedAt: stamp }));
      if (updatedRows.length === 0) return;
      const byId = new Map(updatedRows.map((t) => [t.id, t]));
      setTrades((prev) => {
        const next = prev.map((t) => byId.get(t.id) ?? t);
        checkStorage(saveTrades(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) {
        void syncTradesToSupabase(uid, updatedRows).then(reportSyncFailure);
      }
      setLastUpdated(getLastUpdatedLabel());
      notify(summary || `Updated ${updatedRows.length} trades.`);
    },
    [notify, checkStorage, reportSyncFailure]
  );

  const handleBulkUpdateGrade = useCallback(
    (ids: string[], grade: TradeGrade) => {
      handleBulkUpdateTrades(ids, { grade }, `Updated ${ids.length} trades to Grade ${grade}.`);
    },
    [handleBulkUpdateTrades]
  );

  const handleAddDiaryEntry = useCallback(
    (entry: DiaryEntry) => {
      const stamped = entry.updatedAt ? entry : { ...entry, updatedAt: new Date().toISOString() };
      setDiaryEntries((prev) => {
        const next = [stamped, ...prev];
        checkStorage(saveDiaryEntries(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) void syncDiaryEntryToSupabase(uid, stamped).then(reportSyncFailure);
    },
    [checkStorage, reportSyncFailure]
  );

  const handleUpdateDiaryEntry = useCallback(
    (updated: DiaryEntry) => {
      const stamped = { ...updated, updatedAt: new Date().toISOString() };
      setDiaryEntries((prev) => {
        const next = prev.map((e) => (e.id === stamped.id ? stamped : e));
        checkStorage(saveDiaryEntries(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) void syncDiaryEntryToSupabase(uid, stamped).then(reportSyncFailure);
    },
    [checkStorage, reportSyncFailure]
  );

  const handleDeleteDiaryEntry = useCallback(
    (entry: DiaryEntry) => {
      setDiaryEntries((prev) => {
        const next = prev.filter((e) => e.id !== entry.id);
        checkStorage(saveDiaryEntries(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid && navigator.onLine) {
        void deleteDiaryEntryFromSupabase(uid, entry.id).then((res) => {
          if (!res.ok) {
            recordPendingDeletes('diary', [entry.id]);
            reportSyncFailure(res);
          }
        });
      } else {
        recordPendingDeletes('diary', [entry.id]);
      }
      notify(`Deleted diary entry "${entry.title}".`, () => {
        clearPendingDeletes('diary', [entry.id]);
        setDiaryEntries((prev) => {
          if (prev.some((e) => e.id === entry.id)) return prev;
          const next = [entry, ...prev].sort((a, b) => b.date.localeCompare(a.date));
          checkStorage(saveDiaryEntries(next));
          return next;
        });
        const restoreUid = cloudUserRef.current?.id;
        if (restoreUid) void syncDiaryEntryToSupabase(restoreUid, entry).then(reportSyncFailure);
        setToast({ message: `Restored diary entry "${entry.title}".` });
      });
    },
    [notify, checkStorage, reportSyncFailure]
  );

  const handleAddCashFlow = useCallback(
    (entry: Omit<CashFlowRecord, 'id'>) => {
      const created: CashFlowRecord = {
        ...entry,
        id: `cf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        accountId: entry.accountId ?? settings.activeAccountId,
        updatedAt: new Date().toISOString(),
      };
      setCashFlows((prev) => {
        const next = [created, ...prev].sort((a, b) => b.date.localeCompare(a.date));
        checkStorage(saveCashFlows(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) void syncCashFlowsToSupabase(uid, [created]).then(reportSyncFailure);
      setLastUpdated(getLastUpdatedLabel());
      notify(`Recorded ${created.type.toLowerCase()} of ${created.amount.toLocaleString()}.`);
    },
    [settings.activeAccountId, checkStorage, reportSyncFailure, notify]
  );

  const handleDeleteCashFlow = useCallback(
    (entry: CashFlowRecord) => {
      setCashFlows((prev) => {
        const next = prev.filter((c) => c.id !== entry.id);
        checkStorage(saveCashFlows(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid && navigator.onLine) {
        void deleteCashFlowFromSupabase(uid, entry.id).then((res) => {
          if (!res.ok) {
            recordPendingDeletes('cashFlows', [entry.id]);
            reportSyncFailure(res);
          }
        });
      } else {
        recordPendingDeletes('cashFlows', [entry.id]);
      }
      setLastUpdated(getLastUpdatedLabel());
      notify(`Deleted ${entry.type.toLowerCase()} entry.`, () => {
        clearPendingDeletes('cashFlows', [entry.id]);
        setCashFlows((prev) => {
          if (prev.some((c) => c.id === entry.id)) return prev;
          const next = [entry, ...prev].sort((a, b) => b.date.localeCompare(a.date));
          checkStorage(saveCashFlows(next));
          return next;
        });
        const restoreUid = cloudUserRef.current?.id;
        if (restoreUid) void syncCashFlowsToSupabase(restoreUid, [entry]).then(reportSyncFailure);
        setLastUpdated(getLastUpdatedLabel());
        setToast({ message: `Restored ${entry.type.toLowerCase()} entry.` });
      });
    },
    [notify, checkStorage, reportSyncFailure]
  );

  const handleUpsertWatchlistItem = useCallback(
    (item: WatchlistItem) => {
      const stamped = {
        ...item,
        accountId: item.accountId ?? settings.activeAccountId,
        updatedAt: new Date().toISOString(),
      };
      setWatchlist((prev) => {
        const exists = prev.some((w) => w.id === stamped.id);
        const next = exists
          ? prev.map((w) => (w.id === stamped.id ? stamped : w))
          : [...prev, stamped];
        checkStorage(saveWatchlist(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) void syncWatchlistToSupabase(uid, [stamped]).then(reportSyncFailure);
      setLastUpdated(getLastUpdatedLabel());
    },
    [settings.activeAccountId, checkStorage, reportSyncFailure]
  );

  const handleDeleteWatchlistItem = useCallback(
    (item: WatchlistItem) => {
      setWatchlist((prev) => {
        const next = prev.filter((w) => w.id !== item.id);
        checkStorage(saveWatchlist(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid && navigator.onLine) {
        void deleteWatchlistItemFromSupabase(uid, item.id).then((res) => {
          if (!res.ok) {
            recordPendingDeletes('watchlist', [item.id]);
            reportSyncFailure(res);
          }
        });
      } else {
        recordPendingDeletes('watchlist', [item.id]);
      }
      setLastUpdated(getLastUpdatedLabel());
      notify(`Removed ${item.pair} from watchlist.`);
    },
    [checkStorage, reportSyncFailure, notify]
  );

  const handleOpenWatchlistDraft = useCallback((draft: WatchlistDraft) => {
    setWatchlistDraft(draft);
    setActiveView('setup-checklist');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSaveLifeIndex = useCallback(
    (entry: LifeIndexEntry) => {
      const stamped: LifeIndexEntry = {
        ...entry,
        accountId: entry.accountId ?? settings.activeAccountId,
        updatedAt: new Date().toISOString(),
      };
      setLifeIndex((prev) => {
        const filtered = prev.filter(
          (l) =>
            !(
              (l.accountId ?? 'main') === (stamped.accountId ?? 'main') &&
              l.date === stamped.date &&
              l.id !== stamped.id
            )
        );
        const exists = filtered.some((l) => l.id === stamped.id);
        const next = (exists
          ? filtered.map((l) => (l.id === stamped.id ? stamped : l))
          : [stamped, ...filtered]
        ).sort((a, b) => b.date.localeCompare(a.date));
        checkStorage(saveLifeIndex(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) void syncLifeIndexToSupabase(uid, [stamped]).then(reportSyncFailure);
      setLastUpdated(getLastUpdatedLabel());
    },
    [settings.activeAccountId, checkStorage, reportSyncFailure]
  );

  const handleDeleteLifeIndex = useCallback(
    (entry: LifeIndexEntry) => {
      setLifeIndex((prev) => {
        const next = prev.filter((l) => l.id !== entry.id);
        checkStorage(saveLifeIndex(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid && navigator.onLine) {
        void deleteLifeIndexEntryFromSupabase(uid, entry.id).then((res) => {
          if (!res.ok) {
            recordPendingDeletes('lifeIndex', [entry.id]);
            reportSyncFailure(res);
          }
        });
      } else {
        recordPendingDeletes('lifeIndex', [entry.id]);
      }
      setLastUpdated(getLastUpdatedLabel());
      notify(`Deleted Life Index entry for ${entry.date}.`);
    },
    [checkStorage, reportSyncFailure, notify]
  );

  const handleSaveGoals = useCallback(
    (goals: JournalGoals) => {
      const stamped: JournalGoals = {
        ...goals,
        accountId: goals.accountId && goals.accountId !== ALL_ACCOUNTS_KEY ? goals.accountId : writeAccountId,
        updatedAt: new Date().toISOString(),
      };
      setGoalsMap((prev) => {
        const next = { ...prev, [stamped.accountId]: stamped };
        checkStorage(saveGoals(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) void syncGoalsToSupabase(uid, stamped).then(reportSyncFailure);
      notify('Saved account trading goals.');
    },
    [checkStorage, notify, reportSyncFailure, writeAccountId]
  );

  const handleSaveDailyReview = useCallback(
    (review: DailyReviewEntry) => {
      const stamped: DailyReviewEntry = {
        ...review,
        accountId:
          review.accountId && review.accountId !== ALL_ACCOUNTS_KEY
            ? review.accountId
            : writeAccountId,
        updatedAt: new Date().toISOString(),
      };
      setDailyReviews((prev) => {
        const filtered = prev.filter((r) => !(r.date === stamped.date && r.id !== stamped.id && (r.accountId ?? 'main') === (stamped.accountId ?? 'main')));
        const exists = filtered.some((r) => r.id === stamped.id);
        const next = (exists
          ? filtered.map((r) => (r.id === stamped.id ? stamped : r))
          : [stamped, ...filtered]
        ).sort((a, b) => b.date.localeCompare(a.date));
        checkStorage(saveDailyReviews(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) void syncDailyReviewToSupabase(uid, stamped).then(reportSyncFailure);
    },
    [checkStorage, reportSyncFailure, writeAccountId]
  );

  const handleDeleteDailyReview = useCallback(
    (review: DailyReviewEntry) => {
      setDailyReviews((prev) => {
        const next = prev.filter((r) => r.id !== review.id);
        checkStorage(saveDailyReviews(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid && navigator.onLine) {
        void deleteDailyReviewFromSupabase(uid, review.id).then((res) => {
          if (!res.ok) {
            recordPendingDeletes('dailyReviews', [review.id]);
            reportSyncFailure(res);
          }
        });
      } else {
        recordPendingDeletes('dailyReviews', [review.id]);
      }
      notify(`Deleted daily review for ${review.date}.`);
    },
    [checkStorage, notify, reportSyncFailure]
  );

  const handleSaveWeeklyReview = useCallback(
    (review: WeeklyReviewEntry) => {
      const stamped: WeeklyReviewEntry = {
        ...review,
        accountId:
          review.accountId && review.accountId !== ALL_ACCOUNTS_KEY
            ? review.accountId
            : writeAccountId,
        updatedAt: new Date().toISOString(),
      };
      setWeeklyReviews((prev) => {
        const exists = prev.some((r) => r.id === stamped.id);
        const next = (exists
          ? prev.map((r) => (r.id === stamped.id ? stamped : r))
          : [stamped, ...prev]
        ).sort((a, b) => b.weekStart.localeCompare(a.weekStart));
        checkStorage(saveWeeklyReviews(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) void syncWeeklyReviewToSupabase(uid, stamped).then(reportSyncFailure);
    },
    [checkStorage, reportSyncFailure, writeAccountId]
  );

  const handleDeleteWeeklyReview = useCallback(
    (review: WeeklyReviewEntry) => {
      setWeeklyReviews((prev) => {
        const next = prev.filter((r) => r.id !== review.id);
        checkStorage(saveWeeklyReviews(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid && navigator.onLine) {
        void deleteWeeklyReviewFromSupabase(uid, review.id).then((res) => {
          if (!res.ok) {
            recordPendingDeletes('weeklyReviews', [review.id]);
            reportSyncFailure(res);
          }
        });
      } else {
        recordPendingDeletes('weeklyReviews', [review.id]);
      }
      notify(`Deleted weekly review starting ${review.weekStart}.`);
    },
    [checkStorage, notify, reportSyncFailure]
  );

  const handleAddMissedTrade = useCallback(
    (item: MissedTradeRecord) => {
      const stamped: MissedTradeRecord = {
        ...item,
        accountId:
          item.accountId && item.accountId !== ALL_ACCOUNTS_KEY
            ? item.accountId
            : writeAccountId,
        updatedAt: new Date().toISOString(),
      };
      setMissedTrades((prev) => {
        const next = [stamped, ...prev].sort((a, b) => b.date.localeCompare(a.date));
        checkStorage(saveMissedTrades(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) void syncMissedTradeToSupabase(uid, stamped).then(reportSyncFailure);
    },
    [checkStorage, reportSyncFailure, writeAccountId]
  );

  const handleUpdateMissedTrade = useCallback(
    (item: MissedTradeRecord) => {
      const stamped: MissedTradeRecord = {
        ...item,
        accountId:
          item.accountId && item.accountId !== ALL_ACCOUNTS_KEY
            ? item.accountId
            : writeAccountId,
        updatedAt: new Date().toISOString(),
      };
      setMissedTrades((prev) => {
        const next = prev
          .map((m) => (m.id === stamped.id ? stamped : m))
          .sort((a, b) => b.date.localeCompare(a.date));
        checkStorage(saveMissedTrades(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) void syncMissedTradeToSupabase(uid, stamped).then(reportSyncFailure);
      notify(`Updated missed setup ${stamped.instrument}.`);
    },
    [checkStorage, notify, reportSyncFailure, writeAccountId]
  );

  const handleDeleteMissedTrade = useCallback(
    (item: MissedTradeRecord) => {
      setMissedTrades((prev) => {
        const next = prev.filter((m) => m.id !== item.id);
        checkStorage(saveMissedTrades(next));
        return next;
      });
      void (async () => {
        const deletedIds = await deleteScreenshotsForOwner(`missed:${item.id}`);
        const uid = cloudUserRef.current?.id;
        if (uid) {
          for (const sid of deletedIds) {
            recordPendingDeletes('screenshots', [sid]);
            if (navigator.onLine) {
              void deleteScreenshotFromSupabase(uid, sid).then((res) => {
                if (res.ok) clearPendingDeletes('screenshots', [sid]);
              });
            }
          }
        }
      })();
      const uid = cloudUserRef.current?.id;
      if (uid && navigator.onLine) {
        void deleteMissedTradeFromSupabase(uid, item.id).then((res) => {
          if (!res.ok) {
            recordPendingDeletes('missedTrades', [item.id]);
            reportSyncFailure(res);
          }
        });
      } else {
        recordPendingDeletes('missedTrades', [item.id]);
      }
      notify(`Deleted missed setup ${item.instrument}.`);
    },
    [checkStorage, notify, reportSyncFailure]
  );

  const handleUpdateTradeShotCount = useCallback(
    (tradeId: string, count: number) => {
      const existing = stateRef.current.trades.find((t) => t.id === tradeId);
      if (!existing) return;
      const updatedTrade: TradeRecord = {
        ...existing,
        screenshotCount: count > 0 ? count : undefined,
        updatedAt: new Date().toISOString(),
      };
      setTrades((prev) => {
        const next = prev.map((t) => (t.id === tradeId ? updatedTrade : t));
        checkStorage(saveTrades(next));
        return next;
      });
      const uid = cloudUserRef.current?.id;
      if (uid) {
        void syncTradesToSupabase(uid, [updatedTrade]).then(reportSyncFailure);
      }
    },
    [checkStorage, reportSyncFailure]
  );

  const handleImportBackup = useCallback(
    (backup: ImportedBackup) => {
      const parts: string[] = [];
      if (backup.trades) {
        setTrades(backup.trades);
        checkStorage(saveTrades(backup.trades));
        setLastUpdated(getLastUpdatedLabel());
        parts.push(`${backup.trades.length} trades`);
      }
      if (backup.diaryEntries) {
        setDiaryEntries(backup.diaryEntries);
        checkStorage(saveDiaryEntries(backup.diaryEntries));
        parts.push(`${backup.diaryEntries.length} diary entries`);
      }
      if (backup.cashFlows) {
        setCashFlows(backup.cashFlows);
        checkStorage(saveCashFlows(backup.cashFlows));
        parts.push(`${backup.cashFlows.length} cash flow entries`);
      }
      if (backup.watchlist) {
        setWatchlist(backup.watchlist);
        checkStorage(saveWatchlist(backup.watchlist));
        parts.push(`${backup.watchlist.length} watchlist items`);
      }
      if (backup.lifeIndex) {
        setLifeIndex(backup.lifeIndex);
        checkStorage(saveLifeIndex(backup.lifeIndex));
        parts.push(`${backup.lifeIndex.length} life index entries`);
      }
      if (backup.goals) {
        setGoalsMap(backup.goals);
        checkStorage(saveGoals(backup.goals));
        parts.push(`${Object.keys(backup.goals).length} goal profiles`);
      }
      if (backup.dailyReviews) {
        setDailyReviews(backup.dailyReviews);
        checkStorage(saveDailyReviews(backup.dailyReviews));
        parts.push(`${backup.dailyReviews.length} daily reviews`);
      }
      if (backup.weeklyReviews) {
        setWeeklyReviews(backup.weeklyReviews);
        checkStorage(saveWeeklyReviews(backup.weeklyReviews));
        parts.push(`${backup.weeklyReviews.length} weekly reviews`);
      }
      if (backup.missedTrades) {
        setMissedTrades(backup.missedTrades);
        checkStorage(saveMissedTrades(backup.missedTrades));
        parts.push(`${backup.missedTrades.length} missed trades`);
      }
      if (backup.accounts) {
        setAccounts(backup.accounts);
        checkStorage(saveAccounts(backup.accounts));
        parts.push(`${backup.accounts.length} accounts`);
      }
      if (backup.customInstruments) {
        setCustomInstruments(backup.customInstruments);
        checkStorage(saveCustomInstruments(backup.customInstruments));
        parts.push(`${backup.customInstruments.length} custom instruments`);
      }
      if (backup.settings) {
        setSettings((prev) => {
          const merged: AccountSettings = { ...prev, ...backup.settings };
          checkStorage(saveAccountSettings(merged));
          return merged;
        });
        parts.push('account settings');
      }
      if (backup.screenshots && backup.screenshots.length > 0) {
        const uid = cloudUserRef.current?.id;
        void (async () => {
          for (const shot of backup.screenshots ?? []) {
            await saveScreenshot(shot);
            if (uid) void uploadScreenshotToSupabase(uid, shot);
          }
        })();
        parts.push(`${backup.screenshots.length} chart snapshots`);
      }
      setDrillFilter(null);
      const uid = cloudUserRef.current?.id;
      if (uid) {
        void pushFullWorkspaceToSupabase(uid, {
          trades: backup.trades ?? stateRef.current.trades,
          diaryEntries: backup.diaryEntries ?? stateRef.current.diaryEntries,
          cashFlows: backup.cashFlows ?? stateRef.current.cashFlows,
          watchlist: backup.watchlist ?? stateRef.current.watchlist,
          lifeIndex: backup.lifeIndex ?? stateRef.current.lifeIndex,
          goals: Object.values(backup.goals ?? stateRef.current.goalsMap),
          dailyReviews: backup.dailyReviews ?? stateRef.current.dailyReviews,
          weeklyReviews: backup.weeklyReviews ?? stateRef.current.weeklyReviews,
          missedTrades: backup.missedTrades ?? stateRef.current.missedTrades,
          accounts: backup.accounts ?? stateRef.current.accounts,
          customInstruments: backup.customInstruments ?? stateRef.current.customInstruments,
          settings: backup.settings
            ? { ...stateRef.current.settings, ...backup.settings }
            : stateRef.current.settings,
        }).then(reportSyncFailure);
      }
      notify(`Imported ${parts.join(', ')}.`);
    },
    [notify, checkStorage, reportSyncFailure]
  );

  const handleResetSampleData = useCallback(() => {
    const {
      trades: seededTrades,
      diary,
      cashFlows: resetCashFlows,
      settings: defaultSettings,
      accounts: defaultAccounts,
      goals: resetGoals,
      dailyReviews: resetDailyReviews,
      weeklyReviews: resetWeeklyReviews,
      missedTrades: resetMissedTrades,
    } = resetAllData();
    clearAllPendingDeletes();
    setTrades(seededTrades);
    setDiaryEntries(diary);
    setCashFlows(resetCashFlows);
    setWatchlist([]);
    setLifeIndex([]);
    setGoalsMap(resetGoals);
    setDailyReviews(resetDailyReviews);
    setWeeklyReviews(resetWeeklyReviews);
    setMissedTrades(resetMissedTrades);
    setAccounts(defaultAccounts);
    setSettings(defaultSettings);
    setLastUpdated(getLastUpdatedLabel());
    setDrillFilter(null);
    notify(
      `Reset ledger to ${seededTrades.length} sample trades and ${diary.length} diary entries.`
    );
  }, [notify]);

  const handleNavigate = useCallback((view: ActiveView) => {
    if (view !== 'trade-log') {
      setDrillFilter(null);
    }
    setActiveView(view);
    writeHashRoute(view, null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleDrillToTrades = useCallback((filter: TradeLogDrillFilter) => {
    setDrillFilter(filter);
    setActiveView('trade-log');
    writeHashRoute('trade-log', filter.tradeId ?? null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectTradeId = useCallback((tradeId: string | null) => {
    writeHashRoute('trade-log', tradeId);
  }, []);

  const handleOpenWorkspaceTab = useCallback((tab: WorkspaceModalTab) => {
    setHeaderModalRequest({ tab, nonce: Date.now() });
  }, []);

  // Power-user keyboard shortcuts (Cmd/Ctrl+K palette + view jumps)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;

      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        handleNavigate('setup-checklist');
      } else if (e.key === '/') {
        e.preventDefault();
        handleNavigate('trade-log');
        window.setTimeout(() => {
          document.getElementById('trade-log-search')?.focus();
        }, 50);
      } else if (e.key === '1') {
        handleNavigate('trade-log');
      } else if (e.key === '2') {
        handleNavigate('performance');
      } else if (e.key === '3') {
        handleNavigate('risk-simulator');
      } else if (e.key === '4') {
        handleNavigate('setup-checklist');
      } else if (e.key === '5') {
        handleNavigate('watchlist');
      } else if (e.key === '6') {
        handleNavigate('elder-diary');
      } else if (e.key === '7') {
        handleNavigate('rulebook');
      } else if (e.key === '8') {
        handleNavigate('edge-lab');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNavigate]);

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
      <Header
        activeView={activeView}
        onNavigate={handleNavigate}
        onLogNewTrade={() => handleNavigate('setup-checklist')}
        accounts={accounts}
        activeAccountId={settings.activeAccountId}
        onSwitchAccount={handleSwitchAccount}
        onCreateAccount={handleCreateAccount}
        onUpdateAccount={handleUpdateAccount}
        onDeleteAccount={handleDeleteAccount}
        customInstruments={customInstruments}
        onAddCustomInstrument={handleAddCustomInstrument}
        onDeleteCustomInstrument={handleDeleteCustomInstrument}
        cashFlows={activeCashFlows}
        activeCurrency={settings.currency}
        onAddCashFlow={handleAddCashFlow}
        onDeleteCashFlow={handleDeleteCashFlow}
        cloudUser={cloudUser}
        cloudSyncBusy={cloudSyncBusy}
        onCloudPull={() => handleCloudPull(false)}
        onCloudPush={() => handleCloudPush(false)}
        onNotify={notify}
        onOpenPalette={() => setPaletteOpen(true)}
        modalRequest={headerModalRequest}
        writeAccountId={writeAccountId}
        activeGoals={activeGoals}
        goalsProgress={goalsProgress}
        onSaveGoals={handleSaveGoals}
        syncStatus={syncStatus}
        lastSyncedAt={lastSyncedAt}
        lastPayloadBytes={lastPayloadBytes}
        autoSyncEnabled={autoSyncEnabled}
        onToggleAutoSync={handleToggleAutoSync}
        syncError={syncError}
        syncMessage={syncMessage}
      />

      <main
        id="top"
        className="flex-1 w-full max-w-[1440px] mx-auto px-gutter-md md:px-page-margin py-gutter-xl flex flex-col gap-gutter-lg"
      >
        <ErrorBoundary
          scope={activeView.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
          resetKey={activeView}
        >
          <Suspense
            fallback={
              <div
                role="status"
                className="w-full py-16 flex items-center justify-center font-mono text-mono-sm uppercase tracking-wide text-light-on-surface-variant"
              >
                Loading view…
              </div>
            }
          >
            {activeView === 'performance' && (
              <PerformanceEdgeView
                trades={activeTrades}
                diaryEntries={activeDiaryEntries}
                cashFlows={activeCashFlows}
                allCashFlows={cashFlows}
                watchlist={watchlist}
                lifeIndex={lifeIndex}
                goals={goalsMap}
                dailyReviews={dailyReviews}
                weeklyReviews={weeklyReviews}
                missedTrades={missedTrades}
                settings={settings}
                accounts={accounts}
                customInstruments={customInstruments}
                onUpdateSettings={handleUpdateSettings}
                activeSystem={activeSystem}
                onSystemChange={setActiveSystem}
                onOpenRiskSimulator={() => handleNavigate('risk-simulator')}
                onDrillToTrades={handleDrillToTrades}
                onImportBackup={handleImportBackup}
                onResetSampleData={handleResetSampleData}
                onNotify={notify}
              />
            )}

            {activeView === 'trade-log' && (
              <TradeLogView
                trades={activeTrades}
                allTrades={trades}
                nextTradeNumber={nextTradeNumber}
                customInstruments={customInstruments}
                accounts={accounts}
                settings={isAllAccounts ? { ...settings, activeAccountId: writeAccountId } : settings}
                drillFilter={drillFilter}
                onClearDrillFilter={() => {
                  setDrillFilter(null);
                  writeHashRoute('trade-log', null);
                }}
                onUpdateTrade={handleUpdateTrade}
                onDeleteTrade={handleDeleteTrade}
                onDuplicateTrade={handleDuplicateTrade}
                onSelectTradeId={handleSelectTradeId}
                onBulkAddTrades={handleBulkAddTrades}
                onBulkDeleteTrades={handleBulkDeleteTrades}
                onBulkUpdateGrade={handleBulkUpdateGrade}
                onBulkUpdateTrades={handleBulkUpdateTrades}
                onLogNewTrade={() => handleNavigate('setup-checklist')}
                onNotify={notify}
              />
            )}

            {activeView === 'setup-checklist' && (
              <SetupChecklistView
                trades={activeTrades}
                nextTradeNumber={nextTradeNumber}
                customInstruments={customInstruments}
                settings={isAllAccounts ? { ...settings, activeAccountId: writeAccountId } : settings}
                watchlistDraft={watchlistDraft}
                onClearWatchlistDraft={() => setWatchlistDraft(null)}
                lifeIndexEntries={activeLifeIndex}
                onAddTrade={handleAddTrade}
                onOpenRulebook={() => handleNavigate('rulebook')}
                onNotify={notify}
              />
            )}

            {activeView === 'watchlist' && (
              <WatchlistView
                items={activeWatchlist}
                settings={isAllAccounts ? { ...settings, activeAccountId: writeAccountId } : settings}
                onUpsertItem={handleUpsertWatchlistItem}
                onDeleteItem={handleDeleteWatchlistItem}
                onOpenDraft={handleOpenWatchlistDraft}
                onNotify={notify}
              />
            )}

            {activeView === 'elder-diary' && (
              <ElderDiaryView
                entries={activeDiaryEntries}
                trades={activeTrades}
                activeAccountId={writeAccountId}
                settings={settings}
                missedTrades={activeMissedTrades}
                lifeIndexEntries={activeLifeIndex}
                onSaveLifeIndex={handleSaveLifeIndex}
                onDeleteLifeIndex={handleDeleteLifeIndex}
                dailyReviews={activeDailyReviews}
                weeklyReviews={activeWeeklyReviews}
                onSaveDailyReview={handleSaveDailyReview}
                onDeleteDailyReview={handleDeleteDailyReview}
                onSaveWeeklyReview={handleSaveWeeklyReview}
                onDeleteWeeklyReview={handleDeleteWeeklyReview}
                onAddEntry={handleAddDiaryEntry}
                onUpdateEntry={handleUpdateDiaryEntry}
                onDeleteEntry={handleDeleteDiaryEntry}
                onOpenTrade={(tradeId) => handleDrillToTrades({ tradeId })}
                onNotify={notify}
              />
            )}

            {activeView === 'risk-simulator' && (
              <RiskSimulatorView
                trades={activeTrades}
                settings={settings}
                onBack={() => handleNavigate('performance')}
                onOpenRulebook={() => handleNavigate('rulebook')}
                onNotify={notify}
              />
            )}

            {activeView === 'edge-lab' && (
              <EdgeLabView
                trades={activeTrades}
                missedTrades={activeMissedTrades}
                diaryEntries={activeDiaryEntries}
                settings={settings}
                customInstruments={customInstruments}
                writeAccountId={writeAccountId}
                onDrillToTrades={handleDrillToTrades}
                onAddMissedTrade={handleAddMissedTrade}
                onUpdateMissedTrade={handleUpdateMissedTrade}
                onDeleteMissedTrade={handleDeleteMissedTrade}
                onConvertToTrade={handleOpenWatchlistDraft}
                onUpdateTradeShotCount={handleUpdateTradeShotCount}
                onNotify={notify}
              />
            )}

            {activeView === 'rulebook' && <RulebookView onNavigate={handleNavigate} />}
          </Suspense>
        </ErrorBoundary>
      </main>

      <Footer
        lastUpdated={lastUpdated}
        onOpenRulebook={() => handleNavigate('rulebook')}
        onOpenPalette={() => setPaletteOpen(true)}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        accounts={accounts}
        activeAccountId={settings.activeAccountId}
        trades={trades}
        onNavigate={handleNavigate}
        onSelectAccount={handleSwitchAccount}
        onOpenTrade={(tradeId) => handleDrillToTrades({ tradeId })}
        onOpenWorkspaceTab={handleOpenWorkspaceTab}
      />

      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 left-5 z-50 px-gutter-md py-1.5 bg-light-surface-container-lowest text-light-on-surface border border-warning rounded-sm font-label text-label-sm flex items-center gap-2"
        >
          <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" />
          Offline Mode — changes saved locally
        </div>
      )}

      {/* Action Toast with optional Undo */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 right-5 z-50 px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary border border-light-primary rounded-sm font-body text-body-md max-w-md flex items-center gap-gutter-sm"
        >
          <span className="flex-1">{toast.message}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={toast.undo}
              className="px-2 py-0.5 border border-light-on-primary/50 rounded-sm font-label text-label-sm uppercase tracking-wider hover:bg-light-on-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-on-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              Undo
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="p-0.5 text-light-on-primary/80 hover:text-light-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-on-primary shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
