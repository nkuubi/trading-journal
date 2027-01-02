import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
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
import {
  blobToDataUrl,
  dataUrlToBlob,
  ScreenshotAttachment,
} from './screenshots';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';
const SCREENSHOT_BUCKET = 'meridian-screenshots';

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    SUPABASE_URL.startsWith('https://') &&
    !SUPABASE_URL.includes('YOUR_PROJECT')
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export interface SupabaseSyncResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface WorkspaceSnapshot {
  settings: AccountSettings | null;
  accounts: PropAccount[];
  customInstruments: InstrumentSpec[];
  trades: TradeRecord[];
  diaryEntries: DiaryEntry[];
  cashFlows: CashFlowRecord[];
  watchlist: WatchlistItem[];
  lifeIndex: LifeIndexEntry[];
  goals: JournalGoals[];
  dailyReviews: DailyReviewEntry[];
  weeklyReviews: WeeklyReviewEntry[];
  missedTrades: MissedTradeRecord[];
}

export interface PushWorkspaceMeta {
  payloadBytes: number;
  updatedAt: string;
}

export interface RemoteScreenshotMeta {
  id: string;
  owner_key: string;
  storage_path: string;
  label: string;
  created_at: string;
}

export type SupabaseAuthUser = User;

function notConfigured<T>(): SupabaseSyncResult<T> {
  return {
    ok: false,
    error: 'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel or .env.',
  };
}

function getErrMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return 'Unexpected cloud sync error.';
}

function parseMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function stamp<T extends { updatedAt?: string }>(item: T, serverUpdatedAt?: string): T {
  if (item.updatedAt) return item;
  if (serverUpdatedAt) return { ...item, updatedAt: serverUpdatedAt };
  return item;
}

function mergeByKey<T extends { updatedAt?: string }>(
  local: T[],
  remote: T[],
  keyFn: (item: T) => string
): { merged: T[]; hasLocalChanges: boolean } {
  const localMap = new Map<string, T>();
  for (const item of local) localMap.set(keyFn(item), item);

  const remoteMap = new Map<string, T>();
  for (const item of remote) remoteMap.set(keyFn(item), item);

  const merged: T[] = [];
  let hasLocalChanges = false;

  for (const [k, rItem] of remoteMap.entries()) {
    const lItem = localMap.get(k);
    if (!lItem) {
      merged.push(rItem);
    } else if (parseMs(lItem.updatedAt) > parseMs(rItem.updatedAt)) {
      merged.push(lItem);
      hasLocalChanges = true;
    } else {
      merged.push(rItem);
    }
  }

  for (const [k, lItem] of localMap.entries()) {
    if (!remoteMap.has(k)) {
      merged.push(lItem);
      hasLocalChanges = true;
    }
  }

  return { merged, hasLocalChanges };
}

/**
 * Last-write-wins merge across local & remote snapshots using updatedAt timestamps.
 * Reports local winners so the caller uploads both new records and newer local edits.
 */
