import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { CurrencyCode, TradeRecord } from '../types';
import {
  CsvBrokerPreset,
  CsvColumnMapping,
  CsvImportQualitySummary,
  detectCsvMapping,
  formatSignedCurrency,
  formatSignedR,
} from '../utils/analytics';

export const CSV_FIELDS: Array<{ key: keyof CsvColumnMapping; label: string }> = [
  { key: 'date', label: 'Date / Time' },
  { key: 'entryTime', label: 'Entry Time (UTC)' },
  { key: 'instrument', label: 'Symbol / Instrument' },
  { key: 'direction', label: 'Direction / Side' },
  { key: 'system', label: 'System' },
  { key: 'setup', label: 'Setup' },
  { key: 'entryPrice', label: 'Entry Price' },
  { key: 'stopPrice', label: 'Stop Loss' },
  { key: 'exitPrice', label: 'Exit Price' },
  { key: 'targetPrice', label: 'Take Profit' },
  { key: 'positionSize', label: 'Size / Lots' },
  { key: 'rMultiple', label: 'Realized R' },
  { key: 'riskPercent', label: 'Risk %' },
  { key: 'maeR', label: 'MAE (R)' },
  { key: 'mfeR', label: 'MFE (R)' },
  { key: 'overnightFinancing', label: 'Overnight Financing / Swap' },
  { key: 'commission', label: 'Commission / Spread Fee' },
  { key: 'nightsHeld', label: 'Nights Held' },
  { key: 'grade', label: 'Grade' },
  { key: 'exitReason', label: 'Exit Reason' },
  { key: 'stopHandling', label: 'Stop Handling' },
  { key: 'status', label: 'Status' },
  { key: 'impulseColor', label: 'Impulse Color' },
  { key: 'notes', label: 'Notes' },
];

export const CSV_PRESETS: Array<{ id: CsvBrokerPreset; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'meridian', label: 'Meridian CSV' },
  { id: 'legacy-journal', label: 'Legacy 85-col' },
  { id: 'mt4-mt5', label: 'MT4 / MT5' },
  { id: 'ibkr', label: 'IBKR' },
  { id: 'ctrader', label: 'cTrader' },
];

interface CsvImportModalProps {
  open: boolean;
  csvHeaders: string[];
  csvRows: string[][];
  csvMapping: CsvColumnMapping | null;
  csvPreset: CsvBrokerPreset;
  csvUnmappedSymbols: string[];
  csvDuplicateSet: Set<number>;
  csvCandidates: TradeRecord[];
  csvToImportCount: number;
  skipCsvDuplicates: boolean;
  qualitySummary?: CsvImportQualitySummary | null;
  currency: CurrencyCode;
  onClose: () => void;
  onChangePreset: (preset: CsvBrokerPreset, mapping: CsvColumnMapping) => void;
  onChangeMapping: (mapping: CsvColumnMapping) => void;
  onChangeSkipDuplicates: (skip: boolean) => void;
  onConfirmImport: () => void;
}

