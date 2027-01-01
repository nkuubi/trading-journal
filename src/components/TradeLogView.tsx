import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AccountSettings,
  ExitLeg,
  ExitReason,
  InstrumentSpec,
  InstrumentSymbol,
  PropAccount,
  SetupId,
  StopHandling,
  TradeGrade,
  TradeLogDrillFilter,
  TradeRecord,
  TradingSession,
  TradingSystem,
} from '../types';
import { INSTRUMENTS, SETUP_DEFINITIONS } from '../data/seedTrades';
import {
  analyzeCsvImportQuality,
  computeExitLegsWeightedResult,
  computeOpenPositionPnl,
  computeSequentialTradeMap,
  computeTradeCommission,
  computeTradeFinancing,
  computeTradeGrossDollars,
  computeTradeNetDollars,
  computeTradeNetR,
  CsvBrokerPreset,
  CsvColumnMapping,
  CURRENCY_SYMBOLS,
  detectCsvMapping,
  detectUnmappedSymbols,
  estimateRolloverNights,
  exportTradesCsv,
  findDuplicateCsvRows,
  formatShortDate,
  formatSignedCurrency,
  formatSignedR,
  getInstrumentSpec,
  getTradingSession,
  isLegacyJournalCsvHeaders,
  mapCsvRowsToTrades,
  parseCsvText,
} from '../utils/analytics';
import { ScreenshotPanel } from './ScreenshotPanel';
import { CsvImportModal } from './CsvImportModal';
import { TradeCritiqueCard } from './TradeCritiqueCard';

interface TradeLogViewProps {
  trades: TradeRecord[];
  allTrades: TradeRecord[];
  nextTradeNumber: number;
  customInstruments?: InstrumentSpec[];
  accounts?: PropAccount[];
  settings: AccountSettings;
  drillFilter?: TradeLogDrillFilter | null;
  onClearDrillFilter?: () => void;
  onUpdateTrade: (trade: TradeRecord) => void;
  onDeleteTrade: (trade: TradeRecord) => void;
  onDuplicateTrade?: (trade: TradeRecord) => TradeRecord;
  onSelectTradeId?: (tradeId: string | null) => void;
  onBulkAddTrades: (newTrades: TradeRecord[]) => void;
  onBulkDeleteTrades: (ids: string[]) => void;
  onBulkUpdateGrade: (ids: string[], grade: TradeGrade) => void;
  onBulkUpdateTrades?: (ids: string[], patch: Partial<TradeRecord>, summary?: string) => void;
  onLogNewTrade: () => void;
  onNotify: (msg: string) => void;
}

type LogSortKey =
  | 'tradeNumber'
  | 'date'
  | 'instrument'
  | 'rMultiple'
  | 'riskPercent'
  | 'overnightFinancing'
  | 'grade';

const PAGE_SIZE = 20;