export function mergeWorkspaceSnapshots(
  local: WorkspaceSnapshot,
  remote: WorkspaceSnapshot
): { merged: WorkspaceSnapshot; hasLocalChanges: boolean } {
  const acc = mergeByKey(local.accounts, remote.accounts, (a) => a.id);
  const inst = mergeByKey(
    local.customInstruments,
    remote.customInstruments,
    (i) => i.symbol.toUpperCase()
  );
  const trd = mergeByKey(local.trades, remote.trades, (t) => t.id);
  const dry = mergeByKey(local.diaryEntries, remote.diaryEntries, (d) => d.id);
  const cf = mergeByKey(local.cashFlows, remote.cashFlows, (c) => c.id);
  const wl = mergeByKey(local.watchlist, remote.watchlist, (w) => w.id);
  const li = mergeByKey(local.lifeIndex, remote.lifeIndex, (e) => e.id);
  const gl = mergeByKey(local.goals, remote.goals, (g) => g.accountId);
  const dr = mergeByKey(local.dailyReviews, remote.dailyReviews, (r) => r.id);
  const wr = mergeByKey(local.weeklyReviews, remote.weeklyReviews, (r) => r.id);
  const mt = mergeByKey(local.missedTrades, remote.missedTrades, (m) => m.id);

  let settings: AccountSettings | null = remote.settings ?? local.settings;
  let hasLocalSettingsChange = Boolean(local.settings && !remote.settings);
  if (local.settings && remote.settings) {
    hasLocalSettingsChange =
      parseMs(local.settings.updatedAt) > parseMs(remote.settings.updatedAt);
    settings = hasLocalSettingsChange ? local.settings : remote.settings;
  }

  const hasLocalChanges =
    hasLocalSettingsChange ||
    acc.hasLocalChanges ||
    inst.hasLocalChanges ||
    trd.hasLocalChanges ||
    dry.hasLocalChanges ||
    cf.hasLocalChanges ||
    wl.hasLocalChanges ||
    li.hasLocalChanges ||
    gl.hasLocalChanges ||
    dr.hasLocalChanges ||
    wr.hasLocalChanges ||
    mt.hasLocalChanges;

  return {
    merged: {
      settings,
      accounts: acc.merged,
      customInstruments: inst.merged,
      trades: trd.merged.sort((a, b) => a.tradeNumber - b.tradeNumber),
      diaryEntries: dry.merged.sort((a, b) => b.date.localeCompare(a.date)),
      cashFlows: cf.merged.sort((a, b) => b.date.localeCompare(a.date)),
      watchlist: wl.merged,
      lifeIndex: li.merged.sort((a, b) => b.date.localeCompare(a.date)),
      goals: gl.merged,
      dailyReviews: dr.merged.sort((a, b) => b.date.localeCompare(a.date)),
      weeklyReviews: wr.merged.sort((a, b) => b.weekStart.localeCompare(a.weekStart)),
      missedTrades: mt.merged.sort((a, b) => b.date.localeCompare(a.date)),
    },
    hasLocalChanges,
  };
}

export async function signInWithSupabaseEmail(
  email: string,
  password: string
): Promise<SupabaseSyncResult<User>> {
  if (!supabase) return notConfigured();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { ok: false, error: error?.message || 'Sign-in failed.' };
  return { ok: true, data: data.user };
}

export async function signUpWithSupabaseEmail(
  email: string,
  password: string
): Promise<SupabaseSyncResult<{ user: User | null; needsConfirmation: boolean }>> {
  if (!supabase) return notConfigured();
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return { ok: false, error: error.message };
  return {
    ok: true,
    data: {
      user: data.user,
      needsConfirmation: Boolean(data.user && !data.session),
    },
  };
}

