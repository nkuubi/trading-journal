import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  InstrumentSpec,
  MissedTradeOutcome,
  MissedTradeReason,
  MissedTradeRecord,
  SetupId,
  TradeDirection,
  WatchlistDraft,
} from '../types';
import { SETUP_DEFINITIONS } from '../data/seedTrades';
import {
  formatSignedR,
  getAllInstrumentSpecs,
} from '../utils/analytics';
import { computeMissedTradesSummary } from '../utils/edgeAnalytics';
import { ScreenshotAttachment, saveScreenshot } from '../utils/screenshots';
import { ScreenshotPanel } from './ScreenshotPanel';

interface MissedTradesTabProps {
  missedTrades: MissedTradeRecord[];
  customInstruments: InstrumentSpec[];
  writeAccountId: string;
  editRequest?: { id: string; nonce: number } | null;
  onAddMissedTrade: (item: MissedTradeRecord) => void;
  onUpdateMissedTrade: (item: MissedTradeRecord) => void;
  onDeleteMissedTrade: (item: MissedTradeRecord) => void;
  onConvertToTrade?: (draft: WatchlistDraft) => void;
  onNotify: (msg: string) => void;
}

const SKIP_REASONS: MissedTradeReason[] = [
  'Hesitation / Fear',
  'Missed Limit Order',
  'Away from Desk',
  'Hit Risk Cap',
  'Filtered by Impulse',
  'Low Life Index',
  'Other',
];

const OUTCOMES: MissedTradeOutcome[] = ['Winner', 'Loser', 'Scratch', 'Pending'];

const DISCIPLINE_REASONS = new Set<MissedTradeReason>([
  'Hit Risk Cap',
  'Filtered by Impulse',
  'Low Life Index',
]);

const SETUP_KEYS = Object.keys(SETUP_DEFINITIONS) as SetupId[];

