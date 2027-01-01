import { useEffect, useMemo, useRef, useState, KeyboardEvent, MouseEvent, TouchEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  Download,
  Printer,
  RotateCcw,
  Settings2,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  AccountSettings,
  CashFlowRecord,
  CurrencyCode,
  DailyReviewEntry,
  DiaryEntry,
  DrawdownMode,
  EquityBasis,
  InstrumentSpec,
  InstrumentSymbol,
  JournalGoals,
  LifeIndexEntry,
  MissedTradeRecord,
  PeriodFilter,
  PropAccount,
  TradeLogDrillFilter,
  TradeRecord,
  TradingSystem,
  WatchlistItem,
  WeeklyReviewEntry,
} from '../types';
import { INSTRUMENTS } from '../data/seedTrades';
import { MaeMfeScatterCard } from './MaeMfeScatterCard';
import { RollingEdgeCard } from './RollingEdgeCard';
import { CoachDebriefPanel } from './CoachDebriefPanel';
import { listAllScreenshots } from '../utils/screenshots';
import {
  computeCashFlowSummary,
  computeDailyCalendarData,
  computeDayOfWeekBreakdown,
  computeExitBreakdown,
  computeGradeBreakdown,
  computeInstrumentBreakdown,
  computeOpenPositionPnl,
  computePropFirmStatus,
  computeRHistogram,
  computeRiskEnvelope,
  computeSessionBreakdown,
  computeSetupMatrix,
  computeStopHandlingBreakdown,
  computeSystemMetrics,
  CURRENCY_SYMBOLS,
  EquityPoint,
  exportJsonFile,
  filterTradesByInstrument,
  filterTradesByPeriod,
  formatCurrency,
  formatMonthLabel,
  formatShortDate,
  formatSignedCurrency,
  formatSignedR,
  formatSignedUnit,
  getAvailablePeriodOptions,
  ImportedBackup,
  parseImportedBackup,
} from '../utils/analytics';

interface PerformanceEdgeViewProps {
  trades: TradeRecord[];
  diaryEntries: DiaryEntry[];
  cashFlows?: CashFlowRecord[];
  allCashFlows?: CashFlowRecord[];
  watchlist?: WatchlistItem[];
  lifeIndex?: LifeIndexEntry[];
  goals?: Record<string, JournalGoals>;
  dailyReviews?: DailyReviewEntry[];
  weeklyReviews?: WeeklyReviewEntry[];
  missedTrades?: MissedTradeRecord[];
  settings: AccountSettings;
  accounts?: PropAccount[];
  customInstruments?: InstrumentSpec[];
  onUpdateSettings: (next: AccountSettings) => void;
  activeSystem: TradingSystem;
  onSystemChange: (sys: TradingSystem) => void;
  onOpenRiskSimulator: () => void;
  onDrillToTrades: (filter: TradeLogDrillFilter) => void;
  onImportBackup: (backup: ImportedBackup) => void;
  onResetSampleData: () => void;
  onNotify: (message: string) => void;
}

type SortKey = 'name' | 'count' | 'winRate' | 'profitFactor' | 'expectancy';
type ChartMode = 'equity' | 'drawdown';

