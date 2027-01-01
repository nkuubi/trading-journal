import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  History,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AccountSettings,
  DailyReviewEntry,
  DiaryEntry,
  LifeIndexEntry,
  MissedTradeRecord,
  PeriodDebriefReport,
  SavedCoachDebrief,
  TradeRecord,
  TradingSystem,
  WeeklyReviewEntry,
} from '../types';
import { formatShortDate, formatSignedR } from '../utils/analytics';
import {
  buildDebriefPayload,
  deleteSavedDebrief,
  loadSavedDebriefs,
  requestPeriodDebrief,
  saveDebriefToHistory,
} from '../utils/coach';

interface CoachDebriefPanelProps {
  open: boolean;
  periodLabel: string;
  trades: TradeRecord[];
  diaryEntries: DiaryEntry[];
  missedTrades: MissedTradeRecord[];
  lifeIndexEntries: LifeIndexEntry[];
  dailyReviews?: DailyReviewEntry[];
  weeklyReviews?: WeeklyReviewEntry[];
  settings: AccountSettings;
  activeSystem: TradingSystem;
  onClose: () => void;
  onOpenTrade?: (tradeId: string) => void;
  onNotify?: (msg: string) => void;
}

function verdictTone(verdict: PeriodDebriefReport['overallVerdict']): string {
  if (verdict === 'Strong Discipline') return 'bg-success-container text-on-success-container border-success/30';
  if (verdict === 'Drift Detected') return 'bg-light-error-container text-light-on-error-container border-light-error/30';
  if (verdict === 'Insufficient Sample') return 'bg-light-surface-container text-light-on-surface-variant border-light-outline-variant';
  return 'bg-warning-container text-on-warning-container border-warning/30';
}

function severityTone(severity: 'high' | 'medium' | 'low'): string {
  if (severity === 'high') return 'border-l-light-error bg-light-error-container/15';
  if (severity === 'medium') return 'border-l-warning bg-warning-container/20';
  return 'border-l-light-outline bg-light-surface-container-low';
}

