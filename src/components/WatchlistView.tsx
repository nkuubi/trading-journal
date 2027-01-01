import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Clock, Plus, Trash2, AlertTriangle, Eye } from 'lucide-react';
import {
  AccountSettings,
  TimeframeStack,
  WatchlistDraft,
  WatchlistImpulse,
  WatchlistItem,
  WatchlistSide,
  WatchlistStatus,
  WatchlistStoch,
} from '../types';
import { CURRENCY_SYMBOLS } from '../utils/analytics';
import {
  computeFxSizing,
  evaluateWatchlistItem,
  evaluateWatchlistPlan,
  formatWatchCheckLabel,
  getNextWatchCheckIso,
  getStackFrames,
  TIMEFRAME_STACKS,
} from '../utils/tradingRules';

interface WatchlistViewProps {
  items: WatchlistItem[];
  settings: AccountSettings;
  onUpsertItem: (item: WatchlistItem) => void;
  onDeleteItem: (item: WatchlistItem) => void;
  onOpenDraft: (draft: WatchlistDraft) => void;
  onNotify: (msg: string) => void;
}

const SIDE_OPTIONS: WatchlistSide[] = ['Long only', 'Short only', 'Stand aside'];
const IMPULSE_OPTIONS: WatchlistImpulse[] = ['Green', 'Blue', 'Red'];
const STOCH_OPTIONS: WatchlistStoch[] = [
  'Below lower line',
  'Inside lines',
  'Above upper line',
];
const STATUS_OPTIONS: WatchlistStatus[] = ['Waiting', 'Armed', 'Triggered', 'Dead'];

function toneClasses(tone: 'muted' | 'error' | 'success' | 'warning'): string {
  if (tone === 'success') return 'bg-success-container text-success border-success/30';
  if (tone === 'error') return 'bg-light-error-container text-light-error border-light-error/30';
  if (tone === 'warning') return 'bg-warning-container text-warning border-warning/30';
  return 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant';
}