export function MissedTradesTab({
  missedTrades,
  customInstruments,
  writeAccountId,
  editRequest,
  onAddMissedTrade,
  onUpdateMissedTrade,
  onDeleteMissedTrade,
  onConvertToTrade,
  onNotify,
}: MissedTradesTabProps) {
  const specs = useMemo(() => getAllInstrumentSpecs(customInstruments), [customInstruments]);
  const summary = useMemo(() => computeMissedTradesSummary(missedTrades), [missedTrades]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(missedTrades.length === 0);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [instrument, setInstrument] = useState<string>(specs[0]?.symbol || 'EURUSD');
  const [direction, setDirection] = useState<TradeDirection>('LONG');
  const [setupId, setSetupId] = useState<SetupId>('triple-screen-tte');
  const [entryPrice, setEntryPrice] = useState('');
  const [stopPrice, setStopPrice] = useState('');
  const [targetPrice, setTargetPrice] = useState('');
  const [outcome, setOutcome] = useState<MissedTradeOutcome>('Winner');
  const [hypotheticalR, setHypotheticalR] = useState('2.0');
  const [reason, setReason] = useState<MissedTradeReason>('Hesitation / Fear');
  const [disciplineSave, setDisciplineSave] = useState(false);
  const [notes, setNotes] = useState('');
  const [stagedShots, setStagedShots] = useState<ScreenshotAttachment[]>([]);
  const [shotCount, setShotCount] = useState(0);
  const [filterOutcome, setFilterOutcome] = useState<'all' | MissedTradeOutcome>('all');

  const computedRR = useMemo(() => {
    const e = parseFloat(entryPrice);
    const s = parseFloat(stopPrice);
    const t = parseFloat(targetPrice);
    if (!Number.isFinite(e) || !Number.isFinite(s) || !Number.isFinite(t)) return null;
    const risk = Math.abs(e - s);
    if (risk <= 0) return null;
    return Number((Math.abs(t - e) / risk).toFixed(2));
  }, [entryPrice, stopPrice, targetPrice]);

  const resetForm = () => {
    setEditingId(null);
    setDate(new Date().toISOString().slice(0, 10));
    setInstrument(specs[0]?.symbol || 'EURUSD');
    setDirection('LONG');
    setSetupId('triple-screen-tte');
    setEntryPrice('');
    setStopPrice('');
    setTargetPrice('');
    setOutcome('Winner');
    setHypotheticalR('2.0');
    setReason('Hesitation / Fear');
    setDisciplineSave(false);
    setNotes('');
    setStagedShots([]);
    setShotCount(0);
  };

  const handleEdit = (item: MissedTradeRecord) => {
    setEditingId(item.id);
    setFormOpen(true);
    setDate(item.date);
    setInstrument(item.instrument);
    setDirection(item.direction);
    setSetupId(item.setupId);
    setEntryPrice(item.entryPrice !== undefined ? String(item.entryPrice) : '');
    setStopPrice(item.stopPrice !== undefined ? String(item.stopPrice) : '');
    setTargetPrice(item.targetPrice !== undefined ? String(item.targetPrice) : '');
    setOutcome(item.outcome);
    setHypotheticalR(String(Math.abs(item.hypotheticalR)));
    setReason(item.reason);
    setDisciplineSave(item.disciplineSave);
    setNotes(item.notes);
    setStagedShots([]);
    setShotCount(item.screenshotCount ?? 0);
  };

  useEffect(() => {
    if (!editRequest?.id) return;
    const target = missedTrades.find((m) => m.id === editRequest.id);
    if (target) handleEdit(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editRequest]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawR = Math.abs(parseFloat(hypotheticalR) || 0);
    const signedR =
      outcome === 'Winner' ? rawR : outcome === 'Loser' ? -rawR : 0;

    const eNum = entryPrice.trim() ? parseFloat(entryPrice) : undefined;
    const sNum = stopPrice.trim() ? parseFloat(stopPrice) : undefined;
    const tNum = targetPrice.trim() ? parseFloat(targetPrice) : undefined;

    if (editingId) {
      const existing = missedTrades.find((m) => m.id === editingId);
      const updated: MissedTradeRecord = {
        id: editingId,
        accountId: existing?.accountId ?? writeAccountId,
        date,
        instrument: instrument.trim().toUpperCase() || 'EURUSD',
        direction,
        setupId,
        entryPrice: eNum !== undefined && Number.isFinite(eNum) ? eNum : undefined,
        stopPrice: sNum !== undefined && Number.isFinite(sNum) ? sNum : undefined,
        targetPrice: tNum !== undefined && Number.isFinite(tNum) ? tNum : undefined,
        plannedRR: computedRR ?? undefined,
        outcome,
        hypotheticalR: Number(signedR.toFixed(2)),
        reason,
        disciplineSave,
        notes: notes.trim(),
        screenshotCount: shotCount > 0 ? shotCount : undefined,
        updatedAt: new Date().toISOString(),
      };
      onUpdateMissedTrade(updated);
      resetForm();
      setFormOpen(false);
      return;
    }

    const id = `M-${Date.now().toString(36).toUpperCase()}`;
    if (stagedShots.length > 0) {
      for (const shot of stagedShots) {
        await saveScreenshot({ ...shot, ownerKey: `missed:${id}` });
      }
    }

    const record: MissedTradeRecord = {
      id,
      accountId: writeAccountId,
      date,
      instrument: instrument.trim().toUpperCase() || 'EURUSD',
      direction,
      setupId,
      entryPrice: eNum !== undefined && Number.isFinite(eNum) ? eNum : undefined,
      stopPrice: sNum !== undefined && Number.isFinite(sNum) ? sNum : undefined,
      targetPrice: tNum !== undefined && Number.isFinite(tNum) ? tNum : undefined,
      plannedRR: computedRR ?? undefined,
      outcome,
      hypotheticalR: Number(signedR.toFixed(2)),
      reason,
      disciplineSave,
      notes: notes.trim(),
      screenshotCount: stagedShots.length > 0 ? stagedShots.length : undefined,
      updatedAt: new Date().toISOString(),
    };
    onAddMissedTrade(record);
    onNotify(`Logged missed trade ${record.instrument} (${outcome}).`);
    resetForm();
    setFormOpen(false);
  };

  const filtered = useMemo(() => {
    const base =
      filterOutcome === 'all'
        ? missedTrades
        : missedTrades.filter((m) => m.outcome === filterOutcome);
    return base.slice().sort((a, b) => b.date.localeCompare(a.date));
  }, [missedTrades, filterOutcome]);

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-1">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
            Missed Setups Logged
          </span>
          <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
            {summary.total}
          </span>
          <span className="font-body text-xs text-light-on-surface-variant">
            {summary.winnersCount}W · {summary.losersCount}L · {summary.scratchesCount}BE
            {summary.pendingCount > 0 ? ` · ${summary.pendingCount} pending` : ''}
          </span>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-1">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
            Cost of Hesitation
          </span>
          <span
            className={`font-mono text-mono-lg tabular-nums ${
              summary.costOfHesitationR > 0 ? 'text-light-error' : 'text-light-on-surface'
            }`}
          >
            {summary.costOfHesitationR > 0 ? `-${summary.costOfHesitationR.toFixed(2)}R` : '0.00R'}
          </span>
          <span className="font-body text-xs text-light-on-surface-variant">
            Un-taken winners (non-rule skips)
          </span>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-1">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
            Saved by Discipline
          </span>
          <span
            className={`font-mono text-mono-lg tabular-nums ${
              summary.savedByDisciplineR > 0 ? 'text-success' : 'text-light-on-surface'
            }`}
          >
            {summary.savedByDisciplineR > 0 ? `+${summary.savedByDisciplineR.toFixed(2)}R` : '0.00R'}
          </span>
          <span className="font-body text-xs text-light-on-surface-variant">
            Avoided losing setups
          </span>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-1">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
            Net Missed Outcome
          </span>
          <span
            className={`font-mono text-mono-lg tabular-nums ${
              summary.netMissedR > 0
                ? 'text-warning'
                : summary.netMissedR < 0
                  ? 'text-success'
                  : 'text-light-on-surface'
            }`}
          >
            {formatSignedR(summary.netMissedR, 2)}
          </span>
          <span className="font-body text-xs text-light-on-surface-variant">
            {summary.netMissedR > 0
              ? 'Net R left on the table'
              : summary.netMissedR < 0
                ? 'Selective skipping saved R'
                : 'Flat opportunity cost'}
          </span>
        </div>
      </div>

      {/* Header controls */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-1 bg-light-surface-container-low border border-light-outline-variant p-1 rounded-sm">
          {(['all', ...OUTCOMES] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setFilterOutcome(opt)}
              className={`px-2.5 py-1 rounded-sm font-label text-label-sm uppercase transition-colors ${
                filterOutcome === opt
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {opt === 'all' ? 'All' : opt}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            if (formOpen && !editingId) {
              setFormOpen(false);
            } else {
              resetForm();
              setFormOpen(true);
            }
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 bg-light-primary text-light-on-primary rounded-sm font-label text-label-lg hover:bg-light-primary-container transition-colors"
        >
          {formOpen && !editingId ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {formOpen && !editingId ? 'Close Form' : 'Log Missed Setup'}
        </button>
      </div>

      {/* Create / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md"
        >
          <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
            <h3 className="font-title text-title-lg text-light-on-surface">
              {editingId ? `Edit Missed Setup (${editingId})` : 'Record Missed Trade / Skipped Setup'}
            </h3>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setFormOpen(false);
              }}
              className="p-1 text-light-on-surface-variant hover:text-light-on-surface"
              aria-label="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">Date</span>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">Instrument</span>
              <input
                type="text"
                list="missed-instrument-list"
                required
                value={instrument}
                onChange={(e) => setInstrument(e.target.value.toUpperCase())}
                placeholder="EURUSD"
                className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
              />
              <datalist id="missed-instrument-list">
                {specs.map((s) => (
                  <option key={s.symbol} value={s.symbol} />
                ))}
              </datalist>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">Direction</span>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as TradeDirection)}
                className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
              >
                <option value="LONG">LONG</option>
                <option value="SHORT">SHORT</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">Setup</span>
              <select
                value={setupId}
                onChange={(e) => setSetupId(e.target.value as SetupId)}
                className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
              >
                {SETUP_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {SETUP_DEFINITIONS[k].name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Outcome
              </span>
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value as MissedTradeOutcome)}
                className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
              >
                {OUTCOMES.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Hypothetical R {outcome === 'Winner' ? '(+)' : outcome === 'Loser' ? '(-)' : ''}
              </span>
              <input
                type="number"
                step="0.1"
                min="0"
                value={outcome === 'Scratch' || outcome === 'Pending' ? '0' : hypotheticalR}
                disabled={outcome === 'Scratch' || outcome === 'Pending'}
                onChange={(e) => setHypotheticalR(e.target.value)}
                className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums disabled:opacity-50"
              />
            </label>

            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Reason Skipped
              </span>
              <select
                value={reason}
                onChange={(e) => {
                  const next = e.target.value as MissedTradeReason;
                  setReason(next);
                  setDisciplineSave(DISCIPLINE_REASONS.has(next));
                }}
                className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
              >
                {SKIP_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Entry (opt)
              </span>
              <input
                type="number"
                step="any"
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Stop (opt)
              </span>
              <input
                type="number"
                step="any"
                value={stopPrice}
                onChange={(e) => setStopPrice(e.target.value)}
                className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Target (opt)
              </span>
              <input
                type="number"
                step="any"
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
              />
            </label>

            <div className="flex flex-col justify-end pb-2">
              <label className="inline-flex items-center gap-2 cursor-pointer font-body text-sm text-light-on-surface">
                <input
                  type="checkbox"
                  checked={disciplineSave}
                  onChange={(e) => setDisciplineSave(e.target.checked)}
                  className="accent-light-primary"
                />
                Rule-aligned skip
              </label>
              {computedRR !== null && (
                <span className="font-mono text-[11px] text-light-on-surface-variant mt-0.5 tabular-nums">
                  Planned R:R = 1:{computedRR.toFixed(2)}
                </span>
              )}
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Notes &amp; Trigger Lesson
            </span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="What triggered the setup and what would have made you pull the trigger cleanly?"
              className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
            />
          </label>

          {editingId ? (
            <ScreenshotPanel
              ownerKey={`missed:${editingId}`}
              title="Missed Setup Chart Screenshot (auto-appears in Chart Lab)"
              onCountChange={setShotCount}
            />
          ) : (
            <ScreenshotPanel
              title="Missed Setup Chart Screenshot (auto-appears in Chart Lab)"
              stagedItems={stagedShots}
              onStagedChange={setStagedShots}
            />
          )}

          <div className="flex items-center justify-end gap-gutter-sm pt-2 border-t border-light-outline-variant">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setFormOpen(false);
              }}
              className="px-3 py-2 border border-light-outline-variant rounded-sm font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-light-primary text-light-on-primary rounded-sm font-label text-label-lg hover:bg-light-primary-container"
            >
              {editingId ? 'Save Changes' : 'Save Missed Setup'}
            </button>
          </div>
        </form>
      )}

      {/* Breakdown + List */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md items-start">
        <article className="xl:col-span-4 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
          <h3 className="font-title text-title-md text-light-on-surface border-b border-light-outline-variant pb-gutter-sm">
            Skip Reason Breakdown
          </h3>
          {summary.byReason.length === 0 ? (
            <p className="font-body text-xs text-light-on-surface-variant">
              Log missed setups to see whether hesitation or discipline accounts for your skipped R.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {summary.byReason.map((row) => {
                const maxCount = Math.max(1, ...summary.byReason.map((r) => r.count));
                const widthPct = Math.round((row.count / maxCount) * 100);
                return (
                  <div key={row.reason} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-body text-light-on-surface truncate">{row.reason}</span>
                      <span className="font-mono text-light-on-surface-variant tabular-nums shrink-0">
                        {row.count} ·{' '}
                        <span className={row.netR > 0 ? 'text-warning' : row.netR < 0 ? 'text-success' : ''}>
                          {formatSignedR(row.netR, 1)}
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-light-surface-container rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-light-primary rounded-sm"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </article>

        <article className="xl:col-span-8 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm overflow-hidden">
          <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
            <h3 className="font-title text-title-md text-light-on-surface">
              Missed Setup Ledger
            </h3>
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {filtered.length} record{filtered.length === 1 ? '' : 's'}
            </span>
          </div>

          {filtered.length === 0 ? (
            <div className="p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
              No missed setups logged yet. Recording skipped A+ setups reveals the real cost of hesitation versus disciplined filtering.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-sm uppercase text-light-on-surface-variant">
                    <th className="px-gutter-md py-2">Date</th>
                    <th className="px-gutter-md py-2">Market</th>
                    <th className="px-gutter-md py-2">Setup / Reason</th>
                    <th className="px-gutter-md py-2">Outcome</th>
                    <th className="px-gutter-md py-2 text-right">Hyp. R</th>
                    <th className="px-gutter-md py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {filtered.map((m) => (
                    <tr key={m.id} className="hover:bg-light-surface-container-low/60">
                      <td className="px-gutter-md py-2.5 font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                        {m.date}
                      </td>
                      <td className="px-gutter-md py-2.5 whitespace-nowrap">
                        <span className="font-mono text-mono-sm font-semibold text-light-on-surface">
                          {m.instrument}
                        </span>{' '}
                        <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                          {m.direction}
                        </span>
                      </td>
                      <td className="px-gutter-md py-2.5">
                        <div className="font-body text-sm text-light-on-surface">
                          {SETUP_DEFINITIONS[m.setupId]?.name ?? m.setupId}
                        </div>
                        <div className="font-body text-[12px] text-light-on-surface-variant">
                          {m.reason}
                          {m.disciplineSave ? ' · Rule-aligned skip' : ''}
                          {m.notes ? ` — ${m.notes}` : ''}
                        </div>
                      </td>
                      <td className="px-gutter-md py-2.5 font-label text-label-sm whitespace-nowrap">
                        <span
                          className={
                            m.outcome === 'Winner'
                              ? 'text-warning'
                              : m.outcome === 'Loser'
                                ? 'text-success'
                                : 'text-light-on-surface-variant'
                          }
                        >
                          {m.outcome}
                        </span>
                      </td>
                      <td className="px-gutter-md py-2.5 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {m.outcome === 'Pending' || m.outcome === 'Scratch'
                          ? '—'
                          : formatSignedR(m.hypotheticalR, 2)}
                      </td>
                      <td className="px-gutter-md py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {onConvertToTrade && (
                            <button
                              type="button"
                              onClick={() =>
                                onConvertToTrade({
                                  pair: m.instrument,
                                  direction: m.direction,
                                  timeframeStack: 'Daily / 4hr / 1hr',
                                  higherImpulse: '',
                                  intermediateImpulse: '',
                                  entryPrice: m.entryPrice,
                                  stopPrice: m.stopPrice,
                                  targetPrice: m.targetPrice,
                                  notes: m.notes || `Converted from missed setup ${m.id} (${m.reason}).`,
                                })
                              }
                              title="Log as Taken Trade in Setup Checklist"
                              aria-label={`Convert missed trade ${m.id} to trade`}
                              className="p-1.5 text-light-on-surface-variant hover:text-light-primary"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleEdit(m)}
                            aria-label={`Edit missed trade ${m.id}`}
                            className="p-1.5 text-light-on-surface-variant hover:text-light-primary"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteMissedTrade(m)}
                            aria-label={`Delete missed trade ${m.id}`}
                            className="p-1.5 text-light-on-surface-variant hover:text-light-error"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
