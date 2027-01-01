import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  HelpCircle,
  Loader2,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { AccountSettings, TradeCritiqueReport, TradeRecord } from '../types';
import {
  buildTradeCritiquePayload,
  extractImagesForTrade,
  requestTradeCritique,
} from '../utils/coach';

interface TradeCritiqueCardProps {
  trade: TradeRecord;
  allTrades: TradeRecord[];
  settings: AccountSettings;
}

function statusIcon(status: 'pass' | 'warn' | 'fail' | 'unknown') {
  if (status === 'pass') return <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" />;
  if (status === 'fail') return <XCircle className="w-3.5 h-3.5 text-light-error shrink-0 mt-0.5" />;
  if (status === 'warn') return <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" />;
  return <HelpCircle className="w-3.5 h-3.5 text-light-on-surface-variant shrink-0 mt-0.5" />;
}

export function TradeCritiqueCard({ trade, allTrades, settings }: TradeCritiqueCardProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [includeCharts, setIncludeCharts] = useState(true);
  const [report, setReport] = useState<TradeCritiqueReport | null>(null);
  const [chartsSentCount, setChartsSentCount] = useState(0);
  const [skippedExternal, setSkippedExternal] = useState<string[]>([]);

  useEffect(() => {
    setReport(null);
    setError(null);
    setChartsSentCount(0);
    setSkippedExternal([]);
  }, [trade.id]);

  const hasPotentialCharts =
    (trade.screenshotCount ?? 0) > 0 || Boolean(trade.chartLinks?.some((l) => l.isImage));

  const runCritique = async () => {
    setLoading(true);
    setError(null);
    setChartsSentCount(0);
    setSkippedExternal([]);

    let images: Awaited<ReturnType<typeof extractImagesForTrade>>['images'] = [];
    let skipped: string[] = [];
    if (includeCharts) {
      const extracted = await extractImagesForTrade(trade, 3);
      images = extracted.images;
      skipped = extracted.skippedExternalLabels;
    }

    const payload = buildTradeCritiquePayload(trade, allTrades, settings, skipped);
    const res = await requestTradeCritique(payload, images);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setChartsSentCount(images.length);
    setSkippedExternal(skipped);
    setReport(res.report);
  };

  return (
    <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-gutter-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-light-primary" aria-hidden="true" />
          <span className="font-label text-label-sm uppercase text-light-primary">
            AI Process &amp; Chart Critique
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasPotentialCharts && (
            <label className="inline-flex items-center gap-1.5 font-mono text-[11px] text-light-on-surface-variant cursor-pointer">
              <input
                type="checkbox"
                checked={includeCharts}
                onChange={(e) => setIncludeCharts(e.target.checked)}
                className="accent-[#003740]"
              />
              Include charts
            </label>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void runCritique()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-light-primary text-light-on-primary rounded-sm font-label text-[11px] uppercase hover:bg-light-primary-container disabled:opacity-45"
          >
            {loading ? (
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-3 h-3" aria-hidden="true" />
            )}
            {loading ? 'Reviewing…' : report ? 'Re-Run' : 'Critique Trade'}
          </button>
        </div>
      </div>
      <p className="font-body text-[11px] text-light-on-surface-variant">
        Running this sends the selected trade details and any included chart images to Gemini.
      </p>

      {error && (
        <div className="p-2.5 bg-light-error-container border border-light-error/40 rounded-sm text-xs font-body text-light-on-error-container">
          {error}
        </div>
      )}

      {!report && !error && !loading && (
        <p className="font-body text-xs text-light-on-surface-variant">
          Audits this trade&apos;s thesis, Ross/Elder setup rules, stop handling, exit phrasing,
          emotion shift, and attached chart screenshots against your Rulebook.
        </p>
      )}

      {report && (
        <div className="flex flex-col gap-3 pt-2 border-t border-light-outline-variant/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-title text-title-md text-light-on-surface">{report.headline}</span>
            <div className="flex items-center gap-2 font-mono text-[11px]">
              <span className="px-1.5 py-0.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm">
                Process: <strong>{Math.round(report.processScore)}/100</strong>
              </span>
              <span
                className={`px-1.5 py-0.5 border rounded-sm uppercase text-[10px] ${
                  report.gradeAssessment === 'Grade Verified'
                    ? 'bg-success-container text-on-success-container border-success/30'
                    : 'bg-warning-container text-on-warning-container border-warning/30'
                }`}
              >
                {report.gradeAssessment}
              </span>
            </div>
          </div>

          <p className="font-body text-sm text-light-on-surface">{report.verdictSummary}</p>

          {report.ruleChecks.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {report.ruleChecks.map((check, idx) => (
                <div
                  key={`${check.rule}-${idx}`}
                  className="flex items-start gap-2 p-2 bg-light-surface-container-lowest border border-light-outline-variant/80 rounded-sm"
                >
                  {statusIcon(check.status)}
                  <div className="min-w-0">
                    <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                      {check.rule}
                    </span>
                    <span className="font-body text-xs text-light-on-surface">{check.finding}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {report.chartObservations.length > 0 && (
            <div className="p-2.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm flex flex-col gap-1">
              <div className="flex items-center gap-1 font-label text-[10px] uppercase text-light-primary">
                <Eye className="w-3 h-3" aria-hidden="true" />
                Chart Observations ({chartsSentCount} image{chartsSentCount === 1 ? '' : 's'} reviewed)
              </div>
              <ul className="list-disc list-inside font-body text-xs text-light-on-surface space-y-0.5">
                {report.chartObservations.map((obs, idx) => (
                  <li key={idx}>{obs}</li>
                ))}
              </ul>
            </div>
          )}

          {skippedExternal.length > 0 && (
            <p className="font-mono text-[10px] text-light-on-surface-variant">
              Note: {skippedExternal.join(', ')} could not be loaded for visual inspection due to
              cross-origin limits. Local screenshots always support full chart review.
            </p>
          )}

          {report.biasesAndPatterns.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                Biases &amp; Patterns Flagged
              </span>
              <ul className="list-disc list-inside font-body text-xs text-light-on-surface space-y-0.5">
                {report.biasesAndPatterns.map((b, idx) => (
                  <li key={idx}>{b}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="p-2.5 bg-light-surface-container-lowest border-l-2 border-light-primary rounded-sm flex flex-col gap-1 text-xs font-body">
            <span>
              <strong className="text-light-primary">Takeaway:</strong> {report.actionableTakeaway}
            </span>
            <span className="text-light-on-surface-variant italic">
              Reflection: {report.reflectionQuestion}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
