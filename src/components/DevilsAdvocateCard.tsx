import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert } from 'lucide-react';
import { AccountSettings, DevilsAdvocateReport, TradeRecord } from '../types';
import {
  buildDevilsAdvocatePayload,
  DevilsAdvocateDraft,
  requestDevilsAdvocate,
} from '../utils/coach';

interface DevilsAdvocateCardProps {
  draft: DevilsAdvocateDraft;
  trades: TradeRecord[];
  settings: AccountSettings;
}

export function DevilsAdvocateCard({ draft, trades, settings }: DevilsAdvocateCardProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<DevilsAdvocateReport | null>(null);

  const runCheck = async () => {
    setLoading(true);
    setError(null);
    const payload = buildDevilsAdvocatePayload(draft, trades, settings);
    const res = await requestDevilsAdvocate(payload);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setReport(res.report);
  };

  const alertTone =
    report?.riskAlertLevel === 'high-risk'
      ? 'bg-light-error-container text-light-on-error-container border-light-error/35'
      : report?.riskAlertLevel === 'caution'
        ? 'bg-warning-container text-on-warning-container border-warning/35'
        : 'bg-success-container text-on-success-container border-success/35';

  return (
    <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-gutter-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <ShieldAlert className="w-4 h-4 text-light-primary" aria-hidden="true" />
          <span className="font-label text-label-sm uppercase text-light-primary">
            Pre-Trade Devil&apos;s Advocate
          </span>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void runCheck()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-[11px] uppercase text-light-primary hover:border-light-primary disabled:opacity-45"
        >
          {loading ? (
            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
          ) : (
            <ShieldAlert className="w-3 h-3" aria-hidden="true" />
          )}
          {loading ? 'Stress-testing…' : report ? 'Re-Check Setup' : 'Challenge This Setup'}
        </button>
      </div>
      <p className="font-body text-[11px] text-light-on-surface-variant">
        Running this sends the planned setup and historical summaries to Gemini for process review.
      </p>

      {error && (
        <div className="p-2.5 bg-light-error-container border border-light-error/40 rounded-sm text-xs font-body text-light-on-error-container">
          {error}
        </div>
      )}

      {!report && !error && !loading && (
        <p className="font-body text-xs text-light-on-surface-variant">
          Tests your planned {draft.instrument} {draft.direction} setup against your own past
          trades on this pair, setup, impulse state, and grade—surfacing 2–3 blunt questions before
          you risk capital.
        </p>
      )}

      {report && (
        <div className="flex flex-col gap-2.5 pt-2 border-t border-light-outline-variant/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-title text-title-md text-light-on-surface">{report.headline}</span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 border rounded-sm font-label text-[10px] uppercase ${alertTone}`}
            >
              {report.riskAlertLevel === 'clear' ? (
                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-3 h-3" aria-hidden="true" />
              )}
              {report.riskAlertLevel === 'high-risk'
                ? 'High Risk'
                : report.riskAlertLevel === 'caution'
                  ? 'Caution'
                  : 'Clear'}
            </span>
          </div>

          <p className="font-body text-xs text-light-on-surface-variant">
            {report.historicalContext}
          </p>

          <div className="flex flex-col gap-1.5">
            {report.challengeQuestions.map((q, idx) => (
              <div
                key={idx}
                className="p-2.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm flex flex-col gap-1"
              >
                <span className="font-body text-sm font-medium text-light-on-surface">
                  {idx + 1}. {q.question}
                </span>
                <span className="font-mono text-[10px] text-light-on-surface-variant">
                  Basis: {q.basedOn}
                  {q.tradeIds.length > 0 ? ` (${q.tradeIds.join(', ')})` : ''}
                </span>
              </div>
            ))}
          </div>

          {report.blindSpots.length > 0 && (
            <ul className="list-disc list-inside font-body text-xs text-light-on-surface space-y-0.5">
              {report.blindSpots.map((b, idx) => (
                <li key={idx}>{b}</li>
              ))}
            </ul>
          )}

          <p className="p-2 bg-light-surface-container-lowest border-l-2 border-light-primary rounded-sm font-body text-xs text-light-on-surface">
            <strong>Permission check:</strong> {report.permissionCheck}
          </p>
        </div>
      )}
    </div>
  );
}