const SYSTEM_TABS: Array<{ id: TradingSystem; label: string }> = [
  { id: 'all', label: 'All Systems' },
  { id: 'ross', label: 'Joe Ross' },
  { id: 'elder', label: 'Alexander Elder' },
  { id: 'combined', label: 'Triple Screen + TTE' },
];

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function PerformanceEdgeView({
  trades,
  diaryEntries,
  cashFlows = [],
  allCashFlows = [],
  watchlist = [],
  lifeIndex = [],
  goals = {},
  dailyReviews = [],
  weeklyReviews = [],
  missedTrades = [],
  settings,
  accounts,
  customInstruments = [],
  onUpdateSettings,
  activeSystem,
  onSystemChange,
  onOpenRiskSimulator,
  onDrillToTrades,
  onImportBackup,
  onResetSampleData,
  onNotify,
}: PerformanceEdgeViewProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [chartMode, setChartMode] = useState<ChartMode>('equity');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('all');
  const [customFrom, setCustomFrom] = useState<string>('');
  const [customTo, setCustomTo] = useState<string>('');
  const [instrumentFilter, setInstrumentFilter] = useState<InstrumentSymbol | 'all'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('expectancy');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [confirmReset, setConfirmReset] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const periodOptions = useMemo(() => getAvailablePeriodOptions(trades), [trades]);

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    trades.forEach((t) => {
      if (t.date && t.date.length >= 7) months.add(t.date.slice(0, 7));
    });
    const list = Array.from(months).sort((a, b) => b.localeCompare(a));
    return list.length > 0 ? list : [new Date().toISOString().slice(0, 7)];
  }, [trades]);

  const [calendarMonth, setCalendarMonth] = useState<string>(() => availableMonths[0]);

  useEffect(() => {
    if (!availableMonths.includes(calendarMonth)) {
      setCalendarMonth(availableMonths[0]);
    }
  }, [availableMonths, calendarMonth]);

  useEffect(() => {
    if (periodFilter !== 'custom' && !periodOptions.some((o) => o.id === periodFilter)) {
      setPeriodFilter('all');
    }
  }, [periodOptions, periodFilter]);

  const scopedTrades = useMemo(() => {
    const byPeriod = filterTradesByPeriod(trades, periodFilter, {
      from: customFrom,
      to: customTo,
    });
    return filterTradesByInstrument(byPeriod, instrumentFilter);
  }, [trades, periodFilter, customFrom, customTo, instrumentFilter]);

  const openTrades = useMemo(
    () => trades.filter((t) => t.status === 'OPEN').sort((a, b) => b.date.localeCompare(a.date)),
    [trades]
  );

  const availableInstruments = useMemo(() => {
    const present = new Set<InstrumentSymbol>(INSTRUMENTS);
    customInstruments.forEach((i) => present.add(i.symbol.toUpperCase()));
    trades.forEach((t) => present.add(t.instrument));
    return Array.from(present);
  }, [trades, customInstruments]);

  const closedCountBySystem = useMemo(() => {
    const closed = scopedTrades.filter((t) => t.status === 'CLOSED');
    return {
      all: closed.length,
      ross: closed.filter((t) => t.system === 'ross').length,
      elder: closed.filter((t) => t.system === 'elder').length,
      combined: closed.filter((t) => t.system === 'combined').length,
    };
  }, [scopedTrades]);

  const metrics = useMemo(
    () =>
      computeSystemMetrics(
        scopedTrades,
        activeSystem,
        settings.accountEquity,
        settings.equityBasis
      ),
    [scopedTrades, activeSystem, settings.accountEquity, settings.equityBasis]
  );

  const propStatus = useMemo(
    () => computePropFirmStatus(trades, settings),
    [trades, settings]
  );

  const cashFlowSummary = useMemo(
    () => computeCashFlowSummary(cashFlows),
    [cashFlows]
  );

  const cashBalance = useMemo(
    () => propStatus.currentEquity + cashFlowSummary.netCashFlow,
    [propStatus.currentEquity, cashFlowSummary.netCashFlow]
  );

  const openPnlSummary = useMemo(() => {
    let pricedCount = 0;
    let totalUnrealizedDollars = 0;
    let totalUnrealizedR = 0;
    const byId = new Map<string, ReturnType<typeof computeOpenPositionPnl>>();
    for (const ot of openTrades) {
      const pnl = computeOpenPositionPnl(ot, settings.accountEquity);
      byId.set(ot.id, pnl);
      if (pnl) {
        pricedCount += 1;
        totalUnrealizedDollars += pnl.unrealizedDollars;
        totalUnrealizedR += pnl.unrealizedR;
      }
    }
    return {
      pricedCount,
      totalUnrealizedDollars: Number(totalUnrealizedDollars.toFixed(2)),
      totalUnrealizedR: Number(totalUnrealizedR.toFixed(2)),
      byId,
    };
  }, [openTrades, settings.accountEquity]);

  const currSym = CURRENCY_SYMBOLS[settings.currency] || '$';

  const systemClosedTrades = useMemo(() => {
    const closed = scopedTrades.filter((t) => t.status === 'CLOSED');
    if (activeSystem === 'all') return closed;
    return closed.filter((t) => t.system === activeSystem);
  }, [scopedTrades, activeSystem]);

  const gradeStats = useMemo(
    () => computeGradeBreakdown(systemClosedTrades),
    [systemClosedTrades]
  );

  const exitStats = useMemo(
    () => computeExitBreakdown(systemClosedTrades),
    [systemClosedTrades]
  );

  const stopStats = useMemo(
    () => computeStopHandlingBreakdown(systemClosedTrades),
    [systemClosedTrades]
  );

  const histogramBins = useMemo(
    () => computeRHistogram(systemClosedTrades),
    [systemClosedTrades]
  );

  const symbolRows = useMemo(
    () =>
      computeInstrumentBreakdown(
        systemClosedTrades,
        settings.accountEquity,
        settings.equityBasis
      ),
    [systemClosedTrades, settings.accountEquity, settings.equityBasis]
  );

  const dayRows = useMemo(
    () =>
      computeDayOfWeekBreakdown(
        systemClosedTrades,
        settings.accountEquity,
        settings.equityBasis
      ),
    [systemClosedTrades, settings.accountEquity, settings.equityBasis]
  );

  const sessionRows = useMemo(
    () =>
      computeSessionBreakdown(
        systemClosedTrades,
        settings.accountEquity,
        settings.equityBasis
      ),
    [systemClosedTrades, settings.accountEquity, settings.equityBasis]
  );

  const calendarCells = useMemo(
    () =>
      computeDailyCalendarData(
        activeSystem === 'all' ? trades : trades.filter((t) => t.system === activeSystem),
        calendarMonth,
        settings.accountEquity,
        settings.equityBasis
      ),
    [trades, activeSystem, calendarMonth, settings.accountEquity, settings.equityBasis]
  );

  const riskEnvelope = useMemo(
    () => computeRiskEnvelope(trades, settings.tradeCapPct, settings.monthlyCapPct),
    [trades, settings.tradeCapPct, settings.monthlyCapPct]
  );

  const setupRows = useMemo(() => {
    const rows = computeSetupMatrix(scopedTrades, activeSystem);
    return rows.slice().sort((a, b) => {
      const mult = sortDir === 'asc' ? 1 : -1;
      if (sortKey === 'name') return a.name.localeCompare(b.name) * mult;
      return (a[sortKey] - b[sortKey]) * mult;
    });
  }, [scopedTrades, activeSystem, sortKey, sortDir]);

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onSystemChange(SYSTEM_TABS[(idx + 1) % SYSTEM_TABS.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onSystemChange(SYSTEM_TABS[(idx - 1 + SYSTEM_TABS.length) % SYSTEM_TABS.length].id);
    }
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  const handleExportDossier = async (includeCharts = false) => {
    const screenshots = includeCharts ? await listAllScreenshots() : undefined;
    exportJsonFile(`meridian-ledger-backup-${new Date().toISOString().slice(0, 10)}.json`, {
      schema: 'meridian-ledger-dossier-v5',
      exportedAt: new Date().toISOString(),
      activeSystem,
      settings,
      accounts,
      customInstruments,
      metrics,
      propStatus,
      gradeBreakdown: gradeStats,
      exitBreakdown: exitStats,
      stopHandling: stopStats,
      riskEnvelope,
      setupMatrix: setupRows,
      trades,
      diaryEntries,
      cashFlows: allCashFlows,
      watchlist,
      lifeIndex,
      goals,
      dailyReviews,
      weeklyReviews,
      missedTrades,
      ...(screenshots && screenshots.length > 0 ? { screenshots } : {}),
    });
    onNotify(
      includeCharts
        ? `Exported full backup (${trades.length} trades, ${diaryEntries.length} diary entries, ${screenshots?.length ?? 0} chart snapshots).`
        : `Exported full backup & dossier (${trades.length} trades, ${diaryEntries.length} diary entries).`
    );
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const backup = parseImportedBackup(text);
      onImportBackup(backup);
      setHoverIdx(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? `Import failed: ${err.message}` : 'Import failed: invalid JSON file.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const isDollar = settings.displayUnit === '$';

  // Equity & Drawdown SVG geometry with true dynamic Y-axis scaling in R or $
  const chart = useMemo(() => {
    const minX = 62;
    const maxX = 740;
    const baseY = 240;
    const topY = 20;
    const series = metrics.series;
    if (series.length === 0) return null;

    const isDrawdown = chartMode === 'drawdown';
    const values = series.map((p) =>
      isDrawdown
        ? isDollar
          ? p.drawdownDollars
          : p.drawdownR
        : isDollar
          ? p.cumulativeDollars
          : p.cumulativeR
    );

    let minVal: number;
    let maxVal: number;
    if (isDrawdown) {
      maxVal = 0;
      const worst = Math.min(isDollar ? -500 : -1, ...values);
      const abs = Math.abs(worst);
      const step = isDollar
        ? abs <= 2000
          ? 500
          : abs <= 8000
            ? 2000
            : 5000
        : abs <= 4
          ? 1
          : abs <= 10
            ? 2
            : 5;
      minVal = Math.floor(worst / step) * step;
    } else {
      const rawMax = Math.max(0, ...values);
      const rawMin = Math.min(0, ...values);
      const roughSpan = Math.max(isDollar ? 1000 : 2, rawMax - rawMin);
      const tickStep = isDollar
        ? roughSpan <= 5000
          ? 1000
          : roughSpan <= 20000
            ? 5000
            : roughSpan <= 60000
              ? 15000
              : 25000
        : roughSpan <= 8
          ? 2
          : roughSpan <= 20
            ? 5
            : roughSpan <= 45
              ? 10
              : roughSpan <= 80
                ? 20
                : 25;
      maxVal = Math.ceil((rawMax + tickStep * 0.15) / tickStep) * tickStep;
      minVal = Math.floor(rawMin / tickStep) * tickStep;
      if (maxVal === minVal) maxVal = minVal + tickStep;
    }

    const span = Math.max(1, maxVal - minVal);
    const toX = (i: number) =>
      series.length === 1
        ? (minX + maxX) / 2
        : minX + (i / (series.length - 1)) * (maxX - minX);
    const toY = (v: number) => baseY - ((v - minVal) / span) * (baseY - topY);
    const zeroY = toY(0);

    const points = series.map((p, i) => {
      const yVal = isDrawdown
        ? isDollar
          ? p.drawdownDollars
          : p.drawdownR
        : isDollar
          ? p.cumulativeDollars
          : p.cumulativeR;
      const smaDollar = (() => {
        const winStart = Math.max(0, i - 19);
        let s = 0;
        for (let j = winStart; j <= i; j++) s += series[j].cumulativeDollars;
        return s / (i - winStart + 1);
      })();
      return {
        ...p,
        x: Number(toX(i).toFixed(1)),
        y: Number(toY(yVal).toFixed(1)),
        smaY: Number(toY(isDollar ? smaDollar : p.sma20R).toFixed(1)),
      };
    });

    const lineD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    const areaAnchorY = isDrawdown ? toY(0) : baseY;
    const areaD = `${lineD} L ${points[points.length - 1].x} ${areaAnchorY} L ${points[0].x} ${areaAnchorY} Z`;
    const smaD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.smaY}`).join(' ');

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const val = minVal + t * span;
      let label: string;
      if (isDollar) {
        if (Math.abs(val) < 1) label = `${currSym}0`;
        else {
          const k = val / 1000;
          label = `${val > 0 ? '+' : '-'}${currSym}${Math.abs(k) >= 10 ? Math.abs(k).toFixed(0) : Math.abs(k).toFixed(1)}k`;
        }
      } else {
        label =
          val === 0
            ? '0R'
            : `${val > 0 ? '+' : ''}${Number.isInteger(val) ? val : val.toFixed(1)}R`;
      }
      return {
        val: Number(val.toFixed(1)),
        label,
        y: Number(toY(val).toFixed(1)),
      };
    });

    const xIndices =
      series.length >= 4
        ? [
            0,
            Math.floor((series.length - 1) / 3),
            Math.floor(((series.length - 1) * 2) / 3),
            series.length - 1,
          ]
        : series.map((_, idx) => idx);
    const xTicks = xIndices.map((idx, pos) => ({
      label: `T${String(points[idx].index).padStart(3, '0')} (${formatShortDate(points[idx].date)})`,
      x: points[idx].x,
      anchor: pos === 0 ? 'start' : pos === xIndices.length - 1 ? 'end' : 'middle',
    }));

    return {
      isDrawdown,
      minX,
      maxX,
      baseY,
      topY,
      zeroY,
      points,
      lineD,
      areaD,
      smaD,
      yTicks,
      xTicks,
      last: points[points.length - 1],
    };
  }, [metrics.series, chartMode, isDollar, currSym]);

  const updateHoverFromClientX = (clientX: number, el: SVGSVGElement) => {
    if (!chart || chart.points.length === 0) return;
    const rect = el.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * 760;
    const clampedX = Math.max(chart.minX, Math.min(chart.maxX, relX));
    const ratio = (clampedX - chart.minX) / (chart.maxX - chart.minX);
    const idx = Math.round(ratio * (chart.points.length - 1));
    setHoverIdx(Math.max(0, Math.min(chart.points.length - 1, idx)));
  };

  const handleChartMouseMove = (e: MouseEvent<SVGSVGElement>) => {
    updateHoverFromClientX(e.clientX, e.currentTarget);
  };

  const handleChartTouchMove = (e: TouchEvent<SVGSVGElement>) => {
    if (e.touches.length > 0) {
      updateHoverFromClientX(e.touches[0].clientX, e.currentTarget);
    }
  };

  const hoveredPoint: (EquityPoint & { x: number; y: number; smaY: number }) | null =
    chart && hoverIdx !== null ? chart.points[hoverIdx] : null;

  const heldStopPct = stopStats.find((s) => s.key === 'Held Initial Stop')?.pct ?? 0;

  const maxHistCount = Math.max(1, ...histogramBins.map((b) => b.count));

  const renderSortIcon = (key: SortKey) => {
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

  const periodRangeLabel = useMemo(() => {
    if (periodFilter === 'all') {
      if (metrics.series.length === 0) return 'NO CLOSED TRADES';
      const first = formatShortDate(metrics.series[0].date).toUpperCase();
      const last = formatShortDate(metrics.series[metrics.series.length - 1].date).toUpperCase();
      return `${first} – ${last}`;
    }
    if (periodFilter === '30d') return 'TRAILING 30 DAYS';
    if (periodFilter === '90d') return 'TRAILING 90 DAYS';
    return periodOptions.find((p) => p.id === periodFilter)?.label.toUpperCase() || '';
  }, [periodFilter, metrics.series, periodOptions]);

  const currentStreakLabel =
    metrics.currentStreak > 0
      ? `${metrics.currentStreak}W`
      : metrics.currentStreak < 0
        ? `${Math.abs(metrics.currentStreak)}L`
        : '—';

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Print-only report summary header */}
      <div className="print-only pb-3 mb-2 border-b border-light-primary">
        <p className="font-mono text-mono-sm uppercase tracking-wider text-light-primary">
          Meridian Ledger · {settings.brokerName} Dossier · {periodRangeLabel}
        </p>
        <p className="font-mono text-mono-sm text-light-on-surface-variant">
          Equity Baseline: {formatCurrency(settings.accountEquity, 0, settings.currency)} · Basis:{' '}
          {settings.equityBasis} · Unit: {settings.displayUnit === '$' ? currSym : 'R'} · Generated{' '}
          {new Date().toISOString().slice(0, 10)}
        </p>
      </div>

      {/* Page Title & Data Controls */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md pb-gutter-lg border-b border-light-outline-variant">
        <div className="flex flex-col gap-gutter-xs max-w-2xl">
          <div className="flex items-center gap-gutter-sm flex-wrap">
            <span className="font-mono text-mono-sm uppercase text-light-primary tracking-wider">
              LAB DOSSIER · {settings.brokerName.toUpperCase()}
            </span>
            <span className="text-light-outline-variant" aria-hidden="true">
              /
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {periodRangeLabel}
            </span>
          </div>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance">
            Performance &amp; Edge Analytics
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            Empirical expectancy, overnight financing impact, R-multiple distribution, and risk
            envelope across Joe Ross and Alexander Elder methodologies.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-gutter-sm">
          {/* R vs $ Display Unit Toggle */}
          <div
            role="group"
            aria-label="Display unit"
            className="inline-flex items-center p-0.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm"
          >
            {(['R', '$'] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => onUpdateSettings({ ...settings, displayUnit: u })}
                className={`px-2.5 py-1 rounded-sm font-mono text-mono-sm transition-colors ${
                  settings.displayUnit === u
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {u === '$' ? currSym : 'R'}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm">
            <Calendar className="w-4 h-4 text-light-on-surface-variant shrink-0" aria-hidden="true" />
            <span className="sr-only">Filter period</span>
            <select
              value={periodFilter}
              onChange={(e) => {
                setPeriodFilter(e.target.value as PeriodFilter);
                setHoverIdx(null);
              }}
              className="bg-transparent font-mono text-mono-md text-light-on-surface focus:outline-none cursor-pointer"
            >
              {periodOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
              <option value="custom">Custom Range…</option>
            </select>
          </label>

          {periodFilter === 'custom' && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-light-surface-container-lowest border border-light-primary/40 rounded-sm">
              <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                From
              </span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => {
                  setCustomFrom(e.target.value);
                  setHoverIdx(null);
                }}
                aria-label="Custom range start date"
                className="bg-transparent font-mono text-[12px] text-light-on-surface focus:outline-none"
              />
              <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                To
              </span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => {
                  setCustomTo(e.target.value);
                  setHoverIdx(null);
                }}
                aria-label="Custom range end date"
                className="bg-transparent font-mono text-[12px] text-light-on-surface focus:outline-none"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            aria-expanded={settingsOpen}
            className={`inline-flex items-center justify-center gap-gutter-xs px-gutter-sm py-gutter-sm border rounded-sm transition-colors whitespace-nowrap ${
              settingsOpen
                ? 'bg-light-secondary-container text-light-primary border-light-primary'
                : 'bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant hover:bg-light-surface-container-low'
            }`}
          >
            <Settings2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="font-label text-label-lg">Account</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm py-gutter-sm bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low transition-colors whitespace-nowrap"
            title="Print or save monthly dossier as PDF"
          >
            <Printer className="w-4 h-4 text-light-on-surface-variant shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline font-label text-label-lg">Print</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
            aria-label="Import backup JSON file"
          />

          <button
            type="button"
            onClick={() => setCoachOpen(true)}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm py-gutter-sm bg-light-primary text-light-on-primary border border-light-primary rounded-sm hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="font-label text-label-lg">AI Coach</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm py-gutter-sm bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low hover:border-light-outline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-light-on-surface-variant shrink-0" aria-hidden="true" />
            <span className="font-label text-label-lg">Import JSON</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportDossier(false)}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm py-gutter-sm bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low hover:border-light-outline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-light-on-surface-variant shrink-0" aria-hidden="true" />
            <span className="font-label text-label-lg">Export Backup</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportDossier(true)}
            title="Export JSON backup including all chart screenshots from IndexedDB"
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm py-gutter-sm bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low hover:border-light-outline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline font-label text-label-lg">Backup + Charts</span>
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              aria-label="Reset to sample data"
              title="Reset to default sample ledger"
              className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm py-gutter-sm bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant rounded-sm hover:text-light-error hover:border-light-error/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline font-label text-label-lg">Reset</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1 p-1 bg-light-error-container border border-light-error rounded-sm">
              <button
                type="button"
                onClick={() => {
                  onResetSampleData();
                  setConfirmReset(false);
                  setHoverIdx(null);
                  setPeriodFilter('all');
                  setInstrumentFilter('all');
                }}
                className="px-2 py-1 bg-light-error text-light-on-error rounded-sm font-label text-label-sm whitespace-nowrap"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-1 bg-light-surface-container-lowest text-light-on-surface rounded-sm font-label text-label-sm whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Persisted Account & Prop-Firm Settings Bar */}
      {settingsOpen && (
        <section
          aria-label="Account and risk settings"
          className="no-print bg-light-surface-container-lowest border border-light-primary/40 rounded-sm p-gutter-md grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-gutter-sm items-end"
        >
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Broker / Prop Firm
            </span>
            <input
              type="text"
              value={settings.brokerName}
              onChange={(e) => onUpdateSettings({ ...settings, brokerName: e.target.value })}
              className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md text-light-on-surface"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Account Equity ({currSym})
            </span>
            <input
              type="number"
              min={1000}
              step={1000}
              value={settings.accountEquity}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  accountEquity: Math.max(1000, Number(e.target.value) || 100000),
                })
              }
              className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md text-light-on-surface tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Currency
            </span>
            <select
              value={settings.currency}
              onChange={(e) =>
                onUpdateSettings({ ...settings, currency: e.target.value as CurrencyCode })
              }
              className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md text-light-on-surface"
            >
              <option value="USD">USD ($)</option>
              <option value="GBP">GBP (£)</option>
              <option value="EUR">EUR (€)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Equity Basis
            </span>
            <select
              value={settings.equityBasis}
              onChange={(e) =>
                onUpdateSettings({ ...settings, equityBasis: e.target.value as EquityBasis })
              }
              className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md text-light-on-surface"
            >
              <option value="compounding">Compounding</option>
              <option value="static">Static Base</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Default Risk %
            </span>
            <input
              type="number"
              min={0.1}
              max={10}
              step={0.05}
              value={settings.defaultRiskPct}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  defaultRiskPct: Math.max(0.1, Number(e.target.value) || 1.25),
                })
              }
              className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md text-light-on-surface tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Trade Cap %
            </span>
            <input
              type="number"
              min={0.25}
              max={10}
              step={0.25}
              value={settings.tradeCapPct}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  tradeCapPct: Math.max(0.25, Number(e.target.value) || 2),
                })
              }
              className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md text-light-on-surface tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Monthly Cap %
            </span>
            <input
              type="number"
              min={1}
              max={25}
              step={0.5}
              value={settings.monthlyCapPct}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  monthlyCapPct: Math.max(1, Number(e.target.value) || 6),
                })
              }
              className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md text-light-on-surface tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Daily Loss Limit %
            </span>
            <input
              type="number"
              min={1}
              max={15}
              step={0.5}
              value={settings.dailyLossLimitPct}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  dailyLossLimitPct: Math.max(1, Number(e.target.value) || 5),
                })
              }
              className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md text-light-on-surface tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Max DD Limit %
            </span>
            <input
              type="number"
              min={2}
              max={30}
              step={0.5}
              value={settings.maxDrawdownLimitPct}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  maxDrawdownLimitPct: Math.max(2, Number(e.target.value) || 10),
                })
              }
              className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md text-light-on-surface tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              DD Rule Mode
            </span>
            <select
              value={settings.drawdownMode}
              onChange={(e) =>
                onUpdateSettings({ ...settings, drawdownMode: e.target.value as DrawdownMode })
              }
              className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md text-light-on-surface"
            >
              <option value="static">Static DD</option>
              <option value="trailing">Trailing DD</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Profit Target %
            </span>
            <input
              type="number"
              min={1}
              max={50}
              step={0.5}
              value={settings.profitTargetPct}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  profitTargetPct: Math.max(1, Number(e.target.value) || 10),
                })
              }
              className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md text-light-on-surface tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Ruin Limit (%)
            </span>
            <input
              type="number"
              min={5}
              max={80}
              step={5}
              value={settings.ruinThresholdPct}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  ruinThresholdPct: Math.max(5, Math.min(80, Number(e.target.value) || 20)),
                })
              }
              className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md text-light-on-surface tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Min Trading Days
            </span>
            <input
              type="number"
              min={0}
              max={60}
              step={1}
              value={settings.minTradingDays}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  minTradingDays: Math.max(0, Math.round(Number(e.target.value) || 0)),
                })
              }
              className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md text-light-on-surface tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Consistency Cap %
            </span>
            <input
              type="number"
              min={10}
              max={100}
              step={5}
              value={settings.consistencyRulePct}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  consistencyRulePct: Math.max(10, Math.min(100, Number(e.target.value) || 40)),
                })
              }
              className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md text-light-on-surface tabular-nums"
            />
          </label>
        </section>
      )}

      {/* Prop-Firm Guardrail Monitor */}
      <section
        aria-label="Prop-firm guardrail status"
        className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-gutter-md"
      >
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Daily Loss ({propStatus.latestDate})
            </span>
            <span
              className={`font-mono text-mono-sm px-1.5 py-0.5 rounded-sm ${
                propStatus.compliantDaily
                  ? 'bg-success-container text-success'
                  : 'bg-light-error-container text-light-error'
              }`}
            >
              {propStatus.compliantDaily
                ? 'PASS'
                : `${propStatus.dailyBreachCount || 1} BREACH`}
            </span>
          </div>
          <div className="flex items-baseline justify-between font-mono tabular-nums">
            <span className="text-mono-md text-light-on-surface">
              {propStatus.dailyLossUsedPct.toFixed(2)}% / {propStatus.dailyLossLimitPct.toFixed(1)}%
            </span>
            <span
              className={`text-mono-sm ${
                propStatus.latestDayPnl >= 0 ? 'text-success' : 'text-light-error'
              }`}
            >
              {formatSignedCurrency(propStatus.latestDayPnl, 0, settings.currency)}
            </span>
          </div>
          <div className="w-full h-1.5 bg-light-surface-container-high rounded-sm overflow-hidden">
            <div
              className={propStatus.compliantDaily ? 'h-full bg-light-primary' : 'h-full bg-light-error'}
              style={{
                width: `${Math.min(100, (Math.max(propStatus.dailyLossUsedPct, propStatus.worstDayLossPct) / Math.max(0.1, propStatus.dailyLossLimitPct)) * 100)}%`,
              }}
            />
          </div>
          <span className="font-mono text-[10px] text-light-on-surface-variant tabular-nums">
            Worst day: -{propStatus.worstDayLossPct.toFixed(2)}%{' '}
            {propStatus.worstDayDate !== '—' ? `(${formatShortDate(propStatus.worstDayDate)})` : ''}
          </span>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              {propStatus.drawdownMode === 'trailing' ? 'Trailing' : 'Static'} Max DD
            </span>
            <span
              className={`font-mono text-mono-sm px-1.5 py-0.5 rounded-sm ${
                propStatus.compliantOverall
                  ? 'bg-success-container text-success'
                  : 'bg-light-error-container text-light-error'
              }`}
            >
              {propStatus.compliantOverall ? 'PASS' : 'BREACH'}
            </span>
          </div>
          <div className="flex items-baseline justify-between font-mono tabular-nums">
            <span className="text-mono-md text-light-on-surface">
              {propStatus.overallDdPct.toFixed(2)}% / {propStatus.maxDrawdownLimitPct.toFixed(1)}%
            </span>
            <span className="text-mono-sm text-light-on-surface-variant">
              Pk {formatCurrency(propStatus.peakEquity, 0, settings.currency)}
            </span>
          </div>
          <div className="w-full h-1.5 bg-light-surface-container-high rounded-sm overflow-hidden">
            <div
              className={propStatus.compliantOverall ? 'h-full bg-light-primary' : 'h-full bg-light-error'}
              style={{
                width: `${Math.min(100, (propStatus.overallDdPct / Math.max(0.1, propStatus.maxDrawdownLimitPct)) * 100)}%`,
              }}
            />
          </div>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Profit Target
            </span>
            <span
              className={`font-mono text-mono-sm px-1.5 py-0.5 rounded-sm ${
                propStatus.targetReached
                  ? 'bg-success-container text-success'
                  : 'bg-light-secondary-container text-light-primary'
              }`}
            >
              {propStatus.targetReached ? 'MET' : `${propStatus.targetProgressPct.toFixed(0)}%`}
            </span>
          </div>
          <div className="flex items-baseline justify-between font-mono tabular-nums">
            <span className="text-mono-md text-light-on-surface">
              {propStatus.profitPct >= 0 ? '+' : ''}
              {propStatus.profitPct.toFixed(2)}% / {propStatus.profitTargetPct.toFixed(1)}%
            </span>
            <span className="text-mono-sm text-light-on-surface-variant">
              {formatCurrency(propStatus.currentEquity, 0, settings.currency)}
            </span>
          </div>
          <div className="w-full h-1.5 bg-light-surface-container-high rounded-sm overflow-hidden">
            <div
              className={propStatus.targetReached ? 'h-full bg-success' : 'h-full bg-light-primary'}
              style={{ width: `${propStatus.targetProgressPct}%` }}
            />
          </div>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Min Trading Days
            </span>
            <span
              className={`font-mono text-mono-sm px-1.5 py-0.5 rounded-sm ${
                propStatus.compliantMinDays
                  ? 'bg-success-container text-success'
                  : 'bg-light-secondary-container text-light-primary'
              }`}
            >
              {propStatus.compliantMinDays ? 'MET' : 'ACTIVE'}
            </span>
          </div>
          <div className="flex items-baseline justify-between font-mono tabular-nums">
            <span className="text-mono-md text-light-on-surface">
              {propStatus.tradingDaysCount} / {propStatus.minTradingDays} days
            </span>
          </div>
          <div className="w-full h-1.5 bg-light-surface-container-high rounded-sm overflow-hidden">
            <div
              className={propStatus.compliantMinDays ? 'h-full bg-success' : 'h-full bg-light-primary'}
              style={{
                width: `${propStatus.minTradingDays > 0 ? Math.min(100, (propStatus.tradingDaysCount / propStatus.minTradingDays) * 100) : 100}%`,
              }}
            />
          </div>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Consistency Rule
            </span>
            <span
              className={`font-mono text-mono-sm px-1.5 py-0.5 rounded-sm ${
                propStatus.compliantConsistency
                  ? 'bg-success-container text-success'
                  : 'bg-warning-container text-warning'
              }`}
            >
              {propStatus.compliantConsistency ? 'PASS' : 'REVIEW'}
            </span>
          </div>
          <div className="flex items-baseline justify-between font-mono tabular-nums">
            <span className="text-mono-md text-light-on-surface">
              {propStatus.bestDaySharePct.toFixed(1)}% / {propStatus.consistencyRulePct}%
            </span>
          </div>
          <div className="w-full h-1.5 bg-light-surface-container-high rounded-sm overflow-hidden">
            <div
              className={propStatus.compliantConsistency ? 'h-full bg-light-primary' : 'h-full bg-warning'}
              style={{
                width: `${Math.min(100, (propStatus.bestDaySharePct / Math.max(1, propStatus.consistencyRulePct)) * 100)}%`,
              }}
            />
          </div>
          <span className="font-mono text-[10px] text-light-on-surface-variant tabular-nums">
            Best day:{' '}
            {propStatus.bestDayDate !== '—'
              ? `${formatSignedCurrency(propStatus.bestDayPnl, 0, settings.currency)} (${formatShortDate(propStatus.bestDayDate)})`
              : '—'}
          </span>
        </div>
      </section>

      {/* Cash Flow Balance Strip (kept isolated from trading drawdown/expectancy math) */}
      {cashFlows.length > 0 && (
        <section
          aria-label="Account cash balance"
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
        >
          <div className="flex flex-wrap items-baseline gap-x-gutter-lg gap-y-1 font-mono text-mono-sm tabular-nums">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Cash Balance
            </span>
            <span className="text-mono-md font-semibold text-light-on-surface">
              {formatCurrency(cashBalance, 0, settings.currency)}
            </span>
            <span className="text-light-on-surface-variant">
              Trading Eq: {formatCurrency(propStatus.currentEquity, 0, settings.currency)}
            </span>
            <span className="text-success">
              In: +{formatCurrency(cashFlowSummary.totalDeposits + cashFlowSummary.totalBonus, 0, settings.currency)}
            </span>
            {cashFlowSummary.totalBonus > 0 && (
              <span className="text-light-primary">
                Bonus: +{formatCurrency(cashFlowSummary.totalBonus, 0, settings.currency)}
              </span>
            )}
            <span className="text-light-error">
              Out: -{formatCurrency(cashFlowSummary.totalWithdrawals + cashFlowSummary.totalPayouts, 0, settings.currency)}
            </span>
            {openPnlSummary.pricedCount > 0 && (
              <span
                className={
                  openPnlSummary.totalUnrealizedDollars >= 0 ? 'text-success' : 'text-light-error'
                }
              >
                Floating Eq:{' '}
                {formatCurrency(
                  cashBalance + openPnlSummary.totalUnrealizedDollars,
                  0,
                  settings.currency
                )}
              </span>
            )}
          </div>
          <span className="font-body text-[11px] text-light-on-surface-variant">
            Excluded from drawdown &amp; expectancy math
          </span>
        </section>
      )}

      {/* Active Open Positions Strip */}
      {openTrades.length > 0 && (
        <section
          aria-label="Open positions"
          className="bg-warning-container/40 border border-warning/40 rounded-sm p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
        >
          <div className="flex flex-col gap-0.5">
            <span className="font-label text-label-sm uppercase text-warning">
              {openTrades.length} Open Position{openTrades.length === 1 ? '' : 's'} ·{' '}
              {riskEnvelope.activeOpenRiskPct.toFixed(2)}% Live Portfolio Heat
              {openPnlSummary.pricedCount > 0 && (
                <>
                  {' · '}
                  <span
                    className={
                      openPnlSummary.totalUnrealizedDollars >= 0
                        ? 'text-success'
                        : 'text-light-error'
                    }
                  >
                    Floating {formatSignedR(openPnlSummary.totalUnrealizedR)} (
                    {formatSignedCurrency(
                      openPnlSummary.totalUnrealizedDollars,
                      0,
                      settings.currency
                    )}
                    )
                  </span>
                </>
              )}
            </span>
            <div className="flex flex-wrap items-center gap-gutter-xs">
              {openTrades.map((ot) => {
                const pnl = openPnlSummary.byId.get(ot.id);
                return (
                  <button
                    key={ot.id}
                    type="button"
                    onClick={() => onDrillToTrades({ tradeId: ot.id })}
                    className="px-2 py-0.5 bg-light-surface-container-lowest border border-warning/50 rounded-sm font-mono text-mono-sm text-light-on-surface hover:border-light-primary transition-colors"
                  >
                    {ot.id} · {ot.instrument} {ot.direction} · {ot.riskPercent.toFixed(2)}%
                    {pnl && (
                      <span
                        className={
                          pnl.unrealizedR >= 0 ? ' text-success font-semibold' : ' text-light-error font-semibold'
                        }
                      >
                        {' '}
                        {formatSignedR(pnl.unrealizedR)}
                      </span>
                    )}{' '}
                    → Close
                  </button>
                );
              })}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onDrillToTrades({ status: 'OPEN' })}
            className="no-print px-3 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-sm text-light-primary whitespace-nowrap shrink-0"
          >
            Manage Open Trades
          </button>
        </section>
      )}

      {/* System Switcher Tabs + Instrument Filter */}
      <section
        aria-label="Trading system and instrument filter"
        className="flex flex-col xl:flex-row xl:items-center justify-between gap-gutter-md"
      >
        <div
          role="tablist"
          aria-label="Trading systems"
          className="inline-flex flex-wrap items-center border border-light-outline-variant bg-light-surface-container-low rounded-sm p-gutter-xs gap-gutter-xs"
        >
          {SYSTEM_TABS.map((tab, idx) => {
            const active = activeSystem === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                onClick={() => {
                  setHoverIdx(null);
                  onSystemChange(tab.id);
                }}
                className={`px-gutter-md py-gutter-xs rounded-sm transition-colors duration-100 ease-out whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary ${
                  active
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-lowest'
                }`}
              >
                <span className="font-label text-label-lg tabular-nums">
                  {tab.label} ({closedCountBySystem[tab.id]})
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-gutter-xs">
          <span className="font-mono text-mono-sm text-light-on-surface-variant mr-1">
            INSTRUMENT:
          </span>
          <button
            type="button"
            onClick={() => {
              setInstrumentFilter('all');
              setHoverIdx(null);
            }}
            className={`px-2.5 py-1 rounded-sm font-mono text-mono-sm border transition-colors ${
              instrumentFilter === 'all'
                ? 'bg-light-primary text-light-on-primary border-light-primary'
                : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant hover:text-light-on-surface'
            }`}
          >
            ALL
          </button>
          {availableInstruments.map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => {
                setInstrumentFilter(sym);
                setHoverIdx(null);
              }}
              className={`px-2.5 py-1 rounded-sm font-mono text-mono-sm border transition-colors ${
                instrumentFilter === sym
                  ? 'bg-light-primary text-light-on-primary border-light-primary'
                  : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant hover:text-light-on-surface'
              }`}
            >
              {sym}
            </button>
          ))}
        </div>
      </section>

      {/* Row 1: 4 Glanceable Scientific KPI Cards */}
      <section
        aria-label="Key statistical metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch"
      >
        {/* KPI 1: System Expectancy */}
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-sm uppercase text-light-on-surface-variant">
              System Expectancy
            </h2>
            {metrics.expectancyDeltaR !== null ? (
              <span
                className={`font-mono text-mono-sm px-gutter-sm py-gutter-xs rounded-sm tabular-nums whitespace-nowrap shrink-0 ${
                  metrics.expectancyDeltaR >= 0
                    ? 'text-success bg-success-container'
                    : 'text-light-error bg-light-error-container'
                }`}
                title="Expectancy difference: trailing half vs prior half of filtered sample"
              >
                {metrics.expectancyDeltaR >= 0 ? '+' : ''}
                {metrics.expectancyDeltaR.toFixed(2)}R trend
              </span>
            ) : (
              <span className="font-mono text-mono-sm text-light-on-surface-variant bg-light-surface-container-low px-gutter-sm py-gutter-xs rounded-sm tabular-nums whitespace-nowrap shrink-0">
                N = {metrics.n}
              </span>
            )}
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <p className="font-mono text-mono-lg text-light-on-surface tabular-nums">
              {isDollar
                ? formatSignedCurrency(
                    metrics.n > 0 ? metrics.netDollars / metrics.n : 0,
                    0,
                    settings.currency
                  )
                : `${metrics.expectancy >= 0 ? '+' : ''}${metrics.expectancy.toFixed(2)} R`}
            </p>
            <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
              {isDollar
                ? `Net ${formatSignedCurrency(metrics.netDollars, 0, settings.currency)} (${formatSignedCurrency(metrics.totalCosts, 0, settings.currency)} fees & swap) · ${settings.equityBasis}.`
                : `Mean return per unit of initial risk across ${metrics.n} closed trades.`}
            </p>
          </div>
        </article>

        {/* KPI 2: Profit Factor & Van Tharp SQN */}
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Profit Factor
            </h2>
            <span
              className="font-mono text-mono-sm text-light-primary bg-light-secondary-container px-gutter-sm py-gutter-xs rounded-sm tabular-nums whitespace-nowrap shrink-0"
              title={`Van Tharp SQN = (mean / stdDev) × √min(N, 100). Per-trade Sharpe = ${metrics.perTradeSharpe.toFixed(2)}`}
            >
              SQN {metrics.sqn.toFixed(2)}
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <p className="font-mono text-mono-lg text-light-on-surface tabular-nums">
              {metrics.profitFactor.toFixed(2)}
            </p>
            <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
              Gross +{metrics.winR.toFixed(1)}R won vs -{metrics.lossR.toFixed(1)}R lost · RF{' '}
              {metrics.recoveryFactor.toFixed(1)}×.
            </p>
          </div>
        </article>

        {/* KPI 3: Win Rate & Payoff Ratio */}
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Win Rate &amp; Payoff
            </h2>
            <span className="font-mono text-mono-sm text-light-on-surface-variant bg-light-surface-container-low px-gutter-sm py-gutter-xs rounded-sm tabular-nums whitespace-nowrap shrink-0">
              {metrics.payoffRatio.toFixed(2)}:1 Ratio
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <p className="font-mono text-mono-lg text-light-on-surface tabular-nums">
              {metrics.winRate.toFixed(1)}%
            </p>
            <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
              Avg Win +{metrics.avgWin.toFixed(2)}R vs Avg Loss -{metrics.avgLoss.toFixed(2)}R (
              {metrics.wins}W / {metrics.losses}L).
            </p>
          </div>
        </article>

        {/* KPI 4: Purely Derived Elder Risk Envelope */}
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Variable Risk Envelope
            </h2>
            <span
              className={`font-mono text-mono-sm px-gutter-sm py-gutter-xs rounded-sm tabular-nums whitespace-nowrap shrink-0 ${
                riskEnvelope.compliant
                  ? 'text-success bg-success-container'
                  : 'text-light-error bg-light-error-container'
              }`}
            >
              {riskEnvelope.compliant ? 'COMPLIANT' : 'AT LIMIT'}
            </span>
          </header>
          <div className="flex flex-col gap-gutter-xs">
            <p className="font-mono text-mono-lg text-light-on-surface tabular-nums">
              {riskEnvelope.totalEnvelopeUsedPct.toFixed(2)}% / {riskEnvelope.monthlyCapPct.toFixed(2)}%
            </p>
            <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
              {riskEnvelope.monthlyRealizedDrawdownPct.toFixed(2)}% DD +{' '}
              {riskEnvelope.activeOpenRiskPct.toFixed(2)}% open ({riskEnvelope.openCount}) ·{' '}
              {riskEnvelope.headroomPct.toFixed(2)}% left.
            </p>
          </div>
        </article>
      </section>

      {/* Row 2: Primary Analytical Stage (8 cols Equity/Drawdown Curve + 4 cols Elder Risk & Grade Breakdown) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-stretch">
        {/* Left 8 Cols: Cumulative R / $ / Underwater Drawdown Chart */}
        <article className="lg:col-span-8 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col justify-between gap-gutter-md relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-light-primary"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-light-primary"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-light-primary"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-light-primary"
          />

          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-title text-title-lg text-light-on-surface">
                {chartMode === 'equity'
                  ? isDollar
                    ? `Net Equity Curve (${currSym} · ${settings.equityBasis === 'compounding' ? 'Compounding' : 'Static'})`
                    : 'Cumulative R-Multiple Equity Curve'
                  : isDollar
                    ? `Underwater Drawdown Curve (${currSym})`
                    : 'Underwater Drawdown Curve (R)'}
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
                {hoveredPoint
                  ? `Trade ${hoveredPoint.tradeId} (${formatShortDate(hoveredPoint.date)}) · ${hoveredPoint.instrument} · ${formatSignedUnit(hoveredPoint.tradeR, hoveredPoint.tradeNetDollars, settings.displayUnit, settings.currency)} → ${
                      chartMode === 'equity'
                        ? `Net ${formatSignedUnit(hoveredPoint.cumulativeR, hoveredPoint.cumulativeDollars, settings.displayUnit, settings.currency)}`
                        : `DD ${isDollar ? formatSignedCurrency(hoveredPoint.drawdownDollars, 0, settings.currency) : `${hoveredPoint.drawdownR.toFixed(2)}R`}`
                    }`
                  : chartMode === 'equity'
                    ? isDollar
                      ? `Cumulative net P&L in ${settings.currency} (after ${settings.brokerName} swap & commission)`
                      : 'Auto-scaled cumulative R-multiples plotted sequentially across closed positions'
                    : 'Distance below running cumulative equity peak'}
              </p>
            </div>

            <div className="flex items-center gap-gutter-xs p-0.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm shrink-0">
              <button
                type="button"
                onClick={() => setChartMode('equity')}
                className={`px-3 py-1 rounded-sm font-label text-label-sm whitespace-nowrap transition-colors ${
                  chartMode === 'equity'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Equity Curve
              </button>
              <button
                type="button"
                onClick={() => setChartMode('drawdown')}
                className={`px-3 py-1 rounded-sm font-label text-label-sm whitespace-nowrap transition-colors ${
                  chartMode === 'drawdown'
                    ? 'bg-light-error text-light-on-error'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Drawdown
              </button>
            </div>
          </header>

          {/* Scientific Interactive SVG Chart */}
          <div className="w-full bg-light-surface-container-low border border-light-outline-variant rounded-sm p-gutter-md">
            {chart ? (
              <svg
                viewBox="0 0 760 280"
                className="w-full h-auto block cursor-crosshair touch-none"
                role="img"
                aria-label={
                  chartMode === 'equity'
                    ? `Cumulative R-Multiple Equity Curve ending at ${formatSignedR(metrics.endR, 1)}`
                    : `Underwater drawdown curve with maximum drawdown -${metrics.maxDrawdownR.toFixed(2)}R`
                }
                onMouseMove={handleChartMouseMove}
                onMouseLeave={() => setHoverIdx(null)}
                onTouchMove={handleChartTouchMove}
                onTouchEnd={() => setHoverIdx(null)}
              >
                {/* Horizontal Gridlines */}
                {chart.yTicks.map((tick) => (
                  <line
                    key={`gl-${tick.val}`}
                    x1={chart.minX}
                    y1={tick.y}
                    x2={chart.maxX}
                    y2={tick.y}
                    stroke={tick.val === 0 ? '#70787B' : '#DCE4E6'}
                    strokeWidth={tick.val === 0 ? '1.25' : '1'}
                    strokeDasharray={tick.val === 0 ? undefined : '3 3'}
                  />
                ))}

                {/* Y-Axis Labels */}
                {chart.yTicks.map((tick) => (
                  <text
                    key={`yl-${tick.val}`}
                    x={chart.minX - 8}
                    y={tick.y + 4}
                    textAnchor="end"
                    fill="#40484A"
                    fontFamily="Source Code Pro, monospace"
                    fontSize="11"
                  >
                    {tick.label}
                  </text>
                ))}

                {/* X-Axis Labels */}
                {chart.xTicks.map((tick) => (
                  <text
                    key={tick.label}
                    x={tick.x}
                    y={264}
                    textAnchor={tick.anchor as 'start' | 'middle' | 'end'}
                    fill="#40484A"
                    fontFamily="Source Code Pro, monospace"
                    fontSize="11"
                  >
                    {tick.label}
                  </text>
                ))}

                {/* 20-Trade SMA Curve (equity mode only) */}
                {!chart.isDrawdown && (
                  <path
                    d={chart.smaD}
                    fill="none"
                    stroke="#70787B"
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                  />
                )}

                {/* Area Fill */}
                <path
                  d={chart.areaD}
                  fill={chart.isDrawdown ? '#FFDAD6' : '#D2E6EB'}
                  fillOpacity={chart.isDrawdown ? '0.65' : '0.45'}
                />

                {/* Primary Curve */}
                <path
                  d={chart.lineD}
                  fill="none"
                  stroke={chart.isDrawdown ? '#BA1A1A' : '#003740'}
                  strokeWidth="2.25"
                />

                {/* Final Point Marker */}
                <circle
                  cx={chart.last.x}
                  cy={chart.last.y}
                  r="4"
                  fill={chart.isDrawdown ? '#BA1A1A' : '#003740'}
                />
                <text
                  x={chart.last.x - 8}
                  y={
                    chart.isDrawdown
                      ? Math.min(242, chart.last.y + 16)
                      : Math.max(14, chart.last.y - 10)
                  }
                  textAnchor="end"
                  fill={chart.isDrawdown ? '#BA1A1A' : '#003740'}
                  fontFamily="Source Code Pro, monospace"
                  fontWeight="600"
                  fontSize="12"
                >
                  {chart.isDrawdown
                    ? isDollar
                      ? formatSignedCurrency(chart.last.drawdownDollars, 0, settings.currency)
                      : `${chart.last.drawdownR.toFixed(1)}R`
                    : isDollar
                      ? formatSignedCurrency(metrics.netDollars, 0, settings.currency)
                      : formatSignedR(metrics.endR, 1)}
                </text>

                {/* Interactive Crosshair & Tooltip */}
                {hoveredPoint && (
                  <g>
                    <line
                      x1={hoveredPoint.x}
                      y1={chart.topY}
                      x2={hoveredPoint.x}
                      y2={chart.baseY}
                      stroke={chart.isDrawdown ? '#BA1A1A' : '#003740'}
                      strokeWidth="1"
                      strokeDasharray="2 2"
                    />
                    <circle
                      cx={hoveredPoint.x}
                      cy={hoveredPoint.y}
                      r="5"
                      fill="#FFFFFF"
                      stroke={chart.isDrawdown ? '#BA1A1A' : '#003740'}
                      strokeWidth="2"
                    />
                    {!chart.isDrawdown && (
                      <circle cx={hoveredPoint.x} cy={hoveredPoint.smaY} r="3" fill="#70787B" />
                    )}
                    <g
                      transform={`translate(${
                        hoveredPoint.x > 555 ? hoveredPoint.x - 168 : hoveredPoint.x + 12
                      }, ${Math.max(24, Math.min(182, hoveredPoint.y - 24))})`}
                    >
                      <rect
                        width="156"
                        height="52"
                        rx="2"
                        fill="#FFFFFF"
                        stroke="#C0C8CA"
                        strokeWidth="1"
                      />
                      <text
                        x="8"
                        y="16"
                        fill="#40484A"
                        fontFamily="Source Code Pro, monospace"
                        fontSize="10"
                      >
                        {hoveredPoint.tradeId} · {formatShortDate(hoveredPoint.date)} ·{' '}
                        {hoveredPoint.instrument}
                      </text>
                      <text
                        x="8"
                        y="31"
                        fill={chart.isDrawdown ? '#BA1A1A' : '#003740'}
                        fontFamily="Source Code Pro, monospace"
                        fontWeight="600"
                        fontSize="11"
                      >
                        {chart.isDrawdown
                          ? `DD: ${isDollar ? formatSignedCurrency(hoveredPoint.drawdownDollars, 0, settings.currency) : `${hoveredPoint.drawdownR.toFixed(2)}R`}`
                          : `Cum: ${formatSignedUnit(hoveredPoint.cumulativeR, hoveredPoint.cumulativeDollars, settings.displayUnit, settings.currency)}`}
                      </text>
                      <text
                        x="8"
                        y="44"
                        fill={hoveredPoint.tradeR >= 0 ? '#166534' : '#BA1A1A'}
                        fontFamily="Source Code Pro, monospace"
                        fontSize="10"
                      >
                        Trade: {formatSignedUnit(hoveredPoint.tradeR, hoveredPoint.tradeNetDollars, settings.displayUnit, settings.currency)}
                      </text>
                    </g>
                  </g>
                )}
              </svg>
            ) : (
              <div className="h-[240px] flex items-center justify-center font-body text-body-md text-light-on-surface-variant">
                No closed trades match the selected system, period, and instrument filters.
              </div>
            )}
          </div>

          <footer className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-gutter-md pt-gutter-sm border-t border-light-outline-variant">
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Max Drawdown
              </span>
              <span className="font-mono text-mono-md text-light-error tabular-nums">
                -{metrics.maxDrawdownR.toFixed(2)}R ({metrics.maxDrawdownDate})
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Time Underwater
              </span>
              <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                {metrics.maxDrawdownDurationTrades}t · {metrics.maxDrawdownDurationDays}d
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Streaks (Cur / Max)
              </span>
              <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                {currentStreakLabel} · {metrics.longestWinStreak}W / {metrics.longestLossStreak}L
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                One-Sample t-Stat
              </span>
              <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                {metrics.tStat.toFixed(2)} ({metrics.pValueLabel})
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Swap + Commission
              </span>
              <span
                className={`font-mono text-mono-md tabular-nums ${
                  metrics.totalCosts >= 0 ? 'text-success' : 'text-light-error'
                }`}
                title={`Swap: ${formatSignedCurrency(metrics.totalFinancing, 2, settings.currency)} · Commission: ${formatSignedCurrency(metrics.totalCommission, 2, settings.currency)} · Drag: ${metrics.financingDragPct.toFixed(2)}%`}
              >
                {formatSignedCurrency(metrics.totalCosts, 0, settings.currency)}
                {metrics.financingDragPct > 0 ? ` (${metrics.financingDragPct.toFixed(1)}%)` : ''}
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                MAE / MFE Capture
              </span>
              <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                {metrics.avgMaeR !== null && metrics.avgMfeR !== null
                  ? `${metrics.avgMaeR.toFixed(2)} / +${metrics.avgMfeR.toFixed(2)}R`
                  : '—'}
                {metrics.mfeCapturePct !== null ? ` (${metrics.mfeCapturePct.toFixed(0)}%)` : ''}
              </span>
            </div>
          </footer>
        </article>

        {/* Right 4 Cols: Elder Trade Grading & Risk Envelope (clickable drill-downs!) */}
        <article className="lg:col-span-4 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex flex-col gap-gutter-xs border-b border-light-outline-variant pb-gutter-md">
            <h2 className="font-title text-title-lg text-light-on-surface">
              Elder Grade &amp; Risk Envelope
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Select a grade to inspect matching trades
            </p>
          </header>

          <div className="flex flex-col gap-gutter-md flex-1">
            {gradeStats.map((g) => {
              const meta =
                g.key === 'A'
                  ? {
                      title: 'Grade A · Full Rule Alignment',
                      sub: 'Impulse + Triple Screen',
                      badgeCls: 'text-success bg-success-container',
                    }
                  : g.key === 'B'
                    ? {
                        title: 'Grade B · Minor Entry Slip',
                        sub: 'Late TTE or partial size',
                        badgeCls: 'text-light-primary bg-light-secondary-container',
                      }
                    : {
                        title: 'Grade C · Rule Breach',
                        sub: 'Counter-Impulse entry',
                        badgeCls: 'text-light-error bg-light-error-container',
                      };
              return (
                <button
                  key={g.key}
                  type="button"
                  onClick={() =>
                    onDrillToTrades({
                      grade: g.key,
                      instrument: instrumentFilter,
                    })
                  }
                  className="w-full text-left p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-gutter-xs hover:border-light-primary hover:bg-light-secondary-container/25 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-label text-label-lg text-light-on-surface">
                      {meta.title}
                    </span>
                    <span
                      className={`font-mono text-mono-sm px-gutter-sm py-gutter-xs rounded-sm tabular-nums whitespace-nowrap shrink-0 ${meta.badgeCls}`}
                    >
                      {formatSignedR(g.expectancy, 2)}
                    </span>
                  </div>
                  <p className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                    {g.count} trades · {g.winRate.toFixed(1)}% win · {meta.sub}
                  </p>
                </button>
              );
            })}

            {/* Variable Monthly Risk Cap Bar */}
            <div className="pt-gutter-sm flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  {riskEnvelope.monthLabel} Risk Cap
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                  {riskEnvelope.totalEnvelopeUsedPct.toFixed(2)}% /{' '}
                  {riskEnvelope.monthlyCapPct.toFixed(2)}%
                </span>
              </div>
              <div className="w-full h-2 bg-light-surface-container-high rounded-sm overflow-hidden">
                <div
                  className={`h-full transition-all duration-200 ${
                    riskEnvelope.compliant ? 'bg-light-primary' : 'bg-light-error'
                  }`}
                  style={{ width: `${riskEnvelope.utilizationPct}%` }}
                />
              </div>
            </div>
          </div>

          <footer className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-between gap-gutter-sm">
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {riskEnvelope.tradeCapBreaches} trade cap breaches
            </span>
            <button
              type="button"
              onClick={onOpenRiskSimulator}
              className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-xs bg-light-surface-container-lowest text-light-primary border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-colors whitespace-nowrap shrink-0"
            >
              <span className="font-label text-label-lg whitespace-nowrap">
                Simulate Risk &amp; Drawdown
              </span>
            </button>
          </footer>
        </article>
      </section>

      {/* Row 2B: R-Multiple Distribution Histogram */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface">
              R-Multiple Distribution Histogram
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
              Outcome frequency across {metrics.n} closed trades · Std Dev σ ={' '}
              {metrics.stdDevR.toFixed(2)}R · Mean μ = {formatSignedR(metrics.expectancy, 2)}
            </p>
          </div>
          <div className="flex items-center gap-gutter-md font-mono text-mono-sm">
            <span className="inline-flex items-center gap-1.5 text-light-error">
              <span className="w-3 h-2.5 bg-light-error-container border border-light-error/50 inline-block" aria-hidden="true" />
              Losses
            </span>
            <span className="inline-flex items-center gap-1.5 text-success">
              <span className="w-3 h-2.5 bg-success-container border border-success/50 inline-block" aria-hidden="true" />
              Winners
            </span>
          </div>
        </header>

        <div className="w-full overflow-x-auto">
          <div className="min-w-[640px] grid grid-cols-11 gap-2 items-end h-44 pt-6 pb-2 px-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
            {histogramBins.map((bin) => {
              const heightPct = bin.count > 0 ? Math.max(8, (bin.count / maxHistCount) * 100) : 0;
              return (
                <div
                  key={bin.label}
                  className="flex flex-col items-center justify-end h-full gap-1"
                  title={`${bin.label}: ${bin.count} trades`}
                >
                  <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                    {bin.count > 0 ? bin.count : ''}
                  </span>
                  <div className="w-full flex-1 flex items-end justify-center px-1">
                    {bin.count > 0 ? (
                      <div
                        className={`w-full rounded-t-sm border transition-all duration-150 ${
                          bin.isPositive
                            ? 'bg-success-container border-success/60'
                            : 'bg-light-error-container border-light-error/60'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    ) : (
                      <div className="w-full h-0.5 bg-light-outline-variant/60" />
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-light-on-surface-variant whitespace-nowrap tabular-nums">
                    {bin.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Row 2C: Exit Discipline & Stop Handling (clickable drill-downs!) */}
      <section
        aria-label="Exit discipline and stop handling"
        className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg"
      >
        {/* Exit Reason Classification */}
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
          <header className="flex items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-title text-title-lg text-light-on-surface">
                Exit Reason Classification
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Click any bucket to inspect matching trades
              </p>
            </div>
            <span className="font-mono text-mono-sm text-light-primary bg-light-secondary-container px-gutter-sm py-gutter-xs rounded-sm whitespace-nowrap tabular-nums">
              N = {metrics.n}
            </span>
          </header>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            {exitStats.map((item) => {
              const tone =
                item.key === 'Planned'
                  ? { label: 'text-success', val: 'text-success' }
                  : item.key === 'Signal'
                    ? { label: 'text-light-primary', val: 'text-light-on-surface' }
                    : { label: 'text-light-error', val: 'text-light-error' };
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() =>
                    onDrillToTrades({
                      exitReason: item.key,
                      instrument: instrumentFilter,
                    })
                  }
                  className="text-left p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-gutter-xs hover:border-light-primary hover:bg-light-secondary-container/25 transition-colors cursor-pointer"
                >
                  <span className={`font-label text-label-sm uppercase ${tone.label}`}>
                    {item.key}
                  </span>
                  <span className={`font-mono text-mono-lg tabular-nums ${tone.val}`}>
                    {formatSignedR(item.expectancy, 2)}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                    {item.count} trades · {item.pct.toFixed(1)}%
                  </span>
                </button>
              );
            })}
          </div>
        </article>

        {/* Stop Handling & Initial Risk Adherence */}
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
          <header className="flex items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-title text-title-lg text-light-on-surface">
                Stop Handling &amp; Risk Adherence
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Click any bucket to inspect matching trades
              </p>
            </div>
            <span className="font-mono text-mono-sm text-success bg-success-container px-gutter-sm py-gutter-xs rounded-sm whitespace-nowrap tabular-nums">
              {heldStopPct.toFixed(1)}% HELD
            </span>
          </header>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            {stopStats.map((item) => {
              const tone =
                item.key === 'Held Initial Stop'
                  ? { label: 'text-light-on-surface-variant', val: 'text-success' }
                  : item.key === 'Moved to BE'
                    ? { label: 'text-light-on-surface-variant', val: 'text-light-on-surface' }
                    : { label: 'text-light-error', val: 'text-light-error' };
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() =>
                    onDrillToTrades({
                      stopHandling: item.key,
                      instrument: instrumentFilter,
                    })
                  }
                  className="text-left p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-gutter-xs hover:border-light-primary hover:bg-light-secondary-container/25 transition-colors cursor-pointer"
                >
                  <span className={`font-label text-label-sm uppercase ${tone.label}`}>
                    {item.key}
                  </span>
                  <span className={`font-mono text-mono-lg tabular-nums ${tone.val}`}>
                    {formatSignedR(item.expectancy, 2)}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                    {item.count} trades · {item.pct.toFixed(1)}%
                  </span>
                </button>
              );
            })}
          </div>
        </article>
      </section>

      {/* Row 3: Setup Expectancy & Edge Matrix */}
      <section className="flex flex-col gap-gutter-md">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-sm">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Setup Expectancy &amp; Edge Matrix
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Granular performance attribution by Joe Ross chart formation and Alexander Elder
              screen trigger. Select any row to inspect matching trades.
            </p>
          </div>
          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums uppercase">
            Sorted by {sortKey === 'name' ? 'Taxonomy' : sortKey} ({sortDir})
          </span>
        </div>

        <div className="w-full overflow-x-auto bg-light-surface-container-lowest border border-light-outline-variant rounded-sm">
          <table className="w-full border-collapse text-left min-w-[760px]">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th scope="col" className="px-gutter-md py-gutter-sm">
                  <button
                    type="button"
                    onClick={() => handleSort('name')}
                    className="font-label text-label-sm uppercase text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
                  >
                    Setup Taxonomy {renderSortIcon('name')}
                  </button>
                </th>
                <th scope="col" className="px-gutter-md py-gutter-sm">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    System
                  </span>
                </th>
                <th scope="col" className="px-gutter-md py-gutter-sm text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('count')}
                    className="font-label text-label-sm uppercase text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
                  >
                    Sample (N) {renderSortIcon('count')}
                  </button>
                </th>
                <th scope="col" className="px-gutter-md py-gutter-sm text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('winRate')}
                    className="font-label text-label-sm uppercase text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
                  >
                    Win Rate {renderSortIcon('winRate')}
                  </button>
                </th>
                <th scope="col" className="px-gutter-md py-gutter-sm text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('profitFactor')}
                    className="font-label text-label-sm uppercase text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
                  >
                    Profit Factor {renderSortIcon('profitFactor')}
                  </button>
                </th>
                <th scope="col" className="px-gutter-md py-gutter-sm text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('expectancy')}
                    className="font-label text-label-sm uppercase text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
                  >
                    Expectancy {renderSortIcon('expectancy')}
                  </button>
                </th>
                <th scope="col" className="px-gutter-md py-gutter-sm text-right">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Modal Grade
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {setupRows.map((row) => (
                <tr
                  key={row.setupId}
                  onClick={() =>
                    onDrillToTrades({
                      setupId: row.setupId,
                      instrument: instrumentFilter,
                    })
                  }
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onDrillToTrades({
                        setupId: row.setupId,
                        instrument: instrumentFilter,
                      });
                    }
                  }}
                  className="hover:bg-light-surface-container-low focus-visible:bg-light-surface-container-low focus-visible:outline-none cursor-pointer transition-colors duration-100 ease-out"
                >
                  <td className="px-gutter-md py-gutter-md">
                    <div className="flex flex-col">
                      <span className="font-title text-title-md text-light-on-surface">
                        {row.name}
                      </span>
                      <span className="font-body text-body-md text-light-on-surface-variant">
                        {row.description}
                      </span>
                    </div>
                  </td>
                  <td className="px-gutter-md py-gutter-md">
                    <span
                      className={`font-mono text-mono-sm px-gutter-sm py-gutter-xs rounded-sm whitespace-nowrap ${
                        row.system === 'combined'
                          ? 'text-light-primary bg-light-secondary-container'
                          : 'text-light-on-surface bg-light-surface-container'
                      }`}
                    >
                      {row.systemLabel}
                    </span>
                  </td>
                  <td className="px-gutter-md py-gutter-md text-right">
                    <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                      {row.count}
                    </span>
                  </td>
                  <td className="px-gutter-md py-gutter-md text-right">
                    <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                      {row.winRate.toFixed(1)}%
                    </span>
                  </td>
                  <td className="px-gutter-md py-gutter-md text-right">
                    <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                      {row.profitFactor.toFixed(2)}
                    </span>
                  </td>
                  <td className="px-gutter-md py-gutter-md text-right">
                    <span
                      className={`font-mono text-mono-md tabular-nums ${
                        row.expectancy >= 0 ? 'text-success' : 'text-light-error'
                      }`}
                    >
                      {formatSignedR(row.expectancy, 2)}
                    </span>
                  </td>
                  <td className="px-gutter-md py-gutter-md text-right">
                    <span
                      className={`font-mono text-mono-sm px-gutter-sm py-gutter-xs rounded-sm whitespace-nowrap ${
                        row.modalGrade === 'A'
                          ? 'text-success bg-success-container'
                          : row.modalGrade === 'B'
                            ? 'text-light-primary bg-light-secondary-container'
                            : 'text-light-error bg-light-error-container'
                      }`}
                    >
                      GRADE {row.modalGrade}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Row 5: Calendar P&L Heatmap + Instrument & Day-of-Week Breakdowns */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-stretch">
        {/* Calendar P&L Heatmap */}
        <article className="lg:col-span-6 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
          <header className="flex items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface">
                Calendar P&amp;L Heatmap
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Click any active day to inspect its trades in the log
              </p>
            </div>
            <select
              value={calendarMonth}
              onChange={(e) => setCalendarMonth(e.target.value)}
              aria-label="Calendar month"
              className="px-2 py-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm text-light-on-surface cursor-pointer"
            >
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>
          </header>

          <div className="grid grid-cols-7 gap-1">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="text-center font-label text-label-sm uppercase text-light-on-surface-variant pb-1"
              >
                {wd}
              </div>
            ))}
            {calendarCells.map((cell, idx) => {
              if (!cell.inMonth) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="h-14 rounded-sm bg-light-surface-container-low/40 border border-transparent"
                  />
                );
              }
              const active = cell.count > 0;
              const isPos = cell.totalR >= 0;
              const bgCls = !active
                ? 'bg-light-surface-container-low border-light-outline-variant/50 text-light-on-surface-variant'
                : isPos
                  ? cell.totalR >= 2
                    ? 'bg-success-container border-success/60 text-on-success-container'
                    : 'bg-success-container/60 border-success/35 text-on-success-container'
                  : cell.totalR <= -2
                    ? 'bg-light-error-container border-light-error/60 text-light-on-error-container'
                    : 'bg-light-error-container/60 border-light-error/35 text-light-on-error-container';

              return (
                <button
                  key={cell.isoDate}
                  type="button"
                  disabled={!active}
                  onClick={() => active && onDrillToTrades({ date: cell.isoDate })}
                  title={
                    active
                      ? `${cell.isoDate}: ${cell.count} trade(s), ${formatSignedR(cell.totalR)}, Net ${formatSignedCurrency(cell.netDollars, 0, settings.currency)}, Swap ${formatSignedCurrency(cell.financing, 0, settings.currency)}`
                      : `${cell.isoDate}: No closed trades`
                  }
                  className={`h-14 p-1 rounded-sm border flex flex-col justify-between text-left transition-colors ${bgCls} ${
                    active ? 'hover:border-light-primary cursor-pointer' : 'cursor-default'
                  }`}
                >
                  <span className="font-mono text-mono-sm tabular-nums leading-none">
                    {cell.day}
                  </span>
                  {active && (
                    <div className="flex flex-col leading-tight">
                      <span className="font-mono text-[10px] font-semibold tabular-nums">
                        {isDollar
                          ? formatSignedCurrency(cell.netDollars, 0, settings.currency)
                          : formatSignedR(cell.totalR, 1)}
                      </span>
                      <span className="font-mono text-[9px] opacity-80 tabular-nums">
                        {cell.count}t
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </article>

        {/* Instrument & Day-of-Week Tables */}
        <div className="lg:col-span-6 flex flex-col gap-gutter-md">
          <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-sm border-b border-light-outline-variant">
              <h2 className="font-title text-title-md text-light-on-surface">
                Breakdown by Instrument
              </h2>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant">
                      Symbol
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                      N
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                      Win %
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                      Financing
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                      Comm
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                      Net
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {symbolRows.map((row) => (
                    <tr
                      key={row.instrument}
                      onClick={() => onDrillToTrades({ instrument: row.instrument })}
                      className="hover:bg-light-surface-container-low cursor-pointer transition-colors"
                    >
                      <td className="px-gutter-md py-2 font-mono text-mono-md font-semibold text-light-primary">
                        {row.instrument}
                      </td>
                      <td className="px-gutter-md py-2 text-right font-mono text-mono-sm tabular-nums">
                        {row.count}
                      </td>
                      <td className="px-gutter-md py-2 text-right font-mono text-mono-sm tabular-nums">
                        {row.winRate.toFixed(1)}%
                      </td>
                      <td
                        className={`px-gutter-md py-2 text-right font-mono text-mono-sm tabular-nums ${
                          row.financing >= 0 ? 'text-success' : 'text-light-error'
                        }`}
                      >
                        {formatSignedCurrency(row.financing, 0, settings.currency)}
                      </td>
                      <td
                        className={`px-gutter-md py-2 text-right font-mono text-mono-sm tabular-nums ${
                          row.commission >= 0 ? 'text-light-on-surface-variant' : 'text-light-error'
                        }`}
                      >
                        {formatSignedCurrency(row.commission, 0, settings.currency)}
                      </td>
                      <td
                        className={`px-gutter-md py-2 text-right font-mono text-mono-sm font-semibold tabular-nums ${
                          row.totalR >= 0 ? 'text-success' : 'text-light-error'
                        }`}
                      >
                        {formatSignedUnit(row.totalR, row.netDollars, settings.displayUnit, settings.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>

          <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-sm border-b border-light-outline-variant">
              <h2 className="font-title text-title-md text-light-on-surface">
                Breakdown by Day of Week
              </h2>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant">
                      Day
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                      N
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                      Win %
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                      Expectancy
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                      Net
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {dayRows.map((row) => (
                    <tr key={row.dayIndex} className="hover:bg-light-surface-container-low/60">
                      <td className="px-gutter-md py-2 font-mono text-mono-md text-light-on-surface">
                        {row.label}
                      </td>
                      <td className="px-gutter-md py-2 text-right font-mono text-mono-sm tabular-nums">
                        {row.count}
                      </td>
                      <td className="px-gutter-md py-2 text-right font-mono text-mono-sm tabular-nums">
                        {row.winRate.toFixed(1)}%
                      </td>
                      <td
                        className={`px-gutter-md py-2 text-right font-mono text-mono-sm tabular-nums ${
                          row.expectancy >= 0 ? 'text-success' : 'text-light-error'
                        }`}
                      >
                        {formatSignedR(row.expectancy, 2)}
                      </td>
                      <td
                        className={`px-gutter-md py-2 text-right font-mono text-mono-sm font-semibold tabular-nums ${
                          row.totalR >= 0 ? 'text-success' : 'text-light-error'
                        }`}
                      >
                        {formatSignedUnit(row.totalR, row.netDollars, settings.displayUnit, settings.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>

          <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-sm border-b border-light-outline-variant flex items-center justify-between gap-2">
              <h2 className="font-title text-title-md text-light-on-surface">
                Breakdown by Trading Session (UTC)
              </h2>
              <span className="font-mono text-[10px] text-light-on-surface-variant">
                Set Entry Time in Trade Log
              </span>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant">
                      Session
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                      N
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                      Win %
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                      Expectancy
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                      Net
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {sessionRows.map((row) => (
                    <tr
                      key={row.session}
                      onClick={() => row.count > 0 && onDrillToTrades({ session: row.session })}
                      className={
                        row.count > 0
                          ? 'hover:bg-light-surface-container-low cursor-pointer transition-colors'
                          : 'opacity-65'
                      }
                    >
                      <td className="px-gutter-md py-2">
                        <span className="font-mono text-mono-sm font-semibold text-light-primary block">
                          {row.session}
                        </span>
                        <span className="font-mono text-[10px] text-light-on-surface-variant">
                          {row.windowLabel}
                        </span>
                      </td>
                      <td className="px-gutter-md py-2 text-right font-mono text-mono-sm tabular-nums">
                        {row.count}
                      </td>
                      <td className="px-gutter-md py-2 text-right font-mono text-mono-sm tabular-nums">
                        {row.count > 0 ? `${row.winRate.toFixed(1)}%` : '—'}
                      </td>
                      <td
                        className={`px-gutter-md py-2 text-right font-mono text-mono-sm tabular-nums ${
                          row.count === 0
                            ? 'text-light-on-surface-variant'
                            : row.expectancy >= 0
                              ? 'text-success'
                              : 'text-light-error'
                        }`}
                      >
                        {row.count > 0 ? formatSignedR(row.expectancy, 2) : '—'}
                      </td>
                      <td
                        className={`px-gutter-md py-2 text-right font-mono text-mono-sm font-semibold tabular-nums ${
                          row.count === 0
                            ? 'text-light-on-surface-variant'
                            : row.totalR >= 0
                              ? 'text-success'
                              : 'text-light-error'
                        }`}
                      >
                        {row.count > 0
                          ? formatSignedUnit(row.totalR, row.netDollars, settings.displayUnit, settings.currency)
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      </section>

      {/* Row 6: MAE / MFE Exit Efficiency & Rolling Edge Stability */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-md items-stretch">
        <MaeMfeScatterCard
          trades={systemClosedTrades}
          onOpenTrade={(tradeId) => onDrillToTrades({ tradeId })}
        />

        <RollingEdgeCard
          trades={systemClosedTrades}
          onOpenTrade={(tradeId) => onDrillToTrades({ tradeId })}
        />
      </section>

      <CoachDebriefPanel
        open={coachOpen}
        periodLabel={
          periodFilter === 'all'
            ? 'All Time'
            : periodFilter === '30d'
              ? 'Trailing 30 Days'
              : periodFilter === '90d'
                ? 'Trailing 90 Days'
                : periodFilter === 'custom'
                  ? `${customFrom || 'Start'} to ${customTo || 'Today'}`
                  : periodOptions.find((p) => p.id === periodFilter)?.label || periodFilter
        }
        trades={scopedTrades}
        diaryEntries={diaryEntries}
        missedTrades={missedTrades}
        lifeIndexEntries={lifeIndex}
        dailyReviews={dailyReviews}
        weeklyReviews={weeklyReviews}
        settings={settings}
        activeSystem={activeSystem}
        onClose={() => setCoachOpen(false)}
        onOpenTrade={(tradeId) => onDrillToTrades({ tradeId })}
        onNotify={onNotify}
      />
    </div>
  );
}