export function CsvImportModal({
  open,
  csvHeaders,
  csvRows,
  csvMapping,
  csvPreset,
  csvUnmappedSymbols,
  csvDuplicateSet,
  csvCandidates,
  csvToImportCount,
  skipCsvDuplicates,
  qualitySummary,
  currency,
  onClose,
  onChangePreset,
  onChangeMapping,
  onChangeSkipDuplicates,
  onConfirmImport,
}: CsvImportModalProps) {
  if (!open || !csvMapping) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-light-on-surface/35"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import trades from CSV"
        className="relative z-10 w-full max-w-3xl max-h-[88vh] bg-light-surface-container-lowest border border-light-outline-variant rounded-sm flex flex-col overflow-hidden"
      >
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface">
              Map Broker CSV Columns &amp; Verify Import
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Detected {csvRows.length} row{csvRows.length === 1 ? '' : 's'} — review column
              mapping, duplicates, and unmapped symbols before importing.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CSV import dialog"
            className="w-8 h-8 inline-flex items-center justify-center border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-gutter-lg flex flex-col gap-gutter-md">
          {csvUnmappedSymbols.length > 0 && (
            <div className="p-gutter-sm bg-warning-container border border-warning/40 rounded-sm flex items-start gap-2 text-on-warning-container">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="font-body text-body-md">
                Unrecognized broker symbol{csvUnmappedSymbols.length === 1 ? '' : 's'}:{' '}
                <span className="font-mono font-semibold">
                  {csvUnmappedSymbols.slice(0, 6).join(', ')}
                  {csvUnmappedSymbols.length > 6 ? ` +${csvUnmappedSymbols.length - 6} more` : ''}
                </span>
                . Mapped to <span className="font-mono">ES</span> as fallback while preserving the
                original ticker label.
              </span>
            </div>
          )}

          {qualitySummary &&
            (qualitySummary.legacyDetected ||
              qualitySummary.unitNormalizedCount > 0 ||
              qualitySummary.sanitizedUrlCount > 0 ||
              qualitySummary.rejectedUrlCount > 0 ||
              qualitySummary.chartLinkCount > 0 ||
              qualitySummary.longNotesCount > 0) && (
              <div className="p-gutter-sm bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-1.5">
                <div className="flex items-center gap-1.5 font-label text-label-sm uppercase text-light-primary">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {qualitySummary.legacyDetected
                      ? 'Lossless Legacy Journal Import Active'
                      : 'Import Data Quality Summary'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                  {qualitySummary.metaFieldsCaptured > 0 && (
                    <span>
                      <strong className="text-light-on-surface">
                        {qualitySummary.metaFieldsCaptured}
                      </strong>{' '}
                      extra setup fields preserved
                    </span>
                  )}
                  {qualitySummary.chartLinkCount > 0 && (
                    <span>
                      <strong className="text-light-on-surface">
                        {qualitySummary.chartLinkCount}
                      </strong>{' '}
                      chart link{qualitySummary.chartLinkCount === 1 ? '' : 's'} (
                      {qualitySummary.imageLinkCount} inline image
                      {qualitySummary.imageLinkCount === 1 ? '' : 's'})
                    </span>
                  )}
                  {qualitySummary.openTradeCount > 0 && (
                    <span>
                      <strong className="text-light-on-surface">
                        {qualitySummary.openTradeCount}
                      </strong>{' '}
                      open position{qualitySummary.openTradeCount === 1 ? '' : 's'}
                    </span>
                  )}
                  {qualitySummary.unitNormalizedCount > 0 && (
                    <span>
                      <strong className="text-light-on-surface">
                        {qualitySummary.unitNormalizedCount}
                      </strong>{' '}
                      unit size{qualitySummary.unitNormalizedCount === 1 ? '' : 's'} converted to
                      lots
                    </span>
                  )}
                  {qualitySummary.sanitizedUrlCount > 0 && (
                    <span>
                      <strong className="text-warning">{qualitySummary.sanitizedUrlCount}</strong>{' '}
                      malformed URL{qualitySummary.sanitizedUrlCount === 1 ? '' : 's'} repaired
                    </span>
                  )}
                  {qualitySummary.rejectedUrlCount > 0 && (
                    <span>
                      <strong className="text-warning">{qualitySummary.rejectedUrlCount}</strong>{' '}
                      invalid URL{qualitySummary.rejectedUrlCount === 1 ? '' : 's'} moved to raw
                      notes
                    </span>
                  )}
                  {qualitySummary.missingNumericCount > 0 && (
                    <span>
                      <strong className="text-warning">{qualitySummary.missingNumericCount}</strong>{' '}
                      row{qualitySummary.missingNumericCount === 1 ? '' : 's'} missing SL or R
                    </span>
                  )}
                  {qualitySummary.longNotesCount > 0 && (
                    <span>
                      <strong className="text-warning">{qualitySummary.longNotesCount}</strong>{' '}
                      unusually long note{qualitySummary.longNotesCount === 1 ? '' : 's'}
                    </span>
                  )}
                </div>
              </div>
            )}

          {csvDuplicateSet.size > 0 && (
            <label className="p-gutter-sm bg-light-secondary-container/40 border border-light-primary/30 rounded-sm flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={skipCsvDuplicates}
                onChange={(e) => onChangeSkipDuplicates(e.target.checked)}
                className="accent-[#003740]"
              />
              <span className="font-body text-body-md text-light-on-surface">
                Skip <span className="font-mono font-semibold">{csvDuplicateSet.size}</span>{' '}
                duplicate row{csvDuplicateSet.size === 1 ? '' : 's'} (matching date, symbol, side
                &amp; entry price).
              </span>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-light-outline-variant/60">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Broker Mapping Preset
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {CSV_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onChangePreset(p.id, detectCsvMapping(csvHeaders, p.id))}
                  className={`px-2.5 py-1 rounded-sm font-label text-label-sm uppercase border transition-colors ${
                    csvPreset === p.id
                      ? 'bg-light-primary text-light-on-primary border-light-primary'
                      : 'border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-sm">
            {CSV_FIELDS.map((field) => (
              <label key={field.key} className="flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  {field.label}
                </span>
                <select
                  value={csvMapping[field.key]}
                  onChange={(e) =>
                    onChangeMapping({
                      ...csvMapping,
                      [field.key]: Number(e.target.value),
                    })
                  }
                  className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                >
                  <option value={-1}>— Skip / Default —</option>
                  {csvHeaders.map((h, idx) => (
                    <option key={`${h}-${idx}`} value={idx}>
                      Col {idx + 1}: {h}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          {csvCandidates.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Live Preview (First {Math.min(5, csvCandidates.length)} of {csvCandidates.length})
              </span>
              <div className="overflow-x-auto border border-light-outline-variant rounded-sm">
                <table className="w-full text-left border-collapse font-mono text-[11px] tabular-nums">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-2 py-1.5">Date</th>
                      <th className="px-2 py-1.5">Symbol</th>
                      <th className="px-2 py-1.5">Side</th>
                      <th className="px-2 py-1.5">Grade</th>
                      <th className="px-2 py-1.5 text-right">Entry</th>
                      <th className="px-2 py-1.5 text-right">R</th>
                      <th className="px-2 py-1.5 text-right">Swap</th>
                      <th className="px-2 py-1.5 text-right">Comm</th>
                      <th className="px-2 py-1.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {csvCandidates.slice(0, 5).map((row, idx) => {
                      const isDupe = csvDuplicateSet.has(idx);
                      return (
                        <tr
                          key={idx}
                          className={isDupe ? 'bg-light-error-container/30 opacity-75' : ''}
                        >
                          <td className="px-2 py-1.5 whitespace-nowrap">{row.date}</td>
                          <td className="px-2 py-1.5 whitespace-nowrap">
                            {row.instrument}
                            {row.rawSymbol && row.rawSymbol.toUpperCase() !== row.instrument
                              ? ` (${row.rawSymbol})`
                              : ''}
                          </td>
                          <td className="px-2 py-1.5 whitespace-nowrap">{row.direction}</td>
                          <td className="px-2 py-1.5 whitespace-nowrap">{row.grade}</td>
                          <td className="px-2 py-1.5 text-right">{row.entryPrice}</td>
                          <td className="px-2 py-1.5 text-right">{formatSignedR(row.rMultiple)}</td>
                          <td className="px-2 py-1.5 text-right">
                            {formatSignedCurrency(row.overnightFinancing ?? 0, 2, currency)}
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            {formatSignedCurrency(row.commission ?? 0, 2, currency)}
                          </td>
                          <td className="px-2 py-1.5 whitespace-nowrap">
                            {isDupe ? (
                              <span className="text-light-error">DUPLICATE</span>
                            ) : (
                              <span className="text-success">NEW</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-gutter-lg py-gutter-md border-t border-light-outline-variant bg-light-surface-container-low flex items-center justify-end gap-gutter-sm">
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-lg"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={csvToImportCount === 0}
            onClick={onConfirmImport}
            className="px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary rounded-sm font-label text-label-lg disabled:opacity-45"
          >
            Import {csvToImportCount} Trade{csvToImportCount === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>
  );
}