function formatCountdown(target: Date, now: Date): string {
  const diffMs = target.getTime() - now.getTime();
  if (diffMs <= 0) return 'Due now';
  const totalMin = Math.floor(diffMs / 60000);
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

export function WatchlistView({
  items,
  settings,
  onUpsertItem,
  onDeleteItem,
  onOpenDraft,
  onNotify,
}: WatchlistViewProps) {
  const [activeStack, setActiveStack] = useState<TimeframeStack>(TIMEFRAME_STACKS[0]);
  const [newPair, setNewPair] = useState('');
  const [equityOverride, setEquityOverride] = useState('');
  const [riskPctOverride, setRiskPctOverride] = useState('');
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const currSym = CURRENCY_SYMBOLS[settings.currency] || '$';

  const effectiveEquity = useMemo(() => {
    const parsed = parseFloat(equityOverride);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : settings.accountEquity;
  }, [equityOverride, settings.accountEquity]);

  const effectiveRiskPct = useMemo(() => {
    const parsed = parseFloat(riskPctOverride);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : Math.min(2, settings.defaultRiskPct);
  }, [riskPctOverride, settings.defaultRiskPct]);

  const countsByStack = useMemo(() => {
    const map: Record<TimeframeStack, number> = {
      'Weekly / Daily / 4hr': 0,
      'Daily / 4hr / 1hr': 0,
      '4hr / 1hr / 15min': 0,
    };
    items.forEach((item) => {
      map[item.timeframeStack] = (map[item.timeframeStack] ?? 0) + 1;
    });
    return map;
  }, [items]);

  const stackItems = useMemo(
    () =>
      items
        .filter((i) => i.timeframeStack === activeStack)
        .sort((a, b) => a.pair.localeCompare(b.pair)),
    [items, activeStack]
  );

  const summary = useMemo(() => {
    let armed = 0;
    let waiting = 0;
    let checksDueSoon = 0;
    const oneHourMs = 60 * 60 * 1000;
    stackItems.forEach((item) => {
      const verdict = evaluateWatchlistItem(item);
      if (verdict.state === 'ARMED' || item.status === 'Armed') armed += 1;
      if (verdict.state === 'WAITING' || item.status === 'Waiting') waiting += 1;
      const next = getNextWatchCheckIso(item.timeframeStack, now);
      if (next.getTime() - now.getTime() <= oneHourMs) checksDueSoon += 1;
    });
    return { armed, waiting, checksDueSoon, total: stackItems.length };
  }, [stackItems, now]);

  const nextStackCheck = useMemo(() => getNextWatchCheckIso(activeStack, now), [activeStack, now]);
  const [trendTf, signalTf, entryTf] = getStackFrames(activeStack);

  const handleAddPair = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newPair.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleaned) return;
    if (
      items.some(
        (i) => i.pair.toUpperCase() === cleaned && i.timeframeStack === activeStack
      )
    ) {
      onNotify(`${cleaned} is already on the ${activeStack} watchlist.`);
      return;
    }
    const created: WatchlistItem = {
      id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      accountId: settings.activeAccountId,
      pair: cleaned,
      timeframeStack: activeStack,
      side: '',
      higherImpulse: '',
      intermediateImpulse: '',
      stoch: '',
      status: 'Waiting',
      trigger: '',
      stop: '',
      target: '',
      notes: '',
      updatedAt: new Date().toISOString(),
    };
    onUpsertItem(created);
    setNewPair('');
    onNotify(`Added ${cleaned} to ${activeStack} watchlist.`);
  };

  const handlePatch = (item: WatchlistItem, patch: Partial<WatchlistItem>) => {
    onUpsertItem({
      ...item,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  };

  const toImpulseReading = (val: WatchlistImpulse | ''): '' | 'Green' | 'Red' | 'Blue (other)' => {
    if (val === 'Green') return 'Green';
    if (val === 'Red') return 'Red';
    if (val === 'Blue') return 'Blue (other)';
    return '';
  };

  const handleOpenInChecklist = (item: WatchlistItem) => {
    const direction = item.side === 'Short only' ? 'SHORT' : 'LONG';
    const triggerNum = Number(item.trigger);
    const stopNum = Number(item.stop);
    const targetNum = Number(item.target);
    const draft: WatchlistDraft = {
      pair: item.pair,
      direction,
      timeframeStack: item.timeframeStack,
      higherImpulse: toImpulseReading(item.higherImpulse),
      intermediateImpulse: toImpulseReading(item.intermediateImpulse),
      entryPrice: Number.isFinite(triggerNum) && triggerNum > 0 ? triggerNum : undefined,
      stopPrice: Number.isFinite(stopNum) && stopNum > 0 ? stopNum : undefined,
      targetPrice: Number.isFinite(targetNum) && targetNum > 0 ? targetNum : undefined,
      notes: item.notes,
    };
    onOpenDraft(draft);
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md pb-gutter-lg border-b border-light-outline-variant">
        <div className="flex flex-col gap-gutter-xs max-w-2xl">
          <span className="font-mono text-mono-sm uppercase text-light-primary tracking-wider">
            TRIPLE SCREEN RADAR · AUTO RULE ENGINE
          </span>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance">
            Triple Screen Watchlist
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Screen candidates across three timeframe stacks with dual-chart Impulse censorship,
            Stochastic positioning, candle-open check reminders, and one-click checklist handoff.
          </p>
        </div>

        <div className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-sm">
          <Clock className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
          <div className="flex flex-col font-mono tabular-nums">
            <span className="text-[10px] uppercase text-light-on-surface-variant">
              Next {signalTf} Candle Open
            </span>
            <span className="text-mono-sm text-light-on-surface">
              {formatWatchCheckLabel(nextStackCheck)} ({formatCountdown(nextStackCheck, now)})
            </span>
          </div>
        </div>
      </section>

      {/* Timeframe Stack Tabs */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
        <div
          role="tablist"
          aria-label="Timeframe stacks"
          className="inline-flex flex-wrap items-center p-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm gap-1"
        >
          {TIMEFRAME_STACKS.map((stack) => {
            const active = activeStack === stack;
            return (
              <button
                key={stack}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveStack(stack)}
                className={`px-3 py-1.5 rounded-sm font-label text-label-sm uppercase transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-lowest'
                }`}
              >
                {stack} ({countsByStack[stack]})
              </button>
            );
          })}
        </div>

        <span className="font-mono text-mono-sm text-light-on-surface-variant">
          Trend: {trendTf} · Wave: {signalTf} · Entry: {entryTf}
        </span>
      </section>

      {/* Summary KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
            Armed
          </span>
          <span className="font-mono text-mono-lg text-success tabular-nums">{summary.armed}</span>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
            Waiting
          </span>
          <span className="font-mono text-mono-lg text-warning tabular-nums">
            {summary.waiting}
          </span>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
            Checks Due (1h)
          </span>
          <span className="font-mono text-mono-lg text-light-primary tabular-nums">
            {summary.checksDueSoon}
          </span>
        </div>
        <div
          className={`border rounded-sm p-gutter-md ${
            summary.total > 6
              ? 'bg-warning-container/40 border-warning/50'
              : 'bg-light-surface-container-lowest border-light-outline-variant'
          }`}
        >
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
            Pairs in Stack
          </span>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
              {summary.total}
            </span>
            {summary.total > 6 && (
              <span className="font-mono text-[11px] text-warning">Focus cap: max 6</span>
            )}
          </div>
        </div>
      </section>

      {/* Add Pair & Sizing Override Bar */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md">
        <form onSubmit={handleAddPair} className="flex flex-wrap items-end gap-2 flex-1">
          <label className="flex flex-col gap-1 min-w-[160px] flex-1 sm:flex-none">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Add Symbol / Pair
            </span>
            <input
              type="text"
              value={newPair}
              onChange={(e) => setNewPair(e.target.value)}
              placeholder="EURUSD, GBPJPY, ES..."
              className="px-3 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md uppercase"
            />
          </label>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 bg-light-primary text-light-on-primary rounded-sm font-label text-label-lg hover:bg-light-primary-container whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add to {signalTf} Stack
          </button>
        </form>

        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Equity Basis ({currSym})
            </span>
            <input
              type="number"
              min="100"
              step="500"
              value={equityOverride}
              onChange={(e) => setEquityOverride(e.target.value)}
              placeholder={String(settings.accountEquity)}
              className="w-32 px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Risk % (max 2%)
            </span>
            <input
              type="number"
              min="0.1"
              max="5"
              step="0.1"
              value={riskPctOverride}
              onChange={(e) => setRiskPctOverride(e.target.value)}
              placeholder={String(Math.min(2, settings.defaultRiskPct))}
              className="w-24 px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
            />
          </label>
        </div>
      </section>

      {/* Watchlist Pair Cards */}
      {stackItems.length === 0 ? (
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-12 text-center flex flex-col items-center gap-gutter-sm">
          <Eye className="w-6 h-6 text-light-outline" aria-hidden="true" />
          <p className="font-title text-title-md text-light-on-surface">
            No candidates in {activeStack}
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
            Add up to 6 active pairs to screen trend permission, Impulse veto rules, Stochastic
            extremes, and R:R before opening the Setup Checklist.
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-lg">
          {stackItems.map((item) => {
            const verdict = evaluateWatchlistItem(item);
            const plan = evaluateWatchlistPlan(item);
            const riskDollars = (effectiveEquity * effectiveRiskPct) / 100;
            const triggerNum = Number(item.trigger);
            const stopNum = Number(item.stop);
            const fx =
              Number.isFinite(triggerNum) &&
              Number.isFinite(stopNum) &&
              triggerNum > 0 &&
              stopNum > 0 &&
              triggerNum !== stopNum
                ? computeFxSizing({
                    pair: item.pair,
                    entryPrice: triggerNum,
                    stopPrice: stopNum,
                    riskDollars,
                  })
                : null;
            const nextCheck = getNextWatchCheckIso(item.timeframeStack, now);

            return (
              <article
                key={item.id}
                className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md"
              >
                {/* Card Header */}
                <header className="flex flex-wrap items-start justify-between gap-2 pb-gutter-sm border-b border-light-outline-variant">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-mono text-mono-lg font-semibold text-light-on-surface">
                        {item.pair}
                      </h2>
                      <span
                        className={`px-2 py-0.5 border rounded-sm font-mono text-[11px] font-semibold uppercase ${toneClasses(verdict.tone)}`}
                      >
                        {verdict.state}
                      </span>
                      {plan.rr !== null && (
                        <span
                          className={`font-mono text-mono-sm tabular-nums ${
                            plan.rr >= 2 ? 'text-success' : 'text-warning'
                          }`}
                        >
                          R:R {plan.rr.toFixed(2)}:1
                        </span>
                      )}
                    </div>
                    <p className="font-body text-xs text-light-on-surface-variant">
                      {verdict.reason}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenInChecklist(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-light-primary text-light-on-primary rounded-sm font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap"
                    >
                      Open in Checklist
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item)}
                      aria-label={`Remove ${item.pair} from watchlist`}
                      className="p-1.5 border border-light-outline-variant rounded-sm text-light-on-surface-variant hover:text-light-error hover:bg-light-error-container"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </header>

                {/* Screen Matrix Controls */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                      Allowed Side ({trendTf})
                    </span>
                    <select
                      value={item.side}
                      onChange={(e) =>
                        handlePatch(item, { side: e.target.value as WatchlistSide | '' })
                      }
                      className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                    >
                      <option value="">Not set</option>
                      {SIDE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                      {trendTf} Impulse
                    </span>
                    <select
                      value={item.higherImpulse}
                      onChange={(e) =>
                        handlePatch(item, {
                          higherImpulse: e.target.value as WatchlistImpulse | '',
                        })
                      }
                      className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                    >
                      <option value="">Not set</option>
                      {IMPULSE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                      {signalTf} Impulse
                    </span>
                    <select
                      value={item.intermediateImpulse}
                      onChange={(e) =>
                        handlePatch(item, {
                          intermediateImpulse: e.target.value as WatchlistImpulse | '',
                        })
                      }
                      className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                    >
                      <option value="">Not set</option>
                      {IMPULSE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 col-span-2 sm:col-span-2">
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                      {signalTf} Stochastic Extreme
                    </span>
                    <select
                      value={item.stoch}
                      onChange={(e) =>
                        handlePatch(item, { stoch: e.target.value as WatchlistStoch | '' })
                      }
                      className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                    >
                      <option value="">Not set</option>
                      {STOCH_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                      Status
                    </span>
                    <select
                      value={item.status}
                      onChange={(e) =>
                        handlePatch(item, { status: e.target.value as WatchlistStatus })
                      }
                      className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Trigger / Stop / Target Levels */}
                <div className="grid grid-cols-3 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                      Trigger
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={item.trigger}
                      onChange={(e) => handlePatch(item, { trigger: e.target.value })}
                      placeholder="1.0840"
                      className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                      Stop
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={item.stop}
                      onChange={(e) => handlePatch(item, { stop: e.target.value })}
                      placeholder="1.0810"
                      className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                      Target
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={item.target}
                      onChange={(e) => handlePatch(item, { target: e.target.value })}
                      placeholder="1.0910"
                      className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                    />
                  </label>
                </div>

                {/* Plan Warnings */}
                {plan.warnings.length > 0 && (
                  <div className="p-2 bg-warning-container/40 border border-warning/40 rounded-sm flex flex-col gap-1">
                    {plan.warnings.map((w) => (
                      <span
                        key={w}
                        className="inline-flex items-start gap-1.5 font-body text-xs text-warning"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        {w}
                      </span>
                    ))}
                  </div>
                )}

                {/* Notes */}
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                    Context / Trigger Notes
                  </span>
                  <input
                    type="text"
                    value={item.notes}
                    onChange={(e) => handlePatch(item, { notes: e.target.value })}
                    placeholder="Key level, Ross Hook structure, divergence note..."
                    className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-xs"
                  />
                </label>

                {/* Footer: Next Check & Quick FX Pip Sizing */}
                <footer className="pt-gutter-sm border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                  <span>
                    Check: {formatWatchCheckLabel(nextCheck)} ({formatCountdown(nextCheck, now)})
                  </span>
                  {fx && fx.isFx && (
                    <span>
                      {fx.stopPips.toFixed(1)} pips
                      {fx.units !== null
                        ? ` · ${fx.units.toLocaleString()} units (${(fx.units / 100000).toFixed(2)} std)`
                        : ` · cross rate needed`}
                    </span>
                  )}
                </footer>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