export async function signInWithSupabaseGoogle(): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
    },
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function signOutSupabase(): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase.auth.signOut();
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function pullWorkspaceFromSupabase(
  userId: string
): Promise<SupabaseSyncResult<WorkspaceSnapshot>> {
  if (!supabase) return notConfigured();
  try {
    const [
      settingsRes,
      accountsRes,
      instRes,
      tradesRes,
      diaryRes,
      cfRes,
      wlRes,
      liRes,
      goalsRes,
      dailyRevRes,
      weeklyRevRes,
      missedRes,
    ] = await Promise.all([
      supabase
        .from('meridian_settings')
        .select('data, updated_at')
        .eq('user_id', userId)
        .maybeSingle(),
      supabase.from('meridian_accounts').select('data, updated_at').eq('user_id', userId),
      supabase
        .from('meridian_custom_instruments')
        .select('data, updated_at')
        .eq('user_id', userId),
      supabase
        .from('meridian_trades')
        .select('data, updated_at')
        .eq('user_id', userId)
        .order('trade_date', { ascending: true }),
      supabase
        .from('meridian_diary_entries')
        .select('data, updated_at')
        .eq('user_id', userId)
        .order('entry_date', { ascending: false }),
      supabase
        .from('meridian_cash_flows')
        .select('data, updated_at')
        .eq('user_id', userId)
        .order('flow_date', { ascending: false }),
      supabase.from('meridian_watchlist').select('data, updated_at').eq('user_id', userId),
      supabase
        .from('meridian_life_index')
        .select('data, updated_at')
        .eq('user_id', userId)
        .order('entry_date', { ascending: false }),
      supabase.from('meridian_goals').select('data, updated_at').eq('user_id', userId),
      supabase
        .from('meridian_daily_reviews')
        .select('data, updated_at')
        .eq('user_id', userId)
        .order('review_date', { ascending: false }),
      supabase
        .from('meridian_weekly_reviews')
        .select('data, updated_at')
        .eq('user_id', userId)
        .order('week_start', { ascending: false }),
      supabase
        .from('meridian_missed_trades')
        .select('data, updated_at')
        .eq('user_id', userId)
        .order('trade_date', { ascending: false }),
    ]);

    const firstErr =
      settingsRes.error ||
      accountsRes.error ||
      instRes.error ||
      tradesRes.error ||
      diaryRes.error ||
      cfRes.error ||
      wlRes.error ||
      liRes.error ||
      goalsRes.error ||
      dailyRevRes.error ||
      weeklyRevRes.error ||
      missedRes.error;
    if (firstErr) return { ok: false, error: firstErr.message };

    const settingsRaw = settingsRes.data?.data as AccountSettings | undefined;
    return {
      ok: true,
      data: {
        settings: settingsRaw
          ? stamp(settingsRaw, settingsRes.data?.updated_at as string | undefined)
          : null,
        accounts: (accountsRes.data ?? []).map((r) =>
          stamp(r.data as PropAccount, r.updated_at as string | undefined)
        ),
        customInstruments: (instRes.data ?? []).map((r) =>
          stamp(r.data as InstrumentSpec, r.updated_at as string | undefined)
        ),
        trades: (tradesRes.data ?? [])
          .map((r) => stamp(r.data as TradeRecord, r.updated_at as string | undefined))
          .sort((a, b) => a.tradeNumber - b.tradeNumber),
        diaryEntries: (diaryRes.data ?? []).map((r) =>
          stamp(r.data as DiaryEntry, r.updated_at as string | undefined)
        ),
        cashFlows: (cfRes.data ?? []).map((r) =>
          stamp(r.data as CashFlowRecord, r.updated_at as string | undefined)
        ),
        watchlist: (wlRes.data ?? []).map((r) =>
          stamp(r.data as WatchlistItem, r.updated_at as string | undefined)
        ),
        lifeIndex: (liRes.data ?? []).map((r) =>
          stamp(r.data as LifeIndexEntry, r.updated_at as string | undefined)
        ),
        goals: (goalsRes.data ?? []).map((r) =>
          stamp(r.data as JournalGoals, r.updated_at as string | undefined)
        ),
        dailyReviews: (dailyRevRes.data ?? []).map((r) =>
          stamp(r.data as DailyReviewEntry, r.updated_at as string | undefined)
        ),
        weeklyReviews: (weeklyRevRes.data ?? []).map((r) =>
          stamp(r.data as WeeklyReviewEntry, r.updated_at as string | undefined)
        ),
        missedTrades: (missedRes.data ?? []).map((r) =>
          stamp(r.data as MissedTradeRecord, r.updated_at as string | undefined)
        ),
      },
    };
  } catch (err) {
    return { ok: false, error: getErrMessage(err) };
  }
}

async function pruneMissingRows(
  userId: string,
  table: string,
  pkColumn: string,
  localKeys: Set<string>
): Promise<{ error: { message: string } | null }> {
  if (!supabase) return { error: { message: 'Supabase not configured.' } };
  const { data, error } = await supabase.from(table).select(pkColumn).eq('user_id', userId);
  if (error) return { error };
  const stale = (data ?? [])
    .map((r) => String((r as unknown as Record<string, unknown>)[pkColumn]))
    .filter((k) => !localKeys.has(k));
  if (stale.length === 0) return { error: null };
  const delRes = await supabase.from(table).delete().eq('user_id', userId).in(pkColumn, stale);
  return { error: delRes.error };
}