function DebriefReportView({
  report,
  onOpenTrade,
}: {
  report: PeriodDebriefReport;
  onOpenTrade?: (tradeId: string) => void;
}) {
  return (
    <div className="flex flex-col gap-gutter-md">
      {/* Executive Summary Card */}
      <div className="p-gutter-md bg-light-surface-container-lowest border border-light-outline-variant rounded-sm flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`px-2 py-0.5 border rounded-sm font-label text-[10px] uppercase tracking-wider ${verdictTone(
              report.overallVerdict
            )}`}
          >
            {report.overallVerdict}
          </span>
          <span className="font-mono text-[11px] text-light-on-surface-variant">
            Sample Confidence: <strong className="text-light-on-surface">{report.sampleConfidence}</strong>
          </span>
        </div>
        <h3 className="font-headline text-headline-sm text-light-on-surface leading-snug">
          {report.headline}
        </h3>
        <p className="font-body text-body-md text-light-on-surface leading-relaxed">
          {report.executiveSummary}
        </p>
        <p className="font-mono text-[11px] text-light-on-surface-variant border-t border-light-outline-variant/60 pt-2">
          {report.sampleNote}
        </p>
      </div>

      {/* Behavioral Leaks */}
      {report.behavioralLeaks.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5 font-label text-label-sm uppercase text-light-on-surface-variant">
            <ShieldAlert className="w-3.5 h-3.5 text-light-error" aria-hidden="true" />
            Behavioral Leaks &amp; Rule Drift
          </div>
          <div className="flex flex-col gap-2">
            {report.behavioralLeaks.map((leak, idx) => (
              <div
                key={`${leak.title}-${idx}`}
                className={`p-gutter-md border border-light-outline-variant border-l-4 rounded-sm flex flex-col gap-1.5 ${severityTone(
                  leak.severity
                )}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-title text-title-md text-light-on-surface">{leak.title}</span>
                  <span className="font-mono text-[10px] uppercase text-light-on-surface-variant">
                    {leak.severity} priority · {leak.ruleRef}
                  </span>
                </div>
                <p className="font-body text-sm text-light-on-surface">{leak.evidence}</p>
                {leak.tradeIds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {leak.tradeIds.map((tid) =>
                      onOpenTrade ? (
                        <button
                          key={tid}
                          type="button"
                          onClick={() => onOpenTrade(tid)}
                          className="px-2 py-0.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] text-light-primary hover:border-light-primary"
                        >
                          {tid}
                        </button>
                      ) : (
                        <span
                          key={tid}
                          className="px-2 py-0.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] text-light-on-surface-variant"
                        >
                          {tid}
                        </span>
                      )
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Psychology & Missed Setups */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
        <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-2">
          <span className="font-label text-label-sm uppercase text-light-primary">
            Psychology &amp; Readiness
          </span>
          <p className="font-body text-sm text-light-on-surface">{report.psychologySignal.summary}</p>
          <div className="flex flex-col gap-1 pt-1 border-t border-light-outline-variant/60 text-xs font-body text-light-on-surface-variant">
            <span>
              <strong className="text-light-on-surface">Readiness:</strong>{' '}
              {report.psychologySignal.readinessCorrelation}
            </span>
            <span>
              <strong className="text-light-on-surface">Emotions:</strong>{' '}
              {report.psychologySignal.emotionalPattern}
            </span>
          </div>
        </div>

        <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-2">
          <span className="font-label text-label-sm uppercase text-light-primary">
            Missed-Setup Friction
          </span>
          <p className="font-body text-sm text-light-on-surface">{report.missedSetupInsight.summary}</p>
          <p className="text-xs font-body text-light-on-surface-variant pt-1 border-t border-light-outline-variant/60">
            <strong className="text-light-on-surface">Pattern:</strong>{' '}
            {report.missedSetupInsight.frictionPattern}
          </p>
        </div>
      </div>

      {/* Next Week Focus */}
      {report.nextWeekFocus.length > 0 && (
        <div className="p-gutter-md bg-light-surface-container-lowest border border-light-primary/35 rounded-sm flex flex-col gap-2">
          <div className="flex items-center gap-1.5 font-label text-label-sm uppercase text-light-primary">
            <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
            Next Week Focus Rules
          </div>
          <div className="flex flex-col gap-2.5">
            {report.nextWeekFocus.map((focus, idx) => (
              <div key={`${focus.rule}-${idx}`} className="flex flex-col gap-0.5">
                <span className="font-title text-title-md text-light-on-surface">
                  {idx + 1}. {focus.rule}
                </span>
                <span className="font-mono text-[11px] text-light-primary">
                  Target: {focus.measurableTarget}
                </span>
                <p className="font-body text-xs text-light-on-surface-variant">{focus.why}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Strengths */}
      {report.strengthsToKeep.length > 0 && (
        <div className="p-gutter-md bg-success-container/25 border border-success/30 rounded-sm flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5 font-label text-label-sm uppercase text-on-success-container">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            Strengths to Reinforce
          </div>
          <ul className="flex flex-col gap-1 list-disc list-inside font-body text-sm text-light-on-surface">
            {report.strengthsToKeep.map((s, idx) => (
              <li key={idx}>{s}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function CoachDebriefPanel({
  open,
  periodLabel,
  trades,
  diaryEntries,
  missedTrades,
  lifeIndexEntries,
  dailyReviews = [],
  weeklyReviews = [],
  settings,
  activeSystem,
  onClose,
  onOpenTrade,
  onNotify,
}: CoachDebriefPanelProps) {
  const [tab, setTab] = useState<'current' | 'history'>('current');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<PeriodDebriefReport | null>(null);
  const [activeGeneratedAt, setActiveGeneratedAt] = useState<string | null>(null);
  const [history, setHistory] = useState<SavedCoachDebrief[]>([]);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setHistory(loadSavedDebriefs());
    }
  }, [open]);

  if (!open) return null;

  const closedTrades = trades.filter((t) => t.status === 'CLOSED');
  const netR = Number(closedTrades.reduce((sum, t) => sum + t.rMultiple, 0).toFixed(2));

  const runDebrief = async () => {
    setLoading(true);
    setError(null);
    const payload = buildDebriefPayload({
      trades,
      diaryEntries,
      missedTrades,
      lifeIndexEntries,
      dailyReviews,
      weeklyReviews,
      settings,
      activeSystem,
      periodLabel,
    });
    const res = await requestPeriodDebrief(payload);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setActiveReport(res.report);
    setActiveGeneratedAt(res.generatedAt);
    const saved: SavedCoachDebrief = {
      id: `debrief-${Date.now().toString(36)}`,
      accountId: settings.activeAccountId,
      createdAt: res.generatedAt,
      label: periodLabel,
      tradeCount: trades.length,
      closedCount: closedTrades.length,
      netR,
      report: res.report,
    };
    setHistory(saveDebriefToHistory(saved));
    onNotify?.('Generated & saved AI Coach debrief.');
  };

  const selectedHistory = history.find((h) => h.id === selectedHistoryId) ?? null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-light-on-surface/35"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="AI Review Coach"
        className="relative z-10 w-full max-w-2xl h-full bg-light-surface border-l border-light-outline-variant flex flex-col overflow-hidden"
      >
        <div className="px-gutter-lg py-gutter-md bg-light-surface-container-lowest border-b border-light-outline-variant flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm text-light-on-surface truncate">
                Meridian Review Coach
              </h2>
            </div>
            <p className="font-mono text-[11px] text-light-on-surface-variant truncate">
              {periodLabel} · {trades.length} trade{trades.length === 1 ? '' : 's'} ({closedTrades.length} closed · {formatSignedR(netR)}) · Read-only process review
            </p>
            <p className="font-body text-[11px] text-light-on-surface-variant">
              Running a debrief sends selected journal summaries and notes to Gemini for process review.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Review Coach"
            className="w-8 h-8 inline-flex items-center justify-center border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-gutter-lg py-2 bg-light-surface-container-low border-b border-light-outline-variant flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTab('current')}
              className={`px-3 py-1 rounded-sm font-label text-label-sm uppercase ${
                tab === 'current'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Period Debrief
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-sm font-label text-label-sm uppercase ${
                tab === 'history'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <History className="w-3.5 h-3.5" aria-hidden="true" />
              Saved History ({history.length})
            </button>
          </div>

          {tab === 'current' && (
            <button
              type="button"
              disabled={loading || trades.length === 0}
              onClick={() => void runDebrief()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-light-primary text-light-on-primary rounded-sm font-label text-label-sm uppercase hover:bg-light-primary-container disabled:opacity-45"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : activeReport ? (
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {loading ? 'Analyzing…' : activeReport ? 'Re-Run Debrief' : 'Generate Debrief'}
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-gutter-lg">
          {tab === 'current' ? (
            <div className="flex flex-col gap-gutter-md">
              {error && (
                <div className="p-gutter-md bg-light-error-container border border-light-error/40 rounded-sm flex items-start gap-2 text-light-on-error-container">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="font-body text-sm">{error}</span>
                </div>
              )}

              {loading && (
                <div className="py-12 flex flex-col items-center gap-3 text-center">
                  <Loader2 className="w-6 h-6 text-light-primary animate-spin" aria-hidden="true" />
                  <p className="font-title text-title-md text-light-on-surface">
                    Reviewing trades, psychology, and Rulebook compliance…
                  </p>
                  <p className="font-body text-xs text-light-on-surface-variant max-w-sm">
                    Synthesizing pre-computed statistics, notes, emotion shifts, diary lessons, and
                    missed setups for {periodLabel}.
                  </p>
                </div>
              )}

              {!loading && activeReport && (
                <>
                  {activeGeneratedAt && (
                    <span className="font-mono text-[11px] text-light-on-surface-variant">
                      Generated {formatShortDate(activeGeneratedAt.slice(0, 10))} · saved to local
                      history
                    </span>
                  )}
                  <DebriefReportView
                    report={activeReport}
                    onOpenTrade={
                      onOpenTrade
                        ? (tid) => {
                            onClose();
                            onOpenTrade(tid);
                          }
                        : undefined
                    }
                  />
                </>
              )}

              {!loading && !activeReport && !error && (
                <div className="p-gutter-lg bg-light-surface-container-lowest border border-dashed border-light-outline-variant rounded-sm flex flex-col items-center text-center gap-3">
                  <Sparkles className="w-6 h-6 text-light-primary/80" aria-hidden="true" />
                  <h3 className="font-title text-title-md text-light-on-surface">
                    Process-First Period Debrief
                  </h3>
                  <p className="font-body text-sm text-light-on-surface-variant max-w-md">
                    Meridian computes every metric deterministically first, then synthesizes your
                    trade notes, emotion shifts, diary lessons, Life Index readiness, and missed
                    setups into cited behavioral findings—never market predictions or signals.
                  </p>
                  <button
                    type="button"
                    disabled={trades.length === 0}
                    onClick={() => void runDebrief()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-light-primary text-light-on-primary rounded-sm font-label text-label-lg hover:bg-light-primary-container disabled:opacity-45"
                  >
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    Generate Debrief for {periodLabel}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-md">
              {history.length === 0 ? (
                <div className="p-gutter-lg bg-light-surface-container-lowest border border-dashed border-light-outline-variant rounded-sm text-center font-body text-sm text-light-on-surface-variant">
                  No saved debriefs yet. Run a Period Debrief to build a week-over-week coaching log.
                </div>
              ) : selectedHistory ? (
                <div className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedHistoryId(null)}
                      className="font-label text-label-sm uppercase text-light-primary hover:underline"
                    >
                      ← Back to History
                    </button>
                    <span className="font-mono text-[11px] text-light-on-surface-variant">
                      {selectedHistory.label} · {selectedHistory.createdAt.slice(0, 10)} ·{' '}
                      {formatSignedR(selectedHistory.netR)}
                    </span>
                  </div>
                  <DebriefReportView
                    report={selectedHistory.report}
                    onOpenTrade={
                      onOpenTrade
                        ? (tid) => {
                            onClose();
                            onOpenTrade(tid);
                          }
                        : undefined
                    }
                  />
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {history.map((item) => (
                    <div
                      key={item.id}
                      className="p-gutter-md bg-light-surface-container-lowest border border-light-outline-variant rounded-sm flex items-start justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedHistoryId(item.id)}
                        className="text-left flex-1 min-w-0 flex flex-col gap-1"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-title text-title-md text-light-on-surface">
                            {item.report.headline}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 border rounded-sm font-label text-[10px] uppercase ${verdictTone(
                              item.report.overallVerdict
                            )}`}
                          >
                            {item.report.overallVerdict}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-light-on-surface-variant">
                          {item.createdAt.slice(0, 10)} · {item.label} · {item.closedCount} closed ·{' '}
                          {formatSignedR(item.netR)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistory(deleteSavedDebrief(item.id))}
                        aria-label="Delete saved debrief"
                        className="p-1.5 text-light-on-surface-variant hover:text-light-error shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