export function TradeLogView({
  trades,
  allTrades,
  nextTradeNumber,
  customInstruments = [],
  accounts = [],
  settings,
  drillFilter,
  onClearDrillFilter,
  onUpdateTrade,
  onDeleteTrade,
  onDuplicateTrade,
  onSelectTradeId,
  onBulkAddTrades,
  onBulkDeleteTrades,
  onBulkUpdateGrade,
  onBulkUpdateTrades,
  onLogNewTrade,
  onNotify,
}: TradeLogViewProps) {
  const [search, setSearch] = useState('');
  const [systemFilter, setSystemFilter] = useState<TradingSystem>('all');
  const [instrumentFilter, setInstrumentFilter] = useState<InstrumentSymbol | 'all'>('all');
  const [setupFilter, setSetupFilter] = useState<SetupId | 'all'>('all');
  const [gradeFilter, setGradeFilter] = useState<TradeGrade | 'all'>('all');
  const [exitFilter, setExitFilter] = useState<ExitReason | 'all'>('all');
  const [stopFilter, setStopFilter] = useState<StopHandling | 'all'>('all');
  const [sessionFilter, setSessionFilter] = useState<TradingSession | 'all'>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'win' | 'loss' | 'open'>('all');
  const [dateFilter, setDateFilter] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [sortKey, setSortKey] = useState<LogSortKey>('tradeNumber');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedTrade, setSelectedTrade] = useState<TradeRecord | null>(null);
  const [editDraft, setEditDraft] = useState<TradeRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [swapRatePerUnit, setSwapRatePerUnit] = useState<string>('');

  // CSV Import Modal state
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [csvMapping, setCsvMapping] = useState<CsvColumnMapping | null>(null);
  const [csvPreset, setCsvPreset] = useState<CsvBrokerPreset>('auto');
  const [skipCsvDuplicates, setSkipCsvDuplicates] = useState(true);

  const currSym = CURRENCY_SYMBOLS[settings.currency] || '$';

  // Apply incoming drill-down filters (from Performance & Edge, Calendar Heatmap, or Elder Diary)
  useEffect(() => {
    if (!drillFilter) return;
    if (drillFilter.setupId !== undefined) setSetupFilter(drillFilter.setupId);
    if (drillFilter.grade !== undefined) setGradeFilter(drillFilter.grade);
    if (drillFilter.exitReason !== undefined) setExitFilter(drillFilter.exitReason);
    if (drillFilter.stopHandling !== undefined) setStopFilter(drillFilter.stopHandling);
    if (drillFilter.instrument !== undefined) setInstrumentFilter(drillFilter.instrument);
    if (drillFilter.session !== undefined) setSessionFilter(drillFilter.session);
    if (drillFilter.status === 'OPEN') setOutcomeFilter('open');
    if (drillFilter.date !== undefined) setDateFilter(drillFilter.date);
    setPage(1);

    if (drillFilter.tradeId) {
      const target = trades.find((t) => t.id === drillFilter.tradeId);
      if (target) {
        setSelectedTrade(target);
        setEditDraft({ ...target });
        setConfirmDelete(false);
      }
    }
  }, [drillFilter, trades]);

  useEffect(() => {
    if (!selectedTrade && !csvModalOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedTrade(null);
        setEditDraft(null);
        setConfirmDelete(false);
        setCsvModalOpen(false);
      }
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [selectedTrade, csvModalOpen]);

  const availableInstruments = useMemo(() => {
    const s = new Set<InstrumentSymbol>(INSTRUMENTS);
    customInstruments.forEach((i) => s.add(i.symbol.toUpperCase()));
    trades.forEach((t) => s.add(t.instrument));
    return Array.from(s);
  }, [trades, customInstruments]);

  const sequentialMap = useMemo(
    () => computeSequentialTradeMap(trades, settings.accountEquity, settings.equityBasis),
    [trades, settings.accountEquity, settings.equityBasis]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trades.filter((t) => {
      if (systemFilter !== 'all' && t.system !== systemFilter) return false;
      if (instrumentFilter !== 'all' && t.instrument !== instrumentFilter) return false;
      if (setupFilter !== 'all' && t.setupId !== setupFilter) return false;
      if (gradeFilter !== 'all' && t.grade !== gradeFilter) return false;
      if (exitFilter !== 'all' && t.exitReason !== exitFilter) return false;
      if (stopFilter !== 'all' && t.stopHandling !== stopFilter) return false;
      if (sessionFilter !== 'all' && getTradingSession(t.entryTime) !== sessionFilter) return false;
      if (dateFilter && t.date !== dateFilter) return false;
      if (dateFrom && t.date < dateFrom) return false;
      if (dateTo && t.date > dateTo) return false;
      if (outcomeFilter === 'win' && (t.status !== 'CLOSED' || t.rMultiple < 0)) return false;
      if (outcomeFilter === 'loss' && (t.status !== 'CLOSED' || t.rMultiple >= 0)) return false;
      if (outcomeFilter === 'open' && t.status !== 'OPEN') return false;
      if (q) {
        const hay = `${t.id} ${t.instrument} ${t.rawSymbol ?? ''} ${SETUP_DEFINITIONS[t.setupId].name} ${t.notes} ${(t.tags ?? []).join(' ')} ${t.entryThesis ?? ''} ${t.emoPre ?? ''} ${t.emoPost ?? ''} ${t.timeframe ?? ''} ${t.sessionLabel ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    trades,
    search,
    systemFilter,
    instrumentFilter,
    setupFilter,
    gradeFilter,
    exitFilter,
    stopFilter,
    sessionFilter,
    dateFilter,
    dateFrom,
    dateTo,
    outcomeFilter,
  ]);

  const sorted = useMemo(() => {
    const mult = sortDir === 'asc' ? 1 : -1;
    return filtered.slice().sort((a, b) => {
      if (sortKey === 'date' || sortKey === 'instrument' || sortKey === 'grade') {
        return a[sortKey].localeCompare(b[sortKey]) * mult;
      }
      if (sortKey === 'overnightFinancing') {
        return (computeTradeFinancing(a) - computeTradeFinancing(b)) * mult;
      }
      return (a[sortKey] - b[sortKey]) * mult;
    });
  }, [filtered, sortKey, sortDir]);

  // J / K keyboard stepping through sorted trades when detail drawer is open
  useEffect(() => {
    if (!selectedTrade || sorted.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key !== 'j' && key !== 'k') return;
      const idx = sorted.findIndex((t) => t.id === selectedTrade.id);
      if (idx < 0) return;
      const nextIdx =
        key === 'j' ? Math.min(sorted.length - 1, idx + 1) : Math.max(0, idx - 1);
      if (nextIdx === idx) return;
      e.preventDefault();
      const nextTrade = sorted[nextIdx];
      setSelectedTrade(nextTrade);
      setEditDraft({ ...nextTrade });
      setConfirmDelete(false);
      onSelectTradeId?.(nextTrade.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedTrade, sorted, onSelectTradeId]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const summary = useMemo(() => {
    const closed = filtered.filter((t) => t.status === 'CLOSED');
    const wins = closed.filter((t) => t.rMultiple >= 0).length;
    const netR = closed.reduce((a, t) => a + t.rMultiple, 0);
    const totalFinancing = filtered.reduce((a, t) => a + computeTradeFinancing(t), 0);
    const totalCommission = filtered.reduce((a, t) => a + computeTradeCommission(t), 0);
    const totalNights = filtered.reduce((a, t) => a + (t.nightsHeld ?? 0), 0);
    return {
      count: filtered.length,
      closedCount: closed.length,
      netR,
      avgR: closed.length > 0 ? netR / closed.length : 0,
      winRate: closed.length > 0 ? (wins / closed.length) * 100 : 0,
      totalFinancing,
      totalCommission,
      totalCosts: totalFinancing + totalCommission,
      totalNights,
    };
  }, [filtered]);

  const csvCandidates = useMemo(() => {
    if (!csvModalOpen || !csvMapping || csvRows.length === 0) return [];
    return mapCsvRowsToTrades(
      csvRows,
      csvMapping,
      allTrades,
      settings.defaultRiskPct,
      settings.activeAccountId,
      customInstruments,
      nextTradeNumber,
      csvHeaders,
      csvPreset
    );
  }, [
    csvModalOpen,
    csvMapping,
    csvRows,
    csvHeaders,
    csvPreset,
    allTrades,
    settings.defaultRiskPct,
    settings.activeAccountId,
    customInstruments,
    nextTradeNumber,
  ]);

  const csvQualitySummary = useMemo(() => {
    if (!csvModalOpen || csvHeaders.length === 0 || csvCandidates.length === 0) return null;
    return analyzeCsvImportQuality(csvHeaders, csvRows, csvCandidates, customInstruments);
  }, [csvModalOpen, csvHeaders, csvRows, csvCandidates, customInstruments]);

  const csvDuplicateSet = useMemo(
    () => findDuplicateCsvRows(csvCandidates, trades),
    [csvCandidates, trades]
  );

  const csvUnmappedSymbols = useMemo(
    () => (csvMapping ? detectUnmappedSymbols(csvRows, csvMapping.instrument, customInstruments) : []),
    [csvRows, csvMapping, customInstruments]
  );

  const csvToImportCount = skipCsvDuplicates
    ? Math.max(0, csvCandidates.length - csvDuplicateSet.size)
    : csvCandidates.length;

  const hasActiveFilter =
    Boolean(search) ||
    Boolean(dateFilter) ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    systemFilter !== 'all' ||
    instrumentFilter !== 'all' ||
    setupFilter !== 'all' ||
    gradeFilter !== 'all' ||
    exitFilter !== 'all' ||
    stopFilter !== 'all' ||
    sessionFilter !== 'all' ||
    outcomeFilter !== 'all';

  const handleSort = (key: LogSortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    else {
      setSortKey(key);
      setSortDir(key === 'instrument' || key === 'grade' ? 'asc' : 'desc');
    }
  };

  const resetFilters = () => {
    setSearch('');
    setSystemFilter('all');
    setInstrumentFilter('all');
    setSetupFilter('all');
    setGradeFilter('all');
    setExitFilter('all');
    setStopFilter('all');
    setSessionFilter('all');
    setOutcomeFilter('all');
    setDateFilter(null);
    setDateFrom('');
    setDateTo('');
    setPage(1);
    onClearDrillFilter?.();
  };

  const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseCsvText(text);
      if (parsed.length < 2) {
        onNotify('CSV must include a header row and at least one trade row.');
        return;
      }
      const detectedPreset: CsvBrokerPreset = isLegacyJournalCsvHeaders(parsed[0])
        ? 'legacy-journal'
        : 'auto';
      setCsvHeaders(parsed[0]);
      setCsvRows(parsed.slice(1));
      setCsvPreset(detectedPreset);
      setCsvMapping(detectCsvMapping(parsed[0], detectedPreset));
      setCsvModalOpen(true);
    } catch {
      onNotify('Failed to parse CSV file.');
    } finally {
      e.target.value = '';
    }
  };

  const confirmCsvImport = () => {
    if (!csvMapping || csvRows.length === 0) return;
    const filteredCandidates = skipCsvDuplicates
      ? csvCandidates.filter((_, idx) => !csvDuplicateSet.has(idx))
      : csvCandidates;
    const skippedCount = csvCandidates.length - filteredCandidates.length;
    if (filteredCandidates.length === 0) {
      onNotify('No new trades to import (all rows matched existing trades).');
      return;
    }
    onBulkAddTrades(filteredCandidates);
    setCsvModalOpen(false);
    setCsvHeaders([]);
    setCsvRows([]);
    setCsvMapping(null);
    onNotify(
      skippedCount > 0
        ? `Imported ${filteredCandidates.length} trades (skipped ${skippedCount} duplicate${skippedCount === 1 ? '' : 's'}).`
        : `Imported ${filteredCandidates.length} trades from CSV.`
    );
  };

  const toggleSelectAllPage = () => {
    const pageIds = pageRows.map((r) => r.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const openTrade = (t: TradeRecord) => {
    setSelectedTrade(t);
    setEditDraft({ ...t });
    setConfirmDelete(false);
    onSelectTradeId?.(t.id);
  };

  // Bi-directional price <-> R-multiple synchronization helpers
  const updateDraftWithR = (rVal: number) => {
    if (!editDraft) return;
    const decimals = getInstrumentSpec(editDraft.instrument, customInstruments).decimals;
    const riskDist = Math.abs(editDraft.entryPrice - editDraft.stopPrice);
    const exitPrice =
      riskDist > 0
        ? Number(
            (editDraft.direction === 'LONG'
              ? editDraft.entryPrice + riskDist * rVal
              : editDraft.entryPrice - riskDist * rVal
            ).toFixed(decimals)
          )
        : editDraft.exitPrice;
    setEditDraft({
      ...editDraft,
      rMultiple: Number(rVal.toFixed(2)),
      exitPrice,
    });
  };

  const updateDraftWithExitPrice = (exitPrice: number) => {
    if (!editDraft) return;
    const riskDist = Math.abs(editDraft.entryPrice - editDraft.stopPrice);
    const rawR =
      riskDist > 0
        ? (editDraft.direction === 'LONG'
            ? exitPrice - editDraft.entryPrice
            : editDraft.entryPrice - exitPrice) / riskDist
        : editDraft.rMultiple;
    setEditDraft({
      ...editDraft,
      exitPrice,
      rMultiple: Number(rawR.toFixed(2)),
    });
  };

  const updateDraftPrices = (
    field: 'entryPrice' | 'stopPrice' | 'targetPrice',
    value: number
  ) => {
    if (!editDraft) return;
    const next = { ...editDraft, [field]: value };
    const riskDist = Math.abs(next.entryPrice - next.stopPrice);
    const targetDist = Math.abs(next.targetPrice - next.entryPrice);
    next.plannedRR = riskDist > 0 ? Number((targetDist / riskDist).toFixed(2)) : next.plannedRR;
    if (next.status === 'CLOSED' && riskDist > 0) {
      const rawR =
        (next.direction === 'LONG'
          ? next.exitPrice - next.entryPrice
          : next.entryPrice - next.exitPrice) / riskDist;
      next.rMultiple = Number(rawR.toFixed(2));
    }
    setEditDraft(next);
  };

  const applyExitLegsToDraft = (legs: ExitLeg[]) => {
    if (!editDraft) return;
    if (legs.length === 0) {
      setEditDraft({ ...editDraft, exitLegs: [] });
      return;
    }
    const decimals = getInstrumentSpec(editDraft.instrument, customInstruments).decimals;
    const { weightedExitPrice, weightedR } = computeExitLegsWeightedResult(legs);
    setEditDraft({
      ...editDraft,
      exitLegs: legs,
      exitPrice: Number(weightedExitPrice.toFixed(decimals)),
      rMultiple: weightedR,
    });
  };

  const addExitLeg = () => {
    if (!editDraft) return;
    const existing = editDraft.exitLegs || [];
    const usedPct = existing.reduce((s, l) => s + l.fractionPct, 0);
    const defaultPct = Math.max(10, Math.min(50, 100 - usedPct || 50));
    const leg: ExitLeg = {
      id: `leg-${Date.now()}`,
      date: editDraft.date,
      fractionPct: defaultPct,
      exitPrice: editDraft.exitPrice,
      rMultiple: editDraft.rMultiple,
    };
    applyExitLegsToDraft([...existing, leg]);
  };

  const updateExitLeg = (legId: string, patch: Partial<ExitLeg>) => {
    if (!editDraft) return;
    const riskDist = Math.abs(editDraft.entryPrice - editDraft.stopPrice);
    const nextLegs = (editDraft.exitLegs || []).map((l) => {
      if (l.id !== legId) return l;
      const merged = { ...l, ...patch };
      if (patch.exitPrice !== undefined && riskDist > 0) {
        const rawR =
          (editDraft.direction === 'LONG'
            ? patch.exitPrice - editDraft.entryPrice
            : editDraft.entryPrice - patch.exitPrice) / riskDist;
        merged.rMultiple = Number(rawR.toFixed(2));
      }
      return merged;
    });
    applyExitLegsToDraft(nextLegs);
  };

  const saveEdit = () => {
    if (!editDraft) return;
    onUpdateTrade(editDraft);
    setSelectedTrade(editDraft);
    onNotify(
      `Updated trade ${editDraft.id} (${
        editDraft.status === 'OPEN' ? 'OPEN' : formatSignedR(editDraft.rMultiple)
      }).`
    );
  };

  const confirmDeleteTrade = () => {
    if (!selectedTrade) return;
    onDeleteTrade(selectedTrade);
    setSelectedTrade(null);
    setEditDraft(null);
    setConfirmDelete(false);
  };

  const sortIcon = (key: LogSortKey) => {
    if (sortKey !== key) {
      return (
        <ArrowUpDown className="w-3.5 h-3.5 text-light-outline inline-block ml-1" aria-hidden="true" />
      );
    }
    return sortDir === 'desc' ? (
      <ArrowDown className="w-3.5 h-3.5 text-light-primary inline-block ml-1" aria-hidden="true" />
    ) : (
      <ArrowUp className="w-3.5 h-3.5 text-light-primary inline-block ml-1" aria-hidden="true" />
    );
  };

  const draftDecimals = editDraft
    ? getInstrumentSpec(editDraft.instrument, customInstruments).decimals
    : 2;
  const priceStep = draftDecimals >= 4 ? '0.0001' : draftDecimals === 3 ? '0.001' : '0.01';

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md pb-gutter-lg border-b border-light-outline-variant">
        <div className="flex flex-col gap-gutter-xs max-w-2xl">
          <div className="flex items-center gap-gutter-sm">
            <span className="font-mono text-mono-sm uppercase text-light-primary tracking-wider">
              EXECUTION LEDGER · Q4 2026
            </span>
            <span className="text-light-outline-variant" aria-hidden="true">
              /
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {trades.length} TOTAL RECORDS
            </span>
          </div>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance">
            Trade Log
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Complete position audit across all logged instruments. Select any row to edit entry,
            stop, exit price, realized R, discipline grade, or notes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleCsvFileChange}
            className="hidden"
            aria-label="Import broker CSV file"
          />
          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-colors"
          >
            <Upload className="w-4 h-4 text-light-on-surface-variant" aria-hidden="true" />
            <span className="font-label text-label-lg whitespace-nowrap">Import CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              exportTradesCsv(
                filtered,
                settings.accountEquity,
                settings.currency,
                settings.equityBasis
              );
              onNotify(`Exported ${filtered.length} trades as CSV.`);
            }}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-colors"
          >
            <Download className="w-4 h-4 text-light-on-surface-variant" aria-hidden="true" />
            <span className="font-label text-label-lg whitespace-nowrap">Export CSV</span>
          </button>
          <button
            type="button"
            onClick={onLogNewTrade}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary border border-light-primary rounded-sm hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span className="font-label text-label-lg whitespace-nowrap">Log New Trade</span>
          </button>
        </div>
      </section>

      {/* Filtered Summary Strip (incl. iFOREX Overnight Financing) */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-gutter-md">
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
            Matching Trades
          </span>
          <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
            {summary.count}
          </span>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
            Net Realized R
          </span>
          <span
            className={`font-mono text-mono-lg tabular-nums ${
              summary.netR >= 0 ? 'text-success' : 'text-light-error'
            }`}
          >
            {formatSignedR(summary.netR, 2)}
          </span>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
            Mean Expectancy
          </span>
          <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
            {formatSignedR(summary.avgR, 2)}
          </span>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
            Win Rate
          </span>
          <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
            {summary.winRate.toFixed(1)}%
          </span>
        </div>
        <div className="col-span-2 lg:col-span-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
            Swap + Commission
          </span>
          <span
            className={`font-mono text-mono-lg tabular-nums ${
              summary.totalCosts >= 0 ? 'text-success' : 'text-light-error'
            }`}
            title={`Overnight Financing: ${formatSignedCurrency(summary.totalFinancing, 2, settings.currency)} · Commission: ${formatSignedCurrency(summary.totalCommission, 2, settings.currency)}`}
          >
            {formatSignedCurrency(summary.totalCosts, 2, settings.currency)}
          </span>
          <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
            {summary.totalNights}n swap · {formatSignedCurrency(summary.totalCommission, 0, settings.currency)} comm
          </span>
        </div>
      </section>

      {/* Filter Toolbar */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-gutter-sm">
        <div className="relative w-full">
          <Search
            className="w-4 h-4 text-light-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="trade-log-search"
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search ID, symbol, setup, or notes..."
            aria-label="Search trades"
            className="w-full pl-9 pr-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md text-light-on-surface placeholder:text-light-outline focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <select
            value={systemFilter}
            onChange={(e) => {
              setSystemFilter(e.target.value as TradingSystem);
              setPage(1);
            }}
            aria-label="Filter by system"
            className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
          >
            <option value="all">All Systems</option>
            <option value="ross">Joe Ross</option>
            <option value="elder">Alexander Elder</option>
            <option value="combined">Triple Screen + TTE</option>
          </select>

          <select
            value={instrumentFilter}
            onChange={(e) => {
              setInstrumentFilter(e.target.value as InstrumentSymbol | 'all');
              setPage(1);
            }}
            aria-label="Filter by symbol"
            className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
          >
            <option value="all">All Symbols</option>
            {availableInstruments.map((sym) => (
              <option key={sym} value={sym}>
                {sym}
              </option>
            ))}
          </select>

          <select
            value={setupFilter}
            onChange={(e) => {
              setSetupFilter(e.target.value as SetupId | 'all');
              setPage(1);
            }}
            aria-label="Filter by setup"
            className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
          >
            <option value="all">All Setups</option>
            {(Object.keys(SETUP_DEFINITIONS) as SetupId[]).map((id) => (
              <option key={id} value={id}>
                {SETUP_DEFINITIONS[id].name}
              </option>
            ))}
          </select>

          <select
            value={gradeFilter}
            onChange={(e) => {
              setGradeFilter(e.target.value as TradeGrade | 'all');
              setPage(1);
            }}
            aria-label="Filter by grade"
            className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
          >
            <option value="all">All Grades</option>
            <option value="A">Grade A</option>
            <option value="B">Grade B</option>
            <option value="C">Grade C</option>
          </select>

          <select
            value={exitFilter}
            onChange={(e) => {
              setExitFilter(e.target.value as ExitReason | 'all');
              setPage(1);
            }}
            aria-label="Filter by exit reason"
            className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
          >
            <option value="all">All Exits</option>
            <option value="Planned">Planned Exit</option>
            <option value="Signal">Signal Exit</option>
            <option value="Negative">Negative Exit</option>
          </select>

          <select
            value={stopFilter}
            onChange={(e) => {
              setStopFilter(e.target.value as StopHandling | 'all');
              setPage(1);
            }}
            aria-label="Filter by stop handling"
            className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
          >
            <option value="all">All Stop Handling</option>
            <option value="Held Initial Stop">Held Initial Stop</option>
            <option value="Moved to BE">Moved to BE</option>
            <option value="Widened / Cut">Widened / Cut</option>
          </select>

          <select
            value={sessionFilter}
            onChange={(e) => {
              setSessionFilter(e.target.value as TradingSession | 'all');
              setPage(1);
            }}
            aria-label="Filter by session"
            className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
          >
            <option value="all">All Sessions</option>
            <option value="Asian">Asian (00–08 UTC)</option>
            <option value="London">London (08–13 UTC)</option>
            <option value="New York">New York (13–24 UTC)</option>
          </select>

          <select
            value={outcomeFilter}
            onChange={(e) => {
              setOutcomeFilter(e.target.value as 'all' | 'win' | 'loss' | 'open');
              setPage(1);
            }}
            aria-label="Filter by outcome"
            className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
          >
            <option value="all">All Outcomes</option>
            <option value="win">Winners (+R)</option>
            <option value="loss">Losers (-R)</option>
            <option value="open">Open Positions</option>
          </select>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
            <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
              From
            </span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              aria-label="Filter start date"
              className="bg-transparent font-mono text-[12px] text-light-on-surface focus:outline-none"
            />
            <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
              To
            </span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              aria-label="Filter end date"
              className="bg-transparent font-mono text-[12px] text-light-on-surface focus:outline-none"
            />
          </div>

          {dateFilter && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-light-secondary-container text-light-primary border border-light-primary/30 rounded-sm font-mono text-mono-sm">
              Date: {dateFilter}
              <button
                type="button"
                onClick={() => setDateFilter(null)}
                aria-label="Clear date filter"
                className="hover:text-light-error"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </span>
          )}

          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-3 py-2 text-light-primary hover:bg-light-surface-container-low border border-light-outline-variant rounded-sm font-label text-label-lg whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset
            </button>
          )}
        </div>

        {/* Bulk Action Bar */}
        {selectedIds.length > 0 && (
          <div className="pt-gutter-sm border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
            <span className="font-mono text-mono-sm text-light-primary font-semibold tabular-nums">
              {selectedIds.length} trade{selectedIds.length === 1 ? '' : 's'} selected
            </span>
            <div className="flex flex-wrap items-center gap-gutter-xs">
              {(['A', 'B', 'C'] as TradeGrade[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => {
                    onBulkUpdateGrade(selectedIds, g);
                    setSelectedIds([]);
                  }}
                  className="px-2.5 py-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm hover:border-light-primary"
                >
                  Set Grade {g}
                </button>
              ))}
              {onBulkUpdateTrades && (
                <>
                  <select
                    aria-label="Bulk assign setup"
                    value=""
                    onChange={(e) => {
                      const val = e.target.value as SetupId;
                      if (!val) return;
                      onBulkUpdateTrades(
                        selectedIds,
                        { setupId: val, system: SETUP_DEFINITIONS[val].system },
                        `Updated ${selectedIds.length} trades to ${SETUP_DEFINITIONS[val].name}.`
                      );
                      setSelectedIds([]);
                    }}
                    className="px-2 py-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm hover:border-light-primary"
                  >
                    <option value="">Set Setup…</option>
                    {(Object.entries(SETUP_DEFINITIONS) as Array<[SetupId, { name: string }]>).map(
                      ([id, def]) => (
                        <option key={id} value={id}>
                          {def.name}
                        </option>
                      )
                    )}
                  </select>
                  <select
                    aria-label="Bulk assign impulse color"
                    value=""
                    onChange={(e) => {
                      const val = e.target.value as TradeRecord['impulseColor'];
                      if (!val) return;
                      onBulkUpdateTrades(
                        selectedIds,
                        { impulseColor: val },
                        `Updated ${selectedIds.length} trades to ${val} Impulse.`
                      );
                      setSelectedIds([]);
                    }}
                    className="px-2 py-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm hover:border-light-primary"
                  >
                    <option value="">Set Impulse…</option>
                    <option value="Green">Green Impulse</option>
                    <option value="Blue">Blue Impulse</option>
                    <option value="Red">Red Impulse</option>
                  </select>
                  {accounts.length > 1 && (
                    <select
                      aria-label="Bulk move trades to account"
                      value=""
                      onChange={(e) => {
                        const targetId = e.target.value;
                        if (!targetId) return;
                        const acctName = accounts.find((a) => a.id === targetId)?.name || targetId;
                        onBulkUpdateTrades(
                          selectedIds,
                          { accountId: targetId },
                          `Moved ${selectedIds.length} trades to ${acctName}.`
                        );
                        setSelectedIds([]);
                      }}
                      className="px-2 py-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm hover:border-light-primary"
                    >
                      <option value="">Move to Account…</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  onBulkDeleteTrades(selectedIds);
                  setSelectedIds([]);
                }}
                className="px-2.5 py-1 bg-light-error-container text-light-error border border-light-error/40 rounded-sm font-label text-label-sm"
              >
                Delete Selected
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2.5 py-1 text-light-on-surface-variant font-label text-label-sm"
              >
                Clear
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Ledger Table */}
      <section className="w-full overflow-x-auto bg-light-surface-container-lowest border border-light-outline-variant rounded-sm">
        <table className="w-full border-collapse text-left min-w-[980px]">
          <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
            <tr>
              <th scope="col" className="pl-gutter-md pr-1 py-gutter-sm w-8">
                <input
                  type="checkbox"
                  aria-label="Select all visible trades"
                  checked={
                    pageRows.length > 0 && pageRows.every((r) => selectedIds.includes(r.id))
                  }
                  onChange={toggleSelectAllPage}
                  className="cursor-pointer accent-[#003740]"
                />
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm">
                <button
                  type="button"
                  onClick={() => handleSort('tradeNumber')}
                  className="font-label text-label-sm uppercase text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
                >
                  ID {sortIcon('tradeNumber')}
                </button>
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm">
                <button
                  type="button"
                  onClick={() => handleSort('date')}
                  className="font-label text-label-sm uppercase text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
                >
                  Date {sortIcon('date')}
                </button>
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm">
                <button
                  type="button"
                  onClick={() => handleSort('instrument')}
                  className="font-label text-label-sm uppercase text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
                >
                  Symbol {sortIcon('instrument')}
                </button>
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Setup
                </span>
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm text-right">
                <button
                  type="button"
                  onClick={() => handleSort('riskPercent')}
                  className="font-label text-label-sm uppercase text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
                >
                  Risk % {sortIcon('riskPercent')}
                </button>
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm text-right">
                <button
                  type="button"
                  onClick={() => handleSort('rMultiple')}
                  className="font-label text-label-sm uppercase text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
                >
                  Realized R {sortIcon('rMultiple')}
                </button>
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm text-right">
                <button
                  type="button"
                  onClick={() => handleSort('overnightFinancing')}
                  className="font-label text-label-sm uppercase text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
                >
                  Financing {sortIcon('overnightFinancing')}
                </button>
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Exit / Stop
                </span>
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm text-right">
                <button
                  type="button"
                  onClick={() => handleSort('grade')}
                  className="font-label text-label-sm uppercase text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
                >
                  Grade {sortIcon('grade')}
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant">
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-gutter-lg py-12 text-center">
                  <div className="flex flex-col items-center gap-gutter-sm">
                    <p className="font-title text-title-md text-light-on-surface">
                      No trades match the active filters
                    </p>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      Adjust your filter selection or log a new position using the Setup Checklist.
                    </p>
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="mt-2 px-gutter-md py-gutter-xs bg-light-surface-container-low border border-light-outline-variant rounded-sm font-label text-label-lg text-light-primary hover:bg-light-secondary-container"
                    >
                      Clear Filters
                    </button>
                  </div>
                </td>
              </tr>
            ) : (
              pageRows.map((t) => {
                const fin = computeTradeFinancing(t);
                const nights = t.nightsHeld ?? 0;
                const checked = selectedIds.includes(t.id);
                return (
                  <tr
                    key={t.id}
                    onClick={() => openTrade(t)}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openTrade(t);
                      }
                    }}
                    className={`hover:bg-light-surface-container-low focus-visible:bg-light-surface-container-low focus-visible:outline-none cursor-pointer transition-colors ${
                      checked ? 'bg-light-secondary-container/25' : ''
                    }`}
                  >
                    <td
                      className="pl-gutter-md pr-1 py-3 w-8"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select trade ${t.id}`}
                        checked={checked}
                        onChange={() => toggleSelectRow(t.id)}
                        className="cursor-pointer accent-[#003740]"
                      />
                    </td>
                    <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        {t.id}
                        {(t.screenshotCount ?? 0) > 0 && (
                          <span
                            className="inline-flex items-center gap-0.5 text-light-primary"
                            title={`${t.screenshotCount} chart screenshot${t.screenshotCount === 1 ? '' : 's'}`}
                          >
                            <ImageIcon className="w-3 h-3" aria-hidden="true" />
                            <span className="text-[10px]">{t.screenshotCount}</span>
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-on-surface tabular-nums whitespace-nowrap">
                      <div className="flex flex-col">
                        <span>{formatShortDate(t.date)}</span>
                        {t.entryTime && (
                          <span className="text-[10px] text-light-on-surface-variant">
                            {t.entryTime} · {getTradingSession(t.entryTime) ?? ''}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-gutter-md py-3 whitespace-nowrap">
                      <span className="font-mono text-mono-md text-light-on-surface font-semibold">
                        {t.instrument}
                      </span>
                      <span className="ml-2 font-mono text-mono-sm text-light-on-surface-variant">
                        {t.direction}
                      </span>
                      {t.rawSymbol && t.rawSymbol.toUpperCase() !== t.instrument && (
                        <span
                          className="ml-1.5 font-mono text-[10px] text-light-on-surface-variant"
                          title={`Original broker symbol: ${t.rawSymbol}`}
                        >
                          ({t.rawSymbol})
                        </span>
                      )}
                    </td>
                    <td className="px-gutter-md py-3">
                      <div className="flex flex-col">
                        <span className="font-body text-body-md text-light-on-surface">
                          {SETUP_DEFINITIONS[t.setupId].name}
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          {SETUP_DEFINITIONS[t.setupId].systemLabel}
                          {(t.exitLegs?.length ?? 0) > 0
                            ? ` · ${t.exitLegs?.length} scale-out${t.exitLegs?.length === 1 ? '' : 's'}`
                            : ''}
                        </span>
                      </div>
                    </td>
                    <td className="px-gutter-md py-3 text-right font-mono text-mono-sm text-light-on-surface tabular-nums whitespace-nowrap">
                      {t.riskPercent.toFixed(2)}%
                    </td>
                    <td className="px-gutter-md py-3 text-right font-mono text-mono-md tabular-nums whitespace-nowrap">
                      {t.status === 'OPEN' ? (
                        (() => {
                          const openPnl = computeOpenPositionPnl(t, settings.accountEquity);
                          if (!openPnl) {
                            return (
                              <span className="text-light-primary bg-light-secondary-container px-gutter-sm py-gutter-xs rounded-sm font-mono text-mono-sm">
                                OPEN
                              </span>
                            );
                          }
                          return (
                            <span
                              className={`px-gutter-sm py-gutter-xs rounded-sm font-mono text-mono-sm font-semibold ${
                                openPnl.unrealizedR >= 0
                                  ? 'bg-success-container text-success'
                                  : 'bg-light-error-container text-light-error'
                              }`}
                            >
                              OPEN {formatSignedR(openPnl.unrealizedR)}
                            </span>
                          );
                        })()
                      ) : (
                        <span
                          className={
                            t.rMultiple >= 0
                              ? 'text-success font-semibold'
                              : 'text-light-error font-semibold'
                          }
                        >
                          {formatSignedR(t.rMultiple)}
                        </span>
                      )}
                    </td>
                    <td className="px-gutter-md py-3 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {fin === 0 && nights === 0 ? (
                        <span className="text-light-outline">—</span>
                      ) : (
                        <div className="flex flex-col items-end">
                          <span
                            className={
                              fin > 0
                                ? 'text-success font-medium'
                                : fin < 0
                                  ? 'text-light-error font-medium'
                                  : 'text-light-on-surface-variant'
                            }
                          >
                            {formatSignedCurrency(fin, 2, settings.currency)}
                          </span>
                          {nights > 0 && (
                            <span className="text-[11px] text-light-on-surface-variant">
                              {nights}n rollover
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface-variant whitespace-nowrap">
                      {t.exitReason} ·{' '}
                      {t.stopHandling === 'Held Initial Stop' ? 'Held Stop' : t.stopHandling}
                    </td>
                    <td className="px-gutter-md py-3 text-right whitespace-nowrap">
                      <span
                        className={`font-mono text-mono-sm px-gutter-sm py-gutter-xs rounded-sm ${
                          t.grade === 'A'
                            ? 'text-success bg-success-container'
                            : t.grade === 'B'
                              ? 'text-light-primary bg-light-secondary-container'
                              : 'text-light-error bg-light-error-container'
                        }`}
                      >
                        GRADE {t.grade}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        {/* Pagination Footer */}
        <div className="px-gutter-md py-gutter-sm border-t border-light-outline-variant bg-light-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-gutter-sm">
          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
            Showing {sorted.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
            {Math.min(safePage * PAGE_SIZE, sorted.length)} of {sorted.length} trades
          </span>
          <div className="flex items-center gap-gutter-xs">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-sm text-light-on-surface disabled:opacity-40 hover:bg-light-surface-container"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Prev
            </button>
            <span className="px-3 font-mono text-mono-sm text-light-on-surface tabular-nums">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-sm text-light-on-surface disabled:opacity-40 hover:bg-light-surface-container"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Slide-Over Trade Detail & Full Edit Drawer */}
      {selectedTrade && editDraft && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            onClick={() => {
              setSelectedTrade(null);
              setEditDraft(null);
              setConfirmDelete(false);
              onSelectTradeId?.(null);
            }}
            className="fixed inset-0 bg-light-on-surface/25"
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Trade ${selectedTrade.id} details`}
            className="relative z-10 w-full max-w-lg h-full bg-light-surface-container-lowest border-l border-light-outline-variant flex flex-col overflow-hidden"
          >
            <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-sm">
              <div className="flex flex-col">
                <span className="font-mono text-mono-sm text-light-primary">
                  {selectedTrade.id} · {SETUP_DEFINITIONS[editDraft.setupId].systemLabel} ·{' '}
                  {editDraft.checklistScore || '—'} checklist
                </span>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  {editDraft.instrument} {editDraft.direction}
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                {onDuplicateTrade && (
                  <button
                    type="button"
                    onClick={() => {
                      const cloned = onDuplicateTrade(selectedTrade);
                      setSelectedTrade(cloned);
                      setEditDraft({ ...cloned });
                      setConfirmDelete(false);
                      onSelectTradeId?.(cloned.id);
                    }}
                    title="Duplicate trade onto today's date"
                    className="inline-flex items-center gap-1 h-8 px-2.5 border border-light-outline-variant rounded-sm font-label text-label-sm uppercase text-light-on-surface hover:border-light-primary hover:text-light-primary"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Duplicate
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTrade(null);
                    setEditDraft(null);
                    onSelectTradeId?.(null);
                  }}
                  aria-label="Close trade detail drawer"
                  className="w-8 h-8 inline-flex items-center justify-center border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="px-gutter-lg py-1.5 bg-light-surface-container-low border-b border-light-outline-variant font-mono text-[10px] text-light-on-surface-variant flex items-center justify-between">
              <span>Press J / K to step through filtered trades</span>
              <span>Esc to close</span>
            </div>

            <div className="flex-1 overflow-y-auto p-gutter-lg flex flex-col gap-gutter-md">
              {/* Editable Date, Entry Time & Status */}
              <div className="grid grid-cols-3 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Trade Date
                  </span>
                  <input
                    type="date"
                    value={editDraft.date}
                    onChange={(e) => setEditDraft({ ...editDraft, date: e.target.value })}
                    className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    UTC ({getTradingSession(editDraft.entryTime) ?? '—'})
                  </span>
                  <input
                    type="time"
                    value={editDraft.entryTime ?? ''}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        entryTime: e.target.value.trim() || undefined,
                      })
                    }
                    className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Status
                  </span>
                  <select
                    value={editDraft.status}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, status: e.target.value as 'OPEN' | 'CLOSED' })
                    }
                    className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                  >
                    <option value="CLOSED">Closed</option>
                    <option value="OPEN">Open</option>
                  </select>
                </label>
              </div>

              <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Entry Price
                  </span>
                  <input
                    type="number"
                    step={priceStep}
                    value={editDraft.entryPrice}
                    onChange={(e) => updateDraftPrices('entryPrice', Number(e.target.value) || 0)}
                    className="px-2.5 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Initial Stop
                  </span>
                  <input
                    type="number"
                    step={priceStep}
                    value={editDraft.stopPrice}
                    onChange={(e) => updateDraftPrices('stopPrice', Number(e.target.value) || 0)}
                    className="px-2.5 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Target ({editDraft.plannedRR.toFixed(2)}R)
                  </span>
                  <input
                    type="number"
                    step={priceStep}
                    value={editDraft.targetPrice}
                    onChange={(e) => updateDraftPrices('targetPrice', Number(e.target.value) || 0)}
                    className="px-2.5 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Exit Price (syncs R)
                  </span>
                  <input
                    type="number"
                    step={priceStep}
                    disabled={editDraft.status === 'OPEN'}
                    value={editDraft.exitPrice}
                    onChange={(e) => updateDraftWithExitPrice(Number(e.target.value) || 0)}
                    className="px-2.5 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums disabled:opacity-50"
                  />
                </label>
                {editDraft.status === 'OPEN' && (() => {
                  const openPnl = computeOpenPositionPnl(editDraft, settings.accountEquity);
                  return (
                    <div className="col-span-2 pt-2 border-t border-light-outline-variant grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm items-end">
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-primary">
                          Current Price (Mark-to-Market)
                        </span>
                        <input
                          type="number"
                          step={priceStep}
                          value={editDraft.currentPrice ?? ''}
                          placeholder="Enter live market price"
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            setEditDraft({
                              ...editDraft,
                              currentPrice:
                                raw === '' || !Number.isFinite(Number(raw))
                                  ? undefined
                                  : Number(raw),
                            });
                          }}
                          className="px-2.5 py-1.5 bg-light-surface-container-lowest border border-light-primary/50 rounded-sm font-mono text-mono-md tabular-nums"
                        />
                      </label>
                      <div className="px-2.5 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm flex items-center justify-between gap-2">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Unrealized P&amp;L
                        </span>
                        {openPnl ? (
                          <span
                            className={`font-mono text-mono-sm font-semibold tabular-nums ${
                              openPnl.unrealizedR >= 0 ? 'text-success' : 'text-light-error'
                            }`}
                          >
                            {formatSignedR(openPnl.unrealizedR)} (
                            {formatSignedCurrency(
                              openPnl.unrealizedDollars,
                              2,
                              settings.currency
                            )}
                            )
                          </span>
                        ) : (
                          <span className="font-mono text-mono-sm text-light-outline">—</span>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Realized R (syncs Exit)
                  </span>
                  <input
                    type="number"
                    step="0.05"
                    disabled={editDraft.status === 'OPEN'}
                    value={editDraft.rMultiple}
                    onChange={(e) => updateDraftWithR(parseFloat(e.target.value) || 0)}
                    className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums disabled:opacity-50"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Risk %
                  </span>
                  <input
                    type="number"
                    step="0.05"
                    min="0.1"
                    max="5"
                    value={editDraft.riskPercent}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        riskPercent: parseFloat(e.target.value) || 0.5,
                      })
                    }
                    className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Elder Grade
                  </span>
                  <select
                    value={editDraft.grade}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, grade: e.target.value as TradeGrade })
                    }
                    className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                  >
                    <option value="A">Grade A · Full Alignment</option>
                    <option value="B">Grade B · Minor Slip</option>
                    <option value="C">Grade C · Rule Breach</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Impulse Bar
                  </span>
                  <select
                    value={editDraft.impulseColor}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        impulseColor: e.target.value as 'Green' | 'Blue' | 'Red',
                      })
                    }
                    className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                  >
                    <option value="Green">Green</option>
                    <option value="Blue">Blue</option>
                    <option value="Red">Red</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Exit Reason
                  </span>
                  <select
                    value={editDraft.exitReason}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, exitReason: e.target.value as ExitReason })
                    }
                    className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                  >
                    <option value="Planned">Planned</option>
                    <option value="Signal">Signal</option>
                    <option value="Negative">Negative</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Stop Handling
                  </span>
                  <select
                    value={editDraft.stopHandling}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        stopHandling: e.target.value as StopHandling,
                      })
                    }
                    className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                  >
                    <option value="Held Initial Stop">Held Initial Stop</option>
                    <option value="Moved to BE">Moved to BE</option>
                    <option value="Widened / Cut">Widened / Cut</option>
                  </select>
                </label>
              </div>

              {/* Broker Financing, Commission & Triple-Swap Estimator */}
              <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-gutter-sm">
                <span className="font-label text-label-sm uppercase text-light-primary">
                  {settings.brokerName} Overnight Financing &amp; Execution Costs
                </span>
                <div className="grid grid-cols-3 gap-gutter-sm">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Nights Held
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={editDraft.nightsHeld ?? 0}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          nightsHeld: Math.max(0, parseInt(e.target.value, 10) || 0),
                        })
                      }
                      className="px-2.5 py-2 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Swap ({currSym})
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      value={editDraft.overnightFinancing ?? 0}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          overnightFinancing: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="px-2.5 py-2 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Comm ({currSym})
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      value={editDraft.commission ?? 0}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          commission: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="px-2.5 py-2 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
                    />
                  </label>
                </div>
                {(() => {
                  const roll = estimateRolloverNights(editDraft.date, editDraft.nightsHeld ?? 0);
                  if (roll.nightsHeld === 0) return null;
                  return (
                    <div className="flex flex-col gap-1.5">
                      <p className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                        Rollover estimate: {roll.nightsHeld} night{roll.nightsHeld === 1 ? '' : 's'}
                        {roll.wednesdays > 0
                          ? ` · includes ${roll.wednesdays} Wed 3× triple-swap (${roll.effectiveSwapUnits} swap units)`
                          : ` · ${roll.effectiveSwapUnits} swap unit${roll.effectiveSwapUnits === 1 ? '' : 's'}`}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          step="0.01"
                          value={swapRatePerUnit}
                          onChange={(e) => setSwapRatePerUnit(e.target.value)}
                          placeholder={`Rate / night (${currSym})`}
                          aria-label="Daily swap rate per unit"
                          className="w-40 px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const rate = parseFloat(swapRatePerUnit);
                            if (!Number.isFinite(rate)) return;
                            const computed = Number((rate * roll.effectiveSwapUnits).toFixed(2));
                            setEditDraft({
                              ...editDraft,
                              overnightFinancing: computed,
                            });
                          }}
                          className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-[11px] text-light-primary hover:border-light-primary"
                        >
                          Apply ({roll.effectiveSwapUnits}×)
                        </button>
                      </div>
                    </div>
                  );
                })()}
                <div className="grid grid-cols-2 gap-gutter-sm pt-1">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      MAE (R · max heat)
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      value={editDraft.maeR ?? ''}
                      placeholder="-0.40"
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          maeR: e.target.value === '' ? undefined : parseFloat(e.target.value),
                        })
                      }
                      className="px-2.5 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      MFE (R · peak gain)
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      value={editDraft.mfeR ?? ''}
                      placeholder="+2.10"
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          mfeR: e.target.value === '' ? undefined : parseFloat(e.target.value),
                        })
                      }
                      className="px-2.5 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                    />
                  </label>
                </div>
                {(() => {
                  const seq = sequentialMap.get(editDraft.id);
                  const basisEq = seq?.basisEquity ?? settings.accountEquity;
                  const grossD = computeTradeGrossDollars(editDraft, basisEq);
                  const netD = computeTradeNetDollars(editDraft, basisEq);
                  const netR = computeTradeNetR(editDraft, basisEq);
                  return (
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-light-outline-variant font-mono text-mono-sm tabular-nums">
                      <div>
                        <span className="block text-[10px] uppercase text-light-on-surface-variant">
                          Gross P&amp;L ({settings.equityBasis})
                        </span>
                        <span>{formatSignedCurrency(grossD, 2, settings.currency)}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase text-light-on-surface-variant">
                          Net P&amp;L
                        </span>
                        <span
                          className={
                            netD >= 0 ? 'text-success font-semibold' : 'text-light-error font-semibold'
                          }
                        >
                          {formatSignedCurrency(netD, 2, settings.currency)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase text-light-on-surface-variant">
                          Net R
                        </span>
                        <span>{formatSignedR(netR)}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Partial Closes / Scale-Outs */}
              <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm uppercase text-light-primary">
                    Partial Closes / Scale-Outs ({editDraft.exitLegs?.length ?? 0})
                  </span>
                  <button
                    type="button"
                    onClick={addExitLeg}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-sm text-light-primary hover:border-light-primary"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add Leg
                  </button>
                </div>
                {(editDraft.exitLegs?.length ?? 0) === 0 ? (
                  <p className="font-body text-xs text-light-on-surface-variant">
                    Single exit recorded. Add scale-out legs to auto-calculate weighted Exit Price and Realized R.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {(editDraft.exitLegs || []).map((leg) => (
                      <div
                        key={leg.id}
                        className="grid grid-cols-12 gap-1.5 items-center bg-light-surface-container-lowest p-1.5 border border-light-outline-variant rounded-sm"
                      >
                        <input
                          type="number"
                          min="1"
                          max="100"
                          value={leg.fractionPct}
                          aria-label="Scale-out percent"
                          onChange={(e) =>
                            updateExitLeg(leg.id, {
                              fractionPct: Math.max(1, Number(e.target.value) || 0),
                            })
                          }
                          className="col-span-3 px-1.5 py-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-[11px] tabular-nums"
                          title="% of position closed"
                        />
                        <input
                          type="number"
                          step={priceStep}
                          value={leg.exitPrice}
                          aria-label="Scale-out exit price"
                          onChange={(e) =>
                            updateExitLeg(leg.id, {
                              exitPrice: Number(e.target.value) || 0,
                            })
                          }
                          className="col-span-4 px-1.5 py-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-[11px] tabular-nums"
                        />
                        <span className="col-span-3 font-mono text-[11px] text-right tabular-nums text-light-on-surface">
                          {formatSignedR(leg.rMultiple)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            applyExitLegsToDraft(
                              (editDraft.exitLegs || []).filter((l) => l.id !== leg.id)
                            )
                          }
                          aria-label="Remove scale-out leg"
                          className="col-span-2 flex justify-center p-1 text-light-error hover:bg-light-error-container rounded-sm"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    <p className="font-mono text-[10px] text-light-on-surface-variant tabular-nums">
                      Total closed:{' '}
                      {computeExitLegsWeightedResult(editDraft.exitLegs || []).totalFractionPct}% ·
                      Weighted R: {formatSignedR(editDraft.rMultiple)}
                    </p>
                  </div>
                )}
              </div>

              <ScreenshotPanel
                ownerKey={`trade:${editDraft.id}`}
                onCountChange={(count) => {
                  const updated = { ...editDraft, screenshotCount: count };
                  setEditDraft(updated);
                  onUpdateTrade(updated);
                  setSelectedTrade(updated);
                }}
              />

              {/* External / Imported Chart Links */}
              {editDraft.chartLinks && editDraft.chartLinks.length > 0 && (
                <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-gutter-sm">
                  <span className="font-label text-label-sm uppercase text-light-primary">
                    Imported Chart Links ({editDraft.chartLinks.length})
                  </span>
                  {editDraft.chartLinks.some((l) => l.isImage) && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {editDraft.chartLinks
                        .filter((l) => l.isImage)
                        .map((link) => (
                          <a
                            key={link.url}
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group relative aspect-video bg-light-surface-container border border-light-outline-variant rounded-sm overflow-hidden hover:border-light-primary"
                          >
                            <img
                              src={link.url}
                              alt={link.label}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-light-surface-container-lowest/90 border border-light-outline-variant rounded-sm font-mono text-[10px] text-light-on-surface">
                              {link.label}
                            </span>
                          </a>
                        ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {editDraft.chartLinks
                      .filter((l) => !l.isImage)
                      .map((link) => (
                        <a
                          key={link.url}
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] text-light-primary hover:border-light-primary"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                          {link.label}
                        </a>
                      ))}
                  </div>
                </div>
              )}

              {/* Imported Journal Context (tags, emotions, thesis, original fields) */}
              {(editDraft.closedDate ||
                editDraft.timeframe ||
                editDraft.sessionLabel ||
                editDraft.reportedPnl !== undefined ||
                editDraft.originalExitReason ||
                editDraft.ruleCompliant ||
                editDraft.emoPre ||
                editDraft.emoPost ||
                (editDraft.tags && editDraft.tags.length > 0) ||
                editDraft.entryThesis !== undefined) && (
                <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-gutter-sm">
                  <span className="font-label text-label-sm uppercase text-light-primary">
                    Journal Context &amp; Psychology
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                    {editDraft.closedDate && (
                      <div>
                        <span className="block text-[10px] uppercase text-light-on-surface-variant">
                          Closed Date
                        </span>
                        <span>{editDraft.closedDate}</span>
                      </div>
                    )}
                    {editDraft.timeframe && (
                      <div>
                        <span className="block text-[10px] uppercase text-light-on-surface-variant">
                          Timeframe
                        </span>
                        <span>{editDraft.timeframe}</span>
                      </div>
                    )}
                    {editDraft.sessionLabel && (
                      <div>
                        <span className="block text-[10px] uppercase text-light-on-surface-variant">
                          Session
                        </span>
                        <span>{editDraft.sessionLabel}</span>
                      </div>
                    )}
                    {editDraft.reportedPnl !== undefined && (
                      <div>
                        <span className="block text-[10px] uppercase text-light-on-surface-variant">
                          Reported P&amp;L
                        </span>
                        <span
                          className={
                            editDraft.reportedPnl >= 0 ? 'text-success font-semibold' : 'text-light-error font-semibold'
                          }
                        >
                          {formatSignedCurrency(editDraft.reportedPnl, 2, settings.currency)}
                        </span>
                      </div>
                    )}
                    {editDraft.ruleCompliant && (
                      <div>
                        <span className="block text-[10px] uppercase text-light-on-surface-variant">
                          Rules Followed
                        </span>
                        <span>{editDraft.ruleCompliant}</span>
                      </div>
                    )}
                    {(editDraft.emoPre || editDraft.emoPost) && (
                      <div>
                        <span className="block text-[10px] uppercase text-light-on-surface-variant">
                          Emotion Shift
                        </span>
                        <span>
                          {editDraft.emoPre ?? '—'} → {editDraft.emoPost ?? '—'}
                        </span>
                      </div>
                    )}
                  </div>
                  {editDraft.originalExitReason && (
                    <div className="font-body text-xs text-light-on-surface-variant">
                      <span className="font-label text-[10px] uppercase mr-1.5">Original Exit:</span>
                      <span className="text-light-on-surface">{editDraft.originalExitReason}</span>
                    </div>
                  )}
                  {editDraft.tags && editDraft.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {editDraft.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[10px] text-light-primary"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                      Entry Thesis
                    </span>
                    <input
                      type="text"
                      value={editDraft.entryThesis ?? ''}
                      placeholder="Core setup thesis..."
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          entryThesis: e.target.value || undefined,
                        })
                      }
                      className="px-2.5 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-body text-sm"
                    />
                  </label>
                </div>
              )}

              {/* Collapsible Lossless Imported Metadata */}
              {editDraft.importedMeta && Object.keys(editDraft.importedMeta).length > 0 && (
                <details className="bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                  <summary className="px-gutter-md py-gutter-sm cursor-pointer font-label text-label-sm uppercase text-light-primary select-none">
                    Imported Setup Details ({Object.keys(editDraft.importedMeta).length} fields)
                  </summary>
                  <div className="px-gutter-md pb-gutter-md pt-1 grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2 border-t border-light-outline-variant/60">
                    {Object.entries(editDraft.importedMeta).map(([k, v]) => (
                      <div key={k} className="min-w-0">
                        <span className="block font-label text-[10px] uppercase text-light-on-surface-variant truncate">
                          {k}
                        </span>
                        <span className="font-mono text-[11px] text-light-on-surface break-words">
                          {v}
                        </span>
                      </div>
                    ))}
                  </div>
                </details>
              )}

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Post-Trade Execution Notes
                </span>
                <textarea
                  rows={4}
                  value={editDraft.notes}
                  onChange={(e) => setEditDraft({ ...editDraft, notes: e.target.value })}
                  className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md resize-y"
                />
              </label>

              <TradeCritiqueCard
                trade={editDraft}
                allTrades={allTrades}
                settings={settings}
              />

              {confirmDelete && (
                <div className="p-gutter-md bg-light-error-container border border-light-error rounded-sm flex flex-col gap-gutter-sm">
                  <p className="font-body text-body-md text-light-on-error-container">
                    Remove {selectedTrade.id} from your ledger? You can undo from the confirmation
                    banner immediately afterward.
                  </p>
                  <div className="flex items-center gap-gutter-sm">
                    <button
                      type="button"
                      onClick={confirmDeleteTrade}
                      className="px-gutter-md py-gutter-xs bg-light-error text-light-on-error rounded-sm font-label text-label-lg"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-gutter-md py-gutter-xs bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-lg"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="px-gutter-lg py-gutter-md border-t border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-gutter-sm">
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-gutter-sm py-gutter-xs text-light-error hover:bg-light-error-container rounded-sm font-label text-label-lg"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                Delete
              </button>
              <div className="flex items-center gap-gutter-sm">
                {editDraft.status === 'OPEN' && (
                  <button
                    type="button"
                    onClick={() => {
                      const closed: TradeRecord = {
                        ...editDraft,
                        status: 'CLOSED',
                        currentPrice: undefined,
                      };
                      onUpdateTrade(closed);
                      setSelectedTrade(null);
                      setEditDraft(null);
                      onNotify(`Closed open position ${closed.id} at ${formatSignedR(closed.rMultiple)}.`);
                    }}
                    className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm bg-success text-on-success rounded-sm font-label text-label-lg"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    Close Trade
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTrade(null);
                    setEditDraft(null);
                  }}
                  className="px-gutter-md py-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-lg hover:bg-light-surface-container"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={saveEdit}
                  className="px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary border border-light-primary rounded-sm font-label text-label-lg hover:bg-light-primary-container"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      <CsvImportModal
        open={csvModalOpen}
        csvHeaders={csvHeaders}
        csvRows={csvRows}
        csvMapping={csvMapping}
        csvPreset={csvPreset}
        csvUnmappedSymbols={csvUnmappedSymbols}
        csvDuplicateSet={csvDuplicateSet}
        csvCandidates={csvCandidates}
        csvToImportCount={csvToImportCount}
        skipCsvDuplicates={skipCsvDuplicates}
        qualitySummary={csvQualitySummary}
        currency={settings.currency}
        onClose={() => setCsvModalOpen(false)}
        onChangePreset={(preset, mapping) => {
          setCsvPreset(preset);
          setCsvMapping(mapping);
        }}
        onChangeMapping={setCsvMapping}
        onChangeSkipDuplicates={setSkipCsvDuplicates}
        onConfirmImport={confirmCsvImport}
      />
    </div>
  );
}