export async function pushFullWorkspaceToSupabase(
  userId: string,
  snapshot: WorkspaceSnapshot,
  options: { pruneRemote?: boolean } = {}
): Promise<SupabaseSyncResult<PushWorkspaceMeta>> {
  if (!supabase) return notConfigured();
  try {
    const ops: Array<PromiseLike<{ error: { message: string } | null }>> = [];

    if (snapshot.settings) {
      ops.push(
        supabase
          .from('meridian_settings')
          .upsert({ user_id: userId, data: snapshot.settings }, { onConflict: 'user_id' })
      );
    }

    if (snapshot.accounts.length > 0) {
      ops.push(
        supabase.from('meridian_accounts').upsert(
          snapshot.accounts.map((a) => ({
            user_id: userId,
            id: a.id,
            name: a.name,
            data: a,
          })),
          { onConflict: 'user_id,id' }
        )
      );
    }

    if (snapshot.customInstruments.length > 0) {
      ops.push(
        supabase.from('meridian_custom_instruments').upsert(
          snapshot.customInstruments.map((i) => ({
            user_id: userId,
            symbol: i.symbol.toUpperCase(),
            data: i,
          })),
          { onConflict: 'user_id,symbol' }
        )
      );
    }

    if (snapshot.trades.length > 0) {
      ops.push(
        supabase.from('meridian_trades').upsert(
          snapshot.trades.map((t) => ({
            user_id: userId,
            id: t.id,
            account_id: t.accountId ?? 'main',
            trade_number: t.tradeNumber,
            trade_date: t.date,
            instrument: t.instrument,
            data: t,
          })),
          { onConflict: 'user_id,id' }
        )
      );
    }

    if (snapshot.diaryEntries.length > 0) {
      ops.push(
        supabase.from('meridian_diary_entries').upsert(
          snapshot.diaryEntries.map((d) => ({
            user_id: userId,
            id: d.id,
            account_id: d.accountId ?? 'main',
            entry_date: d.date,
            data: d,
          })),
          { onConflict: 'user_id,id' }
        )
      );
    }

    if (snapshot.cashFlows.length > 0) {
      ops.push(
        supabase.from('meridian_cash_flows').upsert(
          snapshot.cashFlows.map((c) => ({
            user_id: userId,
            id: c.id,
            account_id: c.accountId ?? 'main',
            flow_date: c.date,
            flow_type: c.type,
            amount: c.amount,
            data: c,
          })),
          { onConflict: 'user_id,id' }
        )
      );
    }

    if (snapshot.watchlist.length > 0) {
      ops.push(
        supabase.from('meridian_watchlist').upsert(
          snapshot.watchlist.map((w) => ({
            user_id: userId,
            id: w.id,
            account_id: w.accountId ?? 'main',
            pair: w.pair,
            timeframe_stack: w.timeframeStack,
            data: w,
          })),
          { onConflict: 'user_id,id' }
        )
      );
    }

    if (snapshot.lifeIndex.length > 0) {
      ops.push(
        supabase.from('meridian_life_index').upsert(
          snapshot.lifeIndex.map((e) => ({
            user_id: userId,
            id: e.id,
            account_id: e.accountId ?? 'main',
            entry_date: e.date,
            total_score: e.total,
            data: e,
          })),
          { onConflict: 'user_id,id' }
        )
      );
    }

    if (snapshot.goals.length > 0) {
      ops.push(
        supabase.from('meridian_goals').upsert(
          snapshot.goals.map((g) => ({
            user_id: userId,
            account_id: g.accountId || 'main',
            data: g,
          })),
          { onConflict: 'user_id,account_id' }
        )
      );
    }

    if (snapshot.dailyReviews.length > 0) {
      ops.push(
        supabase.from('meridian_daily_reviews').upsert(
          snapshot.dailyReviews.map((r) => ({
            user_id: userId,
            id: r.id,
            account_id: r.accountId ?? 'main',
            review_date: r.date,
            data: r,
          })),
          { onConflict: 'user_id,id' }
        )
      );
    }

    if (snapshot.weeklyReviews.length > 0) {
      ops.push(
        supabase.from('meridian_weekly_reviews').upsert(
          snapshot.weeklyReviews.map((r) => ({
            user_id: userId,
            id: r.id,
            account_id: r.accountId ?? 'main',
            week_start: r.weekStart,
            data: r,
          })),
          { onConflict: 'user_id,id' }
        )
      );
    }

    if (snapshot.missedTrades.length > 0) {
      ops.push(
        supabase.from('meridian_missed_trades').upsert(
          snapshot.missedTrades.map((m) => ({
            user_id: userId,
            id: m.id,
            account_id: m.accountId ?? 'main',
            trade_date: m.date,
            data: m,
          })),
          { onConflict: 'user_id,id' }
        )
      );
    }

    const results = await Promise.all(ops);
    const firstErr = results.find((r) => r.error)?.error;
    if (firstErr) return { ok: false, error: firstErr.message };

    if (options.pruneRemote) {
      const pruneResults = await Promise.all([
        pruneMissingRows(userId, 'meridian_accounts', 'id', new Set(snapshot.accounts.map((a) => a.id))),
        pruneMissingRows(
          userId,
          'meridian_custom_instruments',
          'symbol',
          new Set(snapshot.customInstruments.map((i) => i.symbol.toUpperCase()))
        ),
        pruneMissingRows(userId, 'meridian_trades', 'id', new Set(snapshot.trades.map((t) => t.id))),
        pruneMissingRows(
          userId,
          'meridian_diary_entries',
          'id',
          new Set(snapshot.diaryEntries.map((d) => d.id))
        ),
        pruneMissingRows(
          userId,
          'meridian_cash_flows',
          'id',
          new Set(snapshot.cashFlows.map((c) => c.id))
        ),
        pruneMissingRows(
          userId,
          'meridian_watchlist',
          'id',
          new Set(snapshot.watchlist.map((w) => w.id))
        ),
        pruneMissingRows(
          userId,
          'meridian_life_index',
          'id',
          new Set(snapshot.lifeIndex.map((e) => e.id))
        ),
        pruneMissingRows(
          userId,
          'meridian_goals',
          'account_id',
          new Set(snapshot.goals.map((g) => g.accountId || 'main'))
        ),
        pruneMissingRows(
          userId,
          'meridian_daily_reviews',
          'id',
          new Set(snapshot.dailyReviews.map((r) => r.id))
        ),
        pruneMissingRows(
          userId,
          'meridian_weekly_reviews',
          'id',
          new Set(snapshot.weeklyReviews.map((r) => r.id))
        ),
        pruneMissingRows(
          userId,
          'meridian_missed_trades',
          'id',
          new Set(snapshot.missedTrades.map((m) => m.id))
        ),
      ]);
      const pruneErr = pruneResults.find((r) => r.error)?.error;
      if (pruneErr) return { ok: false, error: pruneErr.message };
    }

    const payloadBytes = new TextEncoder().encode(JSON.stringify(snapshot)).length;
    return {
      ok: true,
      data: { payloadBytes, updatedAt: new Date().toISOString() },
    };
  } catch (err) {
    return { ok: false, error: getErrMessage(err) };
  }
}

export async function syncSettingsToSupabase(
  userId: string,
  settings: AccountSettings
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase
    .from('meridian_settings')
    .upsert({ user_id: userId, data: settings }, { onConflict: 'user_id' });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function syncAccountsToSupabase(
  userId: string,
  accounts: PropAccount[]
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  if (accounts.length === 0) return { ok: true };
  const { error } = await supabase.from('meridian_accounts').upsert(
    accounts.map((a) => ({ user_id: userId, id: a.id, name: a.name, data: a })),
    { onConflict: 'user_id,id' }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteAccountFromSupabase(
  userId: string,
  accountId: string
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const [aRes, tRes, dRes, cRes, wRes, lRes, gRes, drRes, wrRes, mtRes] = await Promise.all([
    supabase.from('meridian_accounts').delete().eq('user_id', userId).eq('id', accountId),
    supabase.from('meridian_trades').delete().eq('user_id', userId).eq('account_id', accountId),
    supabase
      .from('meridian_diary_entries')
      .delete()
      .eq('user_id', userId)
      .eq('account_id', accountId),
    supabase.from('meridian_cash_flows').delete().eq('user_id', userId).eq('account_id', accountId),
    supabase.from('meridian_watchlist').delete().eq('user_id', userId).eq('account_id', accountId),
    supabase.from('meridian_life_index').delete().eq('user_id', userId).eq('account_id', accountId),
    supabase.from('meridian_goals').delete().eq('user_id', userId).eq('account_id', accountId),
    supabase
      .from('meridian_daily_reviews')
      .delete()
      .eq('user_id', userId)
      .eq('account_id', accountId),
    supabase
      .from('meridian_weekly_reviews')
      .delete()
      .eq('user_id', userId)
      .eq('account_id', accountId),
    supabase
      .from('meridian_missed_trades')
      .delete()
      .eq('user_id', userId)
      .eq('account_id', accountId),
  ]);
  const err =
    aRes.error ||
    tRes.error ||
    dRes.error ||
    cRes.error ||
    wRes.error ||
    lRes.error ||
    gRes.error ||
    drRes.error ||
    wrRes.error ||
    mtRes.error;
  return err ? { ok: false, error: err.message } : { ok: true };
}

export async function syncWatchlistToSupabase(
  userId: string,
  items: WatchlistItem[]
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  if (items.length === 0) return { ok: true };
  const { error } = await supabase.from('meridian_watchlist').upsert(
    items.map((w) => ({
      user_id: userId,
      id: w.id,
      account_id: w.accountId ?? 'main',
      pair: w.pair,
      timeframe_stack: w.timeframeStack,
      data: w,
    })),
    { onConflict: 'user_id,id' }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteWatchlistItemFromSupabase(
  userId: string,
  id: string
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase
    .from('meridian_watchlist')
    .delete()
    .eq('user_id', userId)
    .eq('id', id);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function syncLifeIndexToSupabase(
  userId: string,
  entries: LifeIndexEntry[]
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  if (entries.length === 0) return { ok: true };
  const { error } = await supabase.from('meridian_life_index').upsert(
    entries.map((e) => ({
      user_id: userId,
      id: e.id,
      account_id: e.accountId ?? 'main',
      entry_date: e.date,
      total_score: e.total,
      data: e,
    })),
    { onConflict: 'user_id,id' }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteLifeIndexEntryFromSupabase(
  userId: string,
  id: string
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase
    .from('meridian_life_index')
    .delete()
    .eq('user_id', userId)
    .eq('id', id);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function syncCashFlowsToSupabase(
  userId: string,
  cashFlows: CashFlowRecord[]
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  if (cashFlows.length === 0) return { ok: true };
  const { error } = await supabase.from('meridian_cash_flows').upsert(
    cashFlows.map((c) => ({
      user_id: userId,
      id: c.id,
      account_id: c.accountId ?? 'main',
      flow_date: c.date,
      flow_type: c.type,
      amount: c.amount,
      data: c,
    })),
    { onConflict: 'user_id,id' }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteCashFlowFromSupabase(
  userId: string,
  cashFlowId: string
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase
    .from('meridian_cash_flows')
    .delete()
    .eq('user_id', userId)
    .eq('id', cashFlowId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function syncCustomInstrumentToSupabase(
  userId: string,
  inst: InstrumentSpec
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase.from('meridian_custom_instruments').upsert(
    { user_id: userId, symbol: inst.symbol.toUpperCase(), data: inst },
    { onConflict: 'user_id,symbol' }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteCustomInstrumentFromSupabase(
  userId: string,
  symbol: string
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase
    .from('meridian_custom_instruments')
    .delete()
    .eq('user_id', userId)
    .eq('symbol', symbol.toUpperCase());
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function syncTradesToSupabase(
  userId: string,
  trades: TradeRecord[]
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  if (trades.length === 0) return { ok: true };
  const { error } = await supabase.from('meridian_trades').upsert(
    trades.map((t) => ({
      user_id: userId,
      id: t.id,
      account_id: t.accountId ?? 'main',
      trade_number: t.tradeNumber,
      trade_date: t.date,
      instrument: t.instrument,
      data: t,
    })),
    { onConflict: 'user_id,id' }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteTradesFromSupabase(
  userId: string,
  ids: string[]
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  if (ids.length === 0) return { ok: true };
  const { error } = await supabase
    .from('meridian_trades')
    .delete()
    .eq('user_id', userId)
    .in('id', ids);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function syncDiaryEntryToSupabase(
  userId: string,
  entry: DiaryEntry
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase.from('meridian_diary_entries').upsert(
    {
      user_id: userId,
      id: entry.id,
      account_id: entry.accountId ?? 'main',
      entry_date: entry.date,
      data: entry,
    },
    { onConflict: 'user_id,id' }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteDiaryEntryFromSupabase(
  userId: string,
  entryId: string
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase
    .from('meridian_diary_entries')
    .delete()
    .eq('user_id', userId)
    .eq('id', entryId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

/* -------------------------------------------------------------------------- */
/*  Supabase Storage — Cross-device chart screenshots                         */
/* -------------------------------------------------------------------------- */

function screenshotStoragePath(userId: string, attachmentId: string): string {
  return `${userId}/${attachmentId}.jpg`;
}

export async function uploadScreenshotToSupabase(
  userId: string,
  attachment: ScreenshotAttachment
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  try {
    const path = screenshotStoragePath(userId, attachment.id);
    const blob = dataUrlToBlob(attachment.dataUrl);
    const { error: uploadErr } = await supabase.storage
      .from(SCREENSHOT_BUCKET)
      .upload(path, blob, {
        contentType: blob.type || 'image/jpeg',
        upsert: true,
      });
    if (uploadErr) return { ok: false, error: uploadErr.message };

    const { error: metaErr } = await supabase.from('meridian_screenshots').upsert(
      {
        user_id: userId,
        id: attachment.id,
        owner_key: attachment.ownerKey,
        storage_path: path,
        label: attachment.label || 'Chart Snapshot',
        created_at: attachment.createdAt,
      },
      { onConflict: 'user_id,id' }
    );
    if (metaErr) return { ok: false, error: metaErr.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: getErrMessage(err) };
  }
}

export async function listRemoteScreenshots(
  userId: string,
  ownerKey?: string
): Promise<SupabaseSyncResult<RemoteScreenshotMeta[]>> {
  if (!supabase) return notConfigured();
  try {
    let query = supabase
      .from('meridian_screenshots')
      .select('id, owner_key, storage_path, label, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (ownerKey) {
      query = query.eq('owner_key', ownerKey);
    }
    const { data, error } = await query;
    if (error) return { ok: false, error: error.message };
    return { ok: true, data: (data ?? []) as RemoteScreenshotMeta[] };
  } catch (err) {
    return { ok: false, error: getErrMessage(err) };
  }
}

export async function downloadScreenshotDataUrl(
  storagePath: string
): Promise<SupabaseSyncResult<string>> {
  if (!supabase) return notConfigured();
  try {
    const { data, error } = await supabase.storage.from(SCREENSHOT_BUCKET).download(storagePath);
    if (error || !data) return { ok: false, error: error?.message || 'Screenshot download failed.' };
    const dataUrl = await blobToDataUrl(data);
    return { ok: true, data: dataUrl };
  } catch (err) {
    return { ok: false, error: getErrMessage(err) };
  }
}

export async function deleteScreenshotFromSupabase(
  userId: string,
  attachmentId: string
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  try {
    const path = screenshotStoragePath(userId, attachmentId);
    const [storageRes, metaRes] = await Promise.all([
      supabase.storage.from(SCREENSHOT_BUCKET).remove([path]),
      supabase.from('meridian_screenshots').delete().eq('user_id', userId).eq('id', attachmentId),
    ]);
    const err = storageRes.error || metaRes.error;
    return err ? { ok: false, error: err.message } : { ok: true };
  } catch (err) {
    return { ok: false, error: getErrMessage(err) };
  }
}

export async function syncMissingLocalScreenshotsToSupabase(
  userId: string,
  localItems: ScreenshotAttachment[]
): Promise<SupabaseSyncResult<number>> {
  if (!supabase) return notConfigured();
  if (localItems.length === 0) return { ok: true, data: 0 };
  const remoteRes = await listRemoteScreenshots(userId);
  if (!remoteRes.ok || !remoteRes.data) return { ok: false, error: remoteRes.error };
  const remoteIds = new Set(remoteRes.data.map((r) => r.id));
  const missing = localItems.filter((item) => !remoteIds.has(item.id));
  let uploaded = 0;
  for (const item of missing) {
    const up = await uploadScreenshotToSupabase(userId, item);
    if (!up.ok) return { ok: false, error: up.error, data: uploaded };
    uploaded += 1;
  }
  return { ok: true, data: uploaded };
}

/* -------------------------------------------------------------------------- */
/*  Goals, Reviews, & Realtime Live Sync                                      */
/* -------------------------------------------------------------------------- */

export async function syncGoalsToSupabase(
  userId: string,
  goals: JournalGoals
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase.from('meridian_goals').upsert(
    { user_id: userId, account_id: goals.accountId || 'main', data: goals },
    { onConflict: 'user_id,account_id' }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function syncDailyReviewToSupabase(
  userId: string,
  review: DailyReviewEntry
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase.from('meridian_daily_reviews').upsert(
    {
      user_id: userId,
      id: review.id,
      account_id: review.accountId ?? 'main',
      review_date: review.date,
      data: review,
    },
    { onConflict: 'user_id,id' }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteDailyReviewFromSupabase(
  userId: string,
  id: string
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase
    .from('meridian_daily_reviews')
    .delete()
    .eq('user_id', userId)
    .eq('id', id);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function syncWeeklyReviewToSupabase(
  userId: string,
  review: WeeklyReviewEntry
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase.from('meridian_weekly_reviews').upsert(
    {
      user_id: userId,
      id: review.id,
      account_id: review.accountId ?? 'main',
      week_start: review.weekStart,
      data: review,
    },
    { onConflict: 'user_id,id' }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteWeeklyReviewFromSupabase(
  userId: string,
  id: string
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase
    .from('meridian_weekly_reviews')
    .delete()
    .eq('user_id', userId)
    .eq('id', id);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function syncMissedTradeToSupabase(
  userId: string,
  item: MissedTradeRecord
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase.from('meridian_missed_trades').upsert(
    {
      user_id: userId,
      id: item.id,
      account_id: item.accountId ?? 'main',
      trade_date: item.date,
      data: item,
    },
    { onConflict: 'user_id,id' }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteMissedTradeFromSupabase(
  userId: string,
  id: string
): Promise<SupabaseSyncResult> {
  if (!supabase) return notConfigured();
  const { error } = await supabase
    .from('meridian_missed_trades')
    .delete()
    .eq('user_id', userId)
    .eq('id', id);
  return error ? { ok: false, error: error.message } : { ok: true };
}

const REALTIME_TABLES = [
  'meridian_settings',
  'meridian_accounts',
  'meridian_custom_instruments',
  'meridian_trades',
  'meridian_diary_entries',
  'meridian_cash_flows',
  'meridian_watchlist',
  'meridian_life_index',
  'meridian_goals',
  'meridian_daily_reviews',
  'meridian_weekly_reviews',
  'meridian_missed_trades',
  'meridian_screenshots',
];

export function subscribeWorkspaceRealtime(
  userId: string,
  onRemoteChange: () => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let timer: number | undefined;
  const trigger = () => {
    if (timer !== undefined) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      onRemoteChange();
    }, 800);
  };

  let channel = client.channel(`meridian-sync-${userId}`);
  for (const table of REALTIME_TABLES) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table, filter: `user_id=eq.${userId}` },
      trigger
    );
  }
  channel.subscribe();

  return () => {
    if (timer !== undefined) window.clearTimeout(timer);
    void client.removeChannel(channel);
  };
}
