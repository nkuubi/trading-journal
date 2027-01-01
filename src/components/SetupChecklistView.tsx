import { useEffect, useMemo, useState } from 'react';
import { Check, AlertTriangle, BookOpen, Calculator, Plus, Activity } from 'lucide-react';
import {
  AccountSettings,
  ElderStrategy,
  ExitReason,
  ImpulseReading,
  InstrumentSpec,
  InstrumentSymbol,
  LifeIndexEntry,
  PriceVsValue,
  SetupId,
  StopHandling,
  TimeframeStack,
  TradeDirection,
  TradeGrade,
  TradeRecord,
  WatchlistDraft,
} from '../types';
import { SETUP_DEFINITIONS } from '../data/seedTrades';
import {
  computeRiskEnvelope,
  CURRENCY_SYMBOLS,
  estimateRolloverNights,
  getAllInstrumentSpecs,
  getInstrumentSpec,
  getTradingSession,
  INSTRUMENT_SPECS,
} from '../utils/analytics';
import {
  checkDivergence,
  checkDualImpulseVeto,
  classifyCongestionBars,
  computeFxSizing,
  computeRangeEnvelope,
  computeTradeApgar,
  ELDER_STRATEGIES,
  ELDER_STRATEGY_HINTS,
  FALSE_BREAKOUT_OPTS,
  getImpulseColorFamily,
  getLifeIndexGate,
  getStackFrames,
  IMPULSE_READINGS,
  lifeIndexToReadiness,
  PERFECTION_OPTS,
  PRICE_VS_VALUE_OPTS,
  TIMEFRAME_STACKS,
} from '../utils/tradingRules';
import { ScreenshotPanel } from './ScreenshotPanel';
import { DevilsAdvocateCard } from './DevilsAdvocateCard';
import { saveScreenshot, ScreenshotAttachment } from '../utils/screenshots';
import { supabase, uploadScreenshotToSupabase } from '../utils/supabase';

interface SetupChecklistViewProps {
  trades: TradeRecord[];
  nextTradeNumber: number;
  customInstruments?: InstrumentSpec[];
  settings: AccountSettings;
  watchlistDraft?: WatchlistDraft | null;
  onClearWatchlistDraft?: () => void;
  lifeIndexEntries?: LifeIndexEntry[];
  onAddTrade: (trade: TradeRecord) => void;
  onOpenRulebook?: () => void;
  onNotify: (msg: string) => void;
}

interface RuleItem {
  id: string;
  group: 'elder' | 'ross';
  label: string;
  detail: string;
}

const CHECKLIST_RULES: RuleItem[] = [
  {
    id: 'weekly-tide',
    group: 'elder',
    label: 'Screen 1 · Weekly MACD-H Tide Confirmed',
    detail: 'Weekly EMA-13 and MACD-Histogram slope align with intended trade direction.',
  },
  {
    id: 'daily-wave',
    group: 'elder',
    label: 'Screen 2 · Daily Oscillator / Force Index Value Zone',
    detail: 'Pullback reaches EMA-13 value zone with Force Index < 0 or Stochastic < 30 (longs).',
  },
  {
    id: 'impulse-ok',
    group: 'elder',
    label: 'Impulse System Permission Granted',
    detail: 'Bar is not prohibiting entry (never buying Red, never shorting Green).',
  },
  {
    id: 'pattern-valid',
    group: 'ross',
    label: 'Law of Charts Structure Verified',
    detail: 'Identifiable 1-2-3 High/Low, Ross Hook continuation, or congestion ledge break.',
  },
  {
    id: 'ledge-clear',
    group: 'ross',
    label: 'No Immediate Congestion Ledge Overhead',
    detail: 'Clean runway of at least 1.8R before opposing horizontal resistance or support.',
  },
  {
    id: 'tte-stop',
    group: 'ross',
    label: "Traders' Trick Entry & Structural Stop Set",
    detail: 'Resting stop-order trigger defined alongside non-negotiable protective stop.',
  },
];

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function SetupChecklistView({
  trades,
  nextTradeNumber,
  customInstruments = [],
  settings,
  watchlistDraft,
  onClearWatchlistDraft,
  lifeIndexEntries = [],
  onAddTrade,
  onOpenRulebook,
  onNotify,
}: SetupChecklistViewProps) {
  const [checkedIds, setCheckedIds] = useState<string[]>([
    'weekly-tide',
    'daily-wave',
    'impulse-ok',
    'pattern-valid',
  ]);

  const [accountEquity, setAccountEquity] = useState(settings.accountEquity);
  const [riskPercent, setRiskPercent] = useState(settings.defaultRiskPct);
  const [date, setDate] = useState<string>(() => getTodayIso());
  const [entryTime, setEntryTime] = useState<string>('13:30');
  const [instrument, setInstrument] = useState<InstrumentSymbol>('ES');
  const [direction, setDirection] = useState<TradeDirection>('LONG');
  const [setupId, setSetupId] = useState<SetupId>('triple-screen-tte');
  const [entryPrice, setEntryPrice] = useState(INSTRUMENT_SPECS.ES.defaultEntry);
  const [stopPrice, setStopPrice] = useState(
    INSTRUMENT_SPECS.ES.defaultEntry - INSTRUMENT_SPECS.ES.defaultStopDist
  );
  const [targetPrice, setTargetPrice] = useState(
    INSTRUMENT_SPECS.ES.defaultEntry + INSTRUMENT_SPECS.ES.defaultStopDist * 2.2
  );
  const [status, setStatus] = useState<'CLOSED' | 'OPEN'>('CLOSED');
  const [rMultiple, setRMultiple] = useState(1.85);
  const [exitReason, setExitReason] = useState<ExitReason>('Planned');
  const [stopHandling, setStopHandling] = useState<StopHandling>('Held Initial Stop');
  const [impulseColor, setImpulseColor] = useState<'Green' | 'Blue' | 'Red'>('Green');
  const [timeframeStack, setTimeframeStack] = useState<TimeframeStack>('Weekly / Daily / 4hr');
  const [higherImpulse, setHigherImpulse] = useState<ImpulseReading | ''>('Green');
  const [intermediateImpulse, setIntermediateImpulse] = useState<ImpulseReading | ''>('Blue after Red');

  // Elder advanced state
  const [elderStrategy, setElderStrategy] = useState<ElderStrategy>('False breakout + divergence');
  const [priceVsValue, setPriceVsValue] = useState<PriceVsValue | ''>('');
  const [falseBreakout, setFalseBreakout] = useState<string>('');
  const [perfection, setPerfection] = useState<string>('');
  const [divP1, setDivP1] = useState('');
  const [divP2, setDivP2] = useState('');
  const [divH1, setDivH1] = useState('');
  const [divH2, setDivH2] = useState('');
  const [divZeroCross, setDivZeroCross] = useState<'' | 'Yes' | 'No'>('');
  const [divClosedInside, setDivClosedInside] = useState<'' | 'Yes' | 'No'>('');
  const [divBars, setDivBars] = useState('');

  // Ross congestion / range calculator
  const [rangeBars, setRangeBars] = useState('');
  const [rangeHigh, setRangeHigh] = useState('');
  const [rangeLow, setRangeLow] = useState('');
  const [rangeK, setRangeK] = useState<0.236 | 0.146>(0.236);

  // Hybrid honesty check
  const [honestyRossAlone, setHonestyRossAlone] = useState<'' | 'Yes' | 'No'>('');
  const [honestyElderAlone, setHonestyElderAlone] = useState<'' | 'Yes' | 'No'>('');

  // Optional FX spread & leverage sizing
  const [fxSpreadPips, setFxSpreadPips] = useState('');
  const [fxLeverage, setFxLeverage] = useState('');
  const [fxCrossRate, setFxCrossRate] = useState('');

  const [nightsHeld, setNightsHeld] = useState(0);
  const [overnightFinancing, setOvernightFinancing] = useState(0);
  const [commission, setCommission] = useState(0);
  const [maeR, setMaeR] = useState<string>('');
  const [mfeR, setMfeR] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [stagedShots, setStagedShots] = useState<ScreenshotAttachment[]>([]);

  const currSym = CURRENCY_SYMBOLS[settings.currency] || '$';

  // Keep local sizing inputs synchronized when user switches accounts or updates settings
  useEffect(() => {
    setAccountEquity(settings.accountEquity);
    setRiskPercent(settings.defaultRiskPct);
  }, [settings.activeAccountId, settings.accountEquity, settings.defaultRiskPct]);

  // Apply Watchlist handoff draft
  useEffect(() => {
    if (!watchlistDraft) return;
    const upperPair = watchlistDraft.pair.toUpperCase();
    setInstrument(upperPair);
    setDirection(watchlistDraft.direction);
    setTimeframeStack(watchlistDraft.timeframeStack);
    if (watchlistDraft.higherImpulse) setHigherImpulse(watchlistDraft.higherImpulse);
    if (watchlistDraft.intermediateImpulse) {
      setIntermediateImpulse(watchlistDraft.intermediateImpulse);
      const fam = getImpulseColorFamily(watchlistDraft.intermediateImpulse);
      if (fam) setImpulseColor(fam);
    }
    if (watchlistDraft.entryPrice) setEntryPrice(watchlistDraft.entryPrice);
    if (watchlistDraft.stopPrice) setStopPrice(watchlistDraft.stopPrice);
    if (watchlistDraft.targetPrice) setTargetPrice(watchlistDraft.targetPrice);
    if (watchlistDraft.notes) setNotes(watchlistDraft.notes);
    onNotify(`Loaded ${upperPair} ${watchlistDraft.direction} draft from Watchlist.`);
    onClearWatchlistDraft?.();
  }, [watchlistDraft, onClearWatchlistDraft, onNotify]);

  const riskEnvelope = useMemo(
    () => computeRiskEnvelope(trades, settings.tradeCapPct, settings.monthlyCapPct),
    [trades, settings.tradeCapPct, settings.monthlyCapPct]
  );
  const allSpecs = useMemo(
    () => getAllInstrumentSpecs(customInstruments),
    [customInstruments]
  );
  const spec = getInstrumentSpec(instrument, customInstruments);
  const detectedSession = getTradingSession(entryTime);

  const applyInstrumentDefaults = (sym: InstrumentSymbol, dir: TradeDirection) => {
    const s = getInstrumentSpec(sym, customInstruments);
    const entry = s.defaultEntry;
    const stop =
      dir === 'LONG' ? entry - s.defaultStopDist : entry + s.defaultStopDist;
    const target =
      dir === 'LONG'
        ? entry + s.defaultStopDist * 2.2
        : entry - s.defaultStopDist * 2.2;
    setEntryPrice(Number(entry.toFixed(s.decimals)));
    setStopPrice(Number(stop.toFixed(s.decimals)));
    setTargetPrice(Number(target.toFixed(s.decimals)));
  };

  const handleInstrumentChange = (sym: InstrumentSymbol) => {
    setInstrument(sym);
    applyInstrumentDefaults(sym, direction);
  };

  const handleDirectionChange = (dir: TradeDirection) => {
    setDirection(dir);
    // Mirror stop and target cleanly around entry if switching sides
    const stopDist = Math.abs(entryPrice - stopPrice) || spec.defaultStopDist;
    const targetDist = Math.abs(targetPrice - entryPrice) || spec.defaultStopDist * 2.2;
    setStopPrice(
      Number((dir === 'LONG' ? entryPrice - stopDist : entryPrice + stopDist).toFixed(spec.decimals))
    );
    setTargetPrice(
      Number(
        (dir === 'LONG' ? entryPrice + targetDist : entryPrice - targetDist).toFixed(spec.decimals)
      )
    );
  };

  const toggleRule = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const checkedCount = checkedIds.length;
  const computedGrade: TradeGrade =
    checkedCount >= 5 ? 'A' : checkedCount >= 3 ? 'B' : 'C';

  const activeSetupDef = SETUP_DEFINITIONS[setupId];
  const [higherTfLabel, intermediateTfLabel] = getStackFrames(timeframeStack);

  const lifeEntryForDate = useMemo(
    () => lifeIndexEntries.find((e) => e.date === date) ?? null,
    [lifeIndexEntries, date]
  );

  const dualVeto = useMemo(
    () => checkDualImpulseVeto(direction, higherImpulse, intermediateImpulse, timeframeStack),
    [direction, higherImpulse, intermediateImpulse, timeframeStack]
  );

  const apgar = useMemo(
    () =>
      computeTradeApgar({
        direction,
        stack: timeframeStack,
        higherImpulse,
        intermediateImpulse,
        priceVsValue,
        falseBreakout,
        perfection,
      }),
    [direction, timeframeStack, higherImpulse, intermediateImpulse, priceVsValue, falseBreakout, perfection]
  );

  const divergenceCheck = useMemo(
    () =>
      checkDivergence({
        direction,
        isFalseBreakout: elderStrategy === 'False breakout + divergence',
        p1: divP1,
        p2: divP2,
        h1: divH1,
        h2: divH2,
        zeroCross: divZeroCross,
        closedInside: divClosedInside,
        bars: divBars,
      }),
    [direction, elderStrategy, divP1, divP2, divH1, divH2, divZeroCross, divClosedInside, divBars]
  );

  const congestionClass = useMemo(() => classifyCongestionBars(rangeBars), [rangeBars]);
  const rangeEnvelope = useMemo(
    () => computeRangeEnvelope(rangeHigh, rangeLow, rangeK),
    [rangeHigh, rangeLow, rangeK]
  );

  const hybridHonestyWarn = honestyRossAlone === 'Yes' || honestyElderAlone === 'Yes';
  const hybridHonestyPassed =
    activeSetupDef.system === 'combined' &&
    honestyRossAlone === 'No' &&
    honestyElderAlone === 'No';

  const calc = useMemo(() => {
    const invalidStop =
      (direction === 'LONG' && stopPrice >= entryPrice) ||
      (direction === 'SHORT' && stopPrice <= entryPrice);
    const invalidTarget =
      (direction === 'LONG' && targetPrice <= entryPrice) ||
      (direction === 'SHORT' && targetPrice >= entryPrice);
    const impulseConflict =
      dualVeto.blocked ||
      (direction === 'LONG' && impulseColor === 'Red') ||
      (direction === 'SHORT' && impulseColor === 'Green');

    const stopDist = Math.abs(entryPrice - stopPrice);
    const targetDist = Math.abs(targetPrice - entryPrice);
    const dollarRiskPerUnit = stopDist * spec.pointValue;
    const plannedRR = stopDist > 0 ? targetDist / stopDist : 0;
    const riskDollars = (accountEquity * riskPercent) / 100;
    const recommendedUnits =
      dollarRiskPerUnit > 0 ? Math.floor(riskDollars / dollarRiskPerUnit) : 0;
    const actualRiskDollars = recommendedUnits * dollarRiskPerUnit;
    const exceedsTradeCap = riskPercent > settings.tradeCapPct;
    const projectedMonthly =
      riskEnvelope.totalEnvelopeUsedPct + (status === 'OPEN' ? riskPercent : 0);
    const exceedsMonthlyCap = projectedMonthly > riskEnvelope.monthlyCapPct;
    const oneUnitExceedsBudget = dollarRiskPerUnit > riskDollars && dollarRiskPerUnit > 0;

    return {
      invalidStop,
      invalidTarget,
      impulseConflict,
      stopDist,
      dollarRiskPerUnit,
      plannedRR,
      riskDollars,
      actualRiskDollars,
      recommendedUnits,
      exceedsTradeCap,
      projectedMonthly,
      exceedsMonthlyCap,
      oneUnitExceedsBudget,
    };
  }, [
    accountEquity,
    riskPercent,
    entryPrice,
    stopPrice,
    targetPrice,
    direction,
    impulseColor,
    dualVeto.blocked,
    status,
    riskEnvelope,
    spec.pointValue,
    settings.tradeCapPct,
  ]);

  const fxSizing = useMemo(() => {
    const spread = parseFloat(fxSpreadPips);
    const lev = parseFloat(fxLeverage);
    const cross = parseFloat(fxCrossRate);
    return computeFxSizing({
      pair: instrument,
      entryPrice,
      stopPrice,
      riskDollars: calc.riskDollars,
      spreadPips: Number.isFinite(spread) ? spread : 0,
      leverage: Number.isFinite(lev) ? lev : 0,
      crossRate: Number.isFinite(cross) ? cross : undefined,
    });
  }, [instrument, entryPrice, stopPrice, calc.riskDollars, fxSpreadPips, fxLeverage, fxCrossRate]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (calc.invalidStop || calc.invalidTarget) {
      onNotify(
        `Fix ${calc.invalidStop ? 'stop loss' : 'target'} placement for a ${direction} trade before saving.`
      );
      return;
    }

    const nextNum = nextTradeNumber;
    const def = SETUP_DEFINITIONS[setupId];
    const computedExit =
      status === 'OPEN'
        ? entryPrice
        : Number(
            (direction === 'LONG'
              ? entryPrice + calc.stopDist * rMultiple
              : entryPrice - calc.stopDist * rMultiple
            ).toFixed(spec.decimals)
          );

    const newTrade: TradeRecord = {
      id: `T-${String(nextNum).padStart(3, '0')}`,
      tradeNumber: nextNum,
      accountId: settings.activeAccountId,
      date,
      entryTime: entryTime.trim() || undefined,
      instrument,
      direction,
      system: def.system,
      setupId,
      entryPrice,
      stopPrice,
      exitPrice: computedExit,
      targetPrice,
      positionSize: Math.max(1, calc.recommendedUnits),
      riskPercent: Number(riskPercent.toFixed(2)),
      plannedRR: Number(calc.plannedRR.toFixed(2)),
      rMultiple: status === 'OPEN' ? 0 : Number(rMultiple.toFixed(2)),
      grade: computedGrade,
      exitReason,
      stopHandling,
      status,
      impulseColor,
      weeklyTrend: direction === 'LONG' ? 'Bullish' : 'Bearish',
      notes:
        notes.trim() ||
        `Pre-trade checklist verified (${checkedCount}/6 rules aligned). Grade ${computedGrade} execution.`,
      checklistScore: `${checkedCount} / 6`,
      nightsHeld: Math.max(0, Math.round(nightsHeld)),
      overnightFinancing: Number(overnightFinancing.toFixed(2)),
      commission: Number(commission.toFixed(2)),
      maeR: maeR.trim() === '' ? undefined : Number(parseFloat(maeR).toFixed(2)),
      mfeR: mfeR.trim() === '' ? undefined : Number(parseFloat(mfeR).toFixed(2)),
      screenshotCount: stagedShots.length > 0 ? stagedShots.length : undefined,
      timeframeStack,
      elderStrategy:
        def.system === 'elder' || def.system === 'combined' ? elderStrategy : undefined,
      apgarScore:
        (def.system === 'elder' || def.system === 'combined') &&
        elderStrategy === 'False breakout + divergence' &&
        !apgar.incomplete
          ? apgar.score
          : undefined,
      lifeIndexTotal: lifeEntryForDate ? lifeEntryForDate.total : undefined,
      readinessScore: lifeEntryForDate
        ? lifeIndexToReadiness(lifeEntryForDate.total)
        : undefined,
      hybridHonestyPassed:
        def.system === 'combined' &&
        honestyRossAlone !== '' &&
        honestyElderAlone !== ''
          ? hybridHonestyPassed
          : undefined,
      updatedAt: new Date().toISOString(),
    };

    onAddTrade(newTrade);

    if (stagedShots.length > 0) {
      const targetOwner = `trade:${newTrade.id}`;
      const toSave = stagedShots.map((s) => ({ ...s, ownerKey: targetOwner }));
      void (async () => {
        let uid: string | null = null;
        if (supabase) {
          const { data } = await supabase.auth.getSession();
          uid = data.session?.user?.id ?? null;
        }
        for (const shot of toSave) {
          await saveScreenshot(shot);
          if (uid) void uploadScreenshotToSupabase(uid, shot);
        }
      })();
      setStagedShots([]);
    }

    setNotes('');
    setNightsHeld(0);
    setOvernightFinancing(0);
    setCommission(0);
    setMaeR('');
    setMfeR('');
    onNotify(
      `Logged ${newTrade.id} (${newTrade.instrument} ${newTrade.direction} · ${newTrade.positionSize} ${spec.unitLabel}, Grade ${newTrade.grade}).`
    );
  };

  const priceStep = spec.decimals === 4 ? '0.0001' : '0.01';

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md pb-gutter-lg border-b border-light-outline-variant">
        <div className="flex flex-col gap-gutter-xs max-w-2xl">
          <div className="flex items-center gap-gutter-sm">
            <span className="font-mono text-mono-sm uppercase text-light-primary tracking-wider">
              PRE-TRADE GATEWAY · ELDER 2% / 6%
            </span>
          </div>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance">
            Setup Checklist &amp; Trade Ticket
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Verify Triple Screen and Law of Charts alignment, compute contract-adjusted sizing
            using real point multipliers, and log positions straight into the ledger.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          {onOpenRulebook && (
            <button
              type="button"
              onClick={onOpenRulebook}
              className="inline-flex items-center gap-1.5 px-gutter-sm py-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-sm uppercase text-light-on-surface hover:border-light-primary hover:text-light-primary"
            >
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              Rulebook
            </button>
          )}
          <div
            className={`px-gutter-md py-gutter-sm border rounded-sm font-mono text-mono-md tabular-nums whitespace-nowrap ${
              computedGrade === 'A'
                ? 'bg-success-container text-success border-success/30'
                : computedGrade === 'B'
                  ? 'bg-light-secondary-container text-light-primary border-light-primary/20'
                  : 'bg-light-error-container text-light-error border-light-error/30'
            }`}
          >
            AUTO-GRADE {computedGrade} · {checkedCount}/6 RULES
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Left 6 Cols: Methodological Checklist */}
        <section className="lg:col-span-6 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs border-b border-light-outline-variant pb-gutter-md">
            <h2 className="font-title text-title-lg text-light-on-surface">
              Alignment Verification Matrix
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Toggle each methodological condition satisfied before committing capital.
            </p>
          </div>

          {/* Alexander Elder Group */}
          <div className="flex flex-col gap-gutter-sm">
            <span className="font-label text-label-sm uppercase text-light-primary">
              Alexander Elder · Triple Screen &amp; Impulse
            </span>
            {CHECKLIST_RULES.filter((r) => r.group === 'elder').map((rule) => {
              const checked = checkedIds.includes(rule.id);
              return (
                <button
                  key={rule.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggleRule(rule.id)}
                  className={`w-full text-left p-gutter-md border rounded-sm flex items-start gap-gutter-sm transition-colors ${
                    checked
                      ? 'bg-light-secondary-container/45 border-light-primary/40'
                      : 'bg-light-surface-container-low border-light-outline-variant hover:border-light-outline'
                  }`}
                >
                  <span
                    className={`mt-0.5 w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 ${
                      checked
                        ? 'bg-light-primary border-light-primary text-light-on-primary'
                        : 'bg-light-surface-container-lowest border-light-outline'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" aria-hidden="true" />}
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-label text-label-lg text-light-on-surface">
                      {rule.label}
                    </span>
                    <span className="font-body text-body-md text-light-on-surface-variant">
                      {rule.detail}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Joe Ross Group */}
          <div className="flex flex-col gap-gutter-sm">
            <span className="font-label text-label-sm uppercase text-light-primary">
              Joe Ross · Law of Charts &amp; TTE
            </span>
            {CHECKLIST_RULES.filter((r) => r.group === 'ross').map((rule) => {
              const checked = checkedIds.includes(rule.id);
              return (
                <button
                  key={rule.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggleRule(rule.id)}
                  className={`w-full text-left p-gutter-md border rounded-sm flex items-start gap-gutter-sm transition-colors ${
                    checked
                      ? 'bg-light-secondary-container/45 border-light-primary/40'
                      : 'bg-light-surface-container-low border-light-outline-variant hover:border-light-outline'
                  }`}
                >
                  <span
                    className={`mt-0.5 w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 ${
                      checked
                        ? 'bg-light-primary border-light-primary text-light-on-primary'
                        : 'bg-light-surface-container-lowest border-light-outline'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" aria-hidden="true" />}
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-label text-label-lg text-light-on-surface">
                      {rule.label}
                    </span>
                    <span className="font-body text-body-md text-light-on-surface-variant">
                      {rule.detail}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-gutter-sm border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm font-mono text-mono-sm text-light-on-surface-variant">
            <span>5–6 Rules = Grade A</span>
            <span>3–4 Rules = Grade B</span>
            <span>0–2 Rules = Grade C</span>
          </div>

          {/* Pre-Trade Life Index Readiness Gate */}
          <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Activity className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                  Life Index Gate ({date})
                </span>
                {lifeEntryForDate ? (
                  <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                    {lifeEntryForDate.total}/40 · Readiness{' '}
                    {lifeIndexToReadiness(lifeEntryForDate.total)}/10
                  </span>
                ) : (
                  <span className="font-body text-xs text-light-on-surface-variant">
                    Not logged for this date (Elder Diary → Life Index)
                  </span>
                )}
              </div>
            </div>
            {lifeEntryForDate && (() => {
              const gate = getLifeIndexGate(lifeEntryForDate.total);
              return (
                <span
                  className={`px-2 py-0.5 border rounded-sm font-mono text-[11px] font-semibold shrink-0 ${
                    gate.tone === 'success'
                      ? 'bg-success-container text-success border-success/30'
                      : gate.tone === 'primary'
                        ? 'bg-light-secondary-container text-light-primary border-light-primary/30'
                        : gate.tone === 'warning'
                          ? 'bg-warning-container text-warning border-warning/30'
                          : 'bg-light-error-container text-light-error border-light-error/30'
                  }`}
                >
                  {gate.shortLabel}
                </span>
              );
            })()}
          </div>

          {/* Dual-Chart Timeframe Stack & Impulse Censorship */}
          <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-sm">
            <span className="font-label text-label-sm uppercase text-light-primary">
              Dual-Chart Timeframe Stack &amp; Impulse Veto
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="flex flex-col gap-1">
                <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                  Stack
                </span>
                <select
                  value={timeframeStack}
                  onChange={(e) => setTimeframeStack(e.target.value as TimeframeStack)}
                  className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                >
                  {TIMEFRAME_STACKS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                  {higherTfLabel} Impulse
                </span>
                <select
                  value={higherImpulse}
                  onChange={(e) => setHigherImpulse(e.target.value as ImpulseReading | '')}
                  className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                >
                  <option value="">Not set</option>
                  {IMPULSE_READINGS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                  {intermediateTfLabel} Impulse
                </span>
                <select
                  value={intermediateImpulse}
                  onChange={(e) => {
                    const val = e.target.value as ImpulseReading | '';
                    setIntermediateImpulse(val);
                    const fam = getImpulseColorFamily(val);
                    if (fam) setImpulseColor(fam);
                  }}
                  className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                >
                  <option value="">Not set</option>
                  {IMPULSE_READINGS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {dualVeto.blocked && (
              <div className="p-2 bg-light-error-container border border-light-error rounded-sm flex items-start gap-2 text-light-on-error-container">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="font-body text-xs">
                  Dual-chart Impulse veto: {direction} blocked because {dualVeto.reason}.
                </span>
              </div>
            )}
          </div>

          {/* Advanced Setup Intelligence (Elder Apgar, Divergence, Ross Range, Hybrid Check) */}
          <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-md">
            <span className="font-label text-label-sm uppercase text-light-primary">
              Setup Intelligence ({activeSetupDef.systemLabel})
            </span>

            {/* Elder Strategy / Trade Apgar / Divergence */}
            {(activeSetupDef.system === 'elder' || activeSetupDef.system === 'combined') && (
              <div className="flex flex-col gap-gutter-sm p-gutter-sm bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                      Elder Strategy
                    </span>
                    <select
                      value={elderStrategy}
                      onChange={(e) => setElderStrategy(e.target.value as ElderStrategy)}
                      className="px-2 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                    >
                      {ELDER_STRATEGIES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                      {intermediateTfLabel} Price vs Value
                    </span>
                    <select
                      value={priceVsValue}
                      onChange={(e) => setPriceVsValue(e.target.value as PriceVsValue | '')}
                      className="px-2 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                    >
                      <option value="">Not set</option>
                      {PRICE_VS_VALUE_OPTS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="font-body text-[11px] text-light-on-surface-variant">
                  {ELDER_STRATEGY_HINTS[elderStrategy]}
                </p>

                {elderStrategy === 'False breakout + divergence' && (
                  <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                          False Breakout
                        </span>
                        <select
                          value={falseBreakout}
                          onChange={(e) => setFalseBreakout(e.target.value)}
                          className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px]"
                        >
                          <option value="">Not set</option>
                          {FALSE_BREAKOUT_OPTS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                          Perfection
                        </span>
                        <select
                          value={perfection}
                          onChange={(e) => setPerfection(e.target.value)}
                          className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px]"
                        >
                          <option value="">Not set</option>
                          {PERFECTION_OPTS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="font-label text-[11px] uppercase text-light-on-surface">
                        Elder Trade Apgar
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-sm font-mono text-[11px] font-semibold tabular-nums ${
                          apgar.pass
                            ? 'bg-success-container text-success'
                            : apgar.incomplete
                              ? 'bg-light-surface-container-high text-light-on-surface-variant'
                              : 'bg-light-error-container text-light-error'
                        }`}
                      >
                        {apgar.score}/10 · {apgar.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-1 font-mono text-[11px]">
                      {apgar.rows.map((r) => (
                        <div
                          key={r.label}
                          className="flex items-center justify-between px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-sm tabular-nums"
                        >
                          <span className="text-light-on-surface-variant">{r.label}</span>
                          <span
                            className={
                              r.pts === 0
                                ? 'text-light-error font-semibold'
                                : r.pts === 2
                                  ? 'text-success font-semibold'
                                  : 'text-light-on-surface'
                            }
                          >
                            {r.pts === null ? '—' : `${r.pts} pts`} ({r.note})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(elderStrategy === 'False breakout + divergence' ||
                  elderStrategy === 'Fade an extreme') && (
                  <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-[11px] uppercase text-light-on-surface">
                        Divergence Validator
                      </span>
                      {divergenceCheck.anyFilled && (
                        <span
                          className={`px-2 py-0.5 rounded-sm font-mono text-[10px] font-semibold ${
                            divergenceCheck.valid
                              ? 'bg-success-container text-success'
                              : 'bg-warning-container text-warning'
                          }`}
                        >
                          {divergenceCheck.valid ? 'VALID DIVERGENCE' : 'CHECK CRITERIA'}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="P1"
                        value={divP1}
                        onChange={(e) => setDivP1(e.target.value)}
                        className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] tabular-nums"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="P2"
                        value={divP2}
                        onChange={(e) => setDivP2(e.target.value)}
                        className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] tabular-nums"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="H1"
                        value={divH1}
                        onChange={(e) => setDivH1(e.target.value)}
                        className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] tabular-nums"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="H2"
                        value={divH2}
                        onChange={(e) => setDivH2(e.target.value)}
                        className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] tabular-nums"
                      />
                      <input
                        type="number"
                        placeholder="Bars"
                        value={divBars}
                        onChange={(e) => setDivBars(e.target.value)}
                        className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] tabular-nums"
                      />
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px] font-mono">
                      <label className="inline-flex items-center gap-1">
                        <span className="text-light-on-surface-variant">Zero cross:</span>
                        <select
                          value={divZeroCross}
                          onChange={(e) => setDivZeroCross(e.target.value as '' | 'Yes' | 'No')}
                          className="px-1.5 py-0.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm"
                        >
                          <option value="">—</option>
                          <option value="Yes">Yes</option>
                          <option value="No">No</option>
                        </select>
                      </label>
                      {elderStrategy === 'False breakout + divergence' && (
                        <label className="inline-flex items-center gap-1">
                          <span className="text-light-on-surface-variant">Closed inside:</span>
                          <select
                            value={divClosedInside}
                            onChange={(e) =>
                              setDivClosedInside(e.target.value as '' | 'Yes' | 'No')
                            }
                            className="px-1.5 py-0.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm"
                          >
                            <option value="">—</option>
                            <option value="Yes">Yes</option>
                            <option value="No">No</option>
                          </select>
                        </label>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-0.5 font-body text-[11px]">
                      {[...divergenceCheck.mandatory, ...divergenceCheck.quality].map((item) => (
                        <span
                          key={item.label}
                          className={
                            item.ok === true
                              ? 'text-success'
                              : item.ok === false
                                ? 'text-light-error'
                                : 'text-light-on-surface-variant'
                          }
                        >
                          {item.ok === true ? '✓' : item.ok === false ? '✕' : '·'} {item.label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Ross Congestion / Range Envelope Calculator */}
            {(activeSetupDef.system === 'ross' || activeSetupDef.system === 'combined') && (
              <div className="flex flex-col gap-2 p-gutter-sm bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-[11px] uppercase text-light-on-surface">
                    Ross Congestion &amp; Range Envelope
                  </span>
                  {congestionClass && (
                    <span className="font-mono text-[10px] text-light-primary">
                      {congestionClass}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <input
                    type="number"
                    placeholder="Bars"
                    value={rangeBars}
                    onChange={(e) => setRangeBars(e.target.value)}
                    className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] tabular-nums"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Range High"
                    value={rangeHigh}
                    onChange={(e) => setRangeHigh(e.target.value)}
                    className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] tabular-nums"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Range Low"
                    value={rangeLow}
                    onChange={(e) => setRangeLow(e.target.value)}
                    className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] tabular-nums"
                  />
                  <select
                    value={rangeK}
                    onChange={(e) => setRangeK(Number(e.target.value) === 0.146 ? 0.146 : 0.236)}
                    className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px]"
                  >
                    <option value={0.236}>0.236 env</option>
                    <option value={0.146}>0.146 env</option>
                  </select>
                </div>
                {rangeEnvelope && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 font-mono text-[11px] tabular-nums pt-1">
                    <div className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-sm">
                      <span className="text-light-on-surface-variant block text-[10px]">Break Up</span>
                      {rangeEnvelope.breakUp.toFixed(spec.decimals)}
                    </div>
                    <div className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-sm">
                      <span className="text-light-on-surface-variant block text-[10px]">Break Down</span>
                      {rangeEnvelope.breakDown.toFixed(spec.decimals)}
                    </div>
                    <div className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-sm">
                      <span className="text-light-on-surface-variant block text-[10px]">Midpoint</span>
                      {rangeEnvelope.mid.toFixed(spec.decimals)}
                    </div>
                    <div className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-sm">
                      <span className="text-light-on-surface-variant block text-[10px]">Bounce Zone</span>
                      {rangeEnvelope.innerLow.toFixed(spec.decimals)} – {rangeEnvelope.innerHigh.toFixed(spec.decimals)}
                    </div>
                    <div className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-sm">
                      <span className="text-light-on-surface-variant block text-[10px]">Ledge +100%</span>
                      {rangeEnvelope.ledgeUp.toFixed(spec.decimals)}
                    </div>
                    <div className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-sm">
                      <span className="text-light-on-surface-variant block text-[10px]">Ledge -100%</span>
                      {rangeEnvelope.ledgeDown.toFixed(spec.decimals)}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Hybrid Honesty Check */}
            {activeSetupDef.system === 'combined' && (
              <div className="flex flex-col gap-2 p-gutter-sm bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                <span className="font-label text-[11px] uppercase text-light-on-surface">
                  Hybrid Honesty Check
                </span>
                <div className="flex flex-col gap-1.5 text-xs font-body">
                  <div className="flex items-center justify-between gap-2">
                    <span>Would Joe Ross alone take this exact entry?</span>
                    <div className="inline-flex gap-1 shrink-0">
                      {(['Yes', 'No'] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setHonestyRossAlone(v)}
                          className={`px-2 py-0.5 rounded-sm border font-mono text-[11px] ${
                            honestyRossAlone === v
                              ? 'bg-light-primary text-light-on-primary border-light-primary'
                              : 'bg-light-surface-container-lowest border-light-outline-variant'
                          }`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Would Alexander Elder alone take this exact entry?</span>
                    <div className="inline-flex gap-1 shrink-0">
                      {(['Yes', 'No'] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setHonestyElderAlone(v)}
                          className={`px-2 py-0.5 rounded-sm border font-mono text-[11px] ${
                            honestyElderAlone === v
                              ? 'bg-light-primary text-light-on-primary border-light-primary'
                              : 'bg-light-surface-container-lowest border-light-outline-variant'
                          }`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                {hybridHonestyWarn && (
                  <p className="font-body text-[11px] text-warning">
                    Consider logging this under the pure single-system setup instead of Combined.
                  </p>
                )}
                {hybridHonestyPassed && (
                  <p className="font-body text-[11px] text-success">
                    Confirmed true hybrid setup — neither standalone system would trigger alone.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right 6 Cols: Position Sizer & Live Trade Entry Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-6 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md"
        >
          <div className="flex items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-title text-title-lg text-light-on-surface">
                Position Sizer &amp; Ledger Entry
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {spec.name} · Multiplier {currSym}{spec.pointValue.toLocaleString()}/pt ({spec.assetClass})
              </p>
            </div>
            <Calculator className="w-5 h-5 text-light-primary shrink-0" aria-hidden="true" />
          </div>

          {/* Risk Guard Output Strip */}
          <div className="grid grid-cols-3 gap-gutter-sm p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm">
            <div>
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                Risk Budget
              </span>
              <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
                {currSym}{Math.round(calc.riskDollars).toLocaleString()}
              </span>
              <span className="font-mono text-[11px] text-light-on-surface-variant block tabular-nums">
                {currSym}{Math.round(calc.dollarRiskPerUnit).toLocaleString()}/unit
              </span>
            </div>
            <div>
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                Planned R:R
              </span>
              <span className="font-mono text-mono-lg text-light-primary tabular-nums">
                {calc.invalidStop || calc.invalidTarget ? '—' : `${calc.plannedRR.toFixed(2)}:1`}
              </span>
              <span className="font-mono text-[11px] text-light-on-surface-variant block tabular-nums">
                {calc.stopDist.toFixed(spec.decimals)} pt stop
              </span>
            </div>
            <div>
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                Max {spec.unitLabel}
              </span>
              <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
                {calc.invalidStop ? 0 : calc.recommendedUnits}
              </span>
              <span className="font-mono text-[11px] text-light-on-surface-variant block tabular-nums">
                {currSym}{Math.round(calc.actualRiskDollars).toLocaleString()} actual
              </span>
            </div>
          </div>

          {/* Validation & Risk Alerts */}
          {(calc.invalidStop ||
            calc.invalidTarget ||
            calc.exceedsTradeCap ||
            calc.exceedsMonthlyCap ||
            calc.oneUnitExceedsBudget ||
            calc.impulseConflict) && (
            <div className="flex flex-col gap-2">
              {calc.invalidStop && (
                <div className="p-gutter-sm bg-light-error-container border border-light-error rounded-sm flex items-start gap-2 text-light-on-error-container">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="font-body text-body-md">
                    Invalid stop price: for a {direction} trade, the protective stop must sit{' '}
                    {direction === 'LONG' ? 'below' : 'above'} entry ({entryPrice}).
                  </span>
                </div>
              )}
              {calc.invalidTarget && (
                <div className="p-gutter-sm bg-light-error-container border border-light-error rounded-sm flex items-start gap-2 text-light-on-error-container">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="font-body text-body-md">
                    Invalid target price: for a {direction} trade, the target must sit{' '}
                    {direction === 'LONG' ? 'above' : 'below'} entry ({entryPrice}).
                  </span>
                </div>
              )}
              {calc.exceedsTradeCap && (
                <div className="p-gutter-sm bg-light-error-container border border-light-error rounded-sm flex items-start gap-2 text-light-on-error-container">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="font-body text-body-md">
                    Position exceeds your {settings.tradeCapPct.toFixed(2)}% single-trade risk cap.
                  </span>
                </div>
              )}
              {calc.exceedsMonthlyCap && (
                <div className="p-gutter-sm bg-light-error-container border border-light-error rounded-sm flex items-start gap-2 text-light-on-error-container">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="font-body text-body-md">
                    Opening this trade projects {calc.projectedMonthly.toFixed(2)}% envelope usage
                    (exceeds {riskEnvelope.monthlyCapPct.toFixed(2)}% monthly cap).
                  </span>
                </div>
              )}
              {calc.oneUnitExceedsBudget && !calc.invalidStop && (
                <div className="p-gutter-sm bg-warning-container border border-warning/40 rounded-sm flex items-start gap-2 text-on-warning-container">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="font-body text-body-md">
                    1 {spec.symbol} contract risks {currSym}{Math.round(calc.dollarRiskPerUnit).toLocaleString()},
                    which exceeds your {currSym}{Math.round(calc.riskDollars).toLocaleString()} risk budget.
                    Tighten the stop or trade a smaller contract.
                  </span>
                </div>
              )}
              {calc.impulseConflict && (
                <div className="p-gutter-sm bg-warning-container border border-warning/40 rounded-sm flex items-start gap-2 text-on-warning-container">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="font-body text-body-md">
                    Elder Impulse warning: {direction === 'LONG' ? 'buying' : 'shorting'} on a{' '}
                    {impulseColor} bar violates the Impulse censorship rule.
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Account Equity ({currSym})
              </span>
              <input
                type="number"
                min="1000"
                step="500"
                value={accountEquity}
                onChange={(e) => setAccountEquity(Number(e.target.value) || 0)}
                className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Risk Per Trade (%)
              </span>
              <input
                type="number"
                min="0.1"
                max="5"
                step="0.05"
                value={riskPercent}
                onChange={(e) => setRiskPercent(Number(e.target.value) || 0)}
                className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Trade Date
              </span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
              />
            </label>

            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Time (UTC · {detectedSession ?? '—'})
                </span>
                <input
                  type="time"
                  value={entryTime}
                  onChange={(e) => setEntryTime(e.target.value)}
                  className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Symbol
                </span>
                <select
                  value={allSpecs.some((s) => s.symbol === instrument) ? instrument : '__custom__'}
                  onChange={(e) => {
                    if (e.target.value !== '__custom__') {
                      handleInstrumentChange(e.target.value as InstrumentSymbol);
                    }
                  }}
                  className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md"
                >
                  {allSpecs.map((s) => (
                    <option key={s.symbol} value={s.symbol}>
                      {s.symbol}
                    </option>
                  ))}
                  {!allSpecs.some((s) => s.symbol === instrument) && (
                    <option value="__custom__">{instrument}</option>
                  )}
                </select>
              </label>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Side
              </span>
              <select
                value={direction}
                onChange={(e) => handleDirectionChange(e.target.value as TradeDirection)}
                className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md"
              >
                <option value="LONG">LONG</option>
                <option value="SHORT">SHORT</option>
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Setup Taxonomy
            </span>
            <select
              value={setupId}
              onChange={(e) => setSetupId(e.target.value as SetupId)}
              className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
            >
              {(Object.keys(SETUP_DEFINITIONS) as SetupId[]).map((id) => (
                <option key={id} value={id}>
                  {SETUP_DEFINITIONS[id].name} ({SETUP_DEFINITIONS[id].systemLabel})
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-3 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Entry
              </span>
              <input
                type="number"
                step={priceStep}
                value={entryPrice}
                onChange={(e) => setEntryPrice(Number(e.target.value) || 0)}
                className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Stop
              </span>
              <input
                type="number"
                step={priceStep}
                value={stopPrice}
                onChange={(e) => setStopPrice(Number(e.target.value) || 0)}
                className={`px-3 py-2 bg-light-surface-container-low border rounded-sm font-mono text-mono-md tabular-nums ${
                  calc.invalidStop ? 'border-light-error' : 'border-light-outline-variant'
                }`}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Target
              </span>
              <input
                type="number"
                step={priceStep}
                value={targetPrice}
                onChange={(e) => setTargetPrice(Number(e.target.value) || 0)}
                className={`px-3 py-2 bg-light-surface-container-low border rounded-sm font-mono text-mono-md tabular-nums ${
                  calc.invalidTarget ? 'border-light-error' : 'border-light-outline-variant'
                }`}
              />
            </label>
          </div>

          {/* Optional FX Spread-Adjusted Leverage & Margin Sizing */}
          {fxSizing.isFx && (
            <div className="p-gutter-sm bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-[11px] uppercase text-light-primary">
                  FX Spread-Adjusted Pip &amp; Margin Sizing ({instrument})
                </span>
                <span className="font-mono text-[10px] text-light-on-surface-variant tabular-nums">
                  {fxSizing.note}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-0.5">
                  <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                    Spread (pips)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={fxSpreadPips}
                    onChange={(e) => setFxSpreadPips(e.target.value)}
                    placeholder="1.2"
                    className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                    Leverage (:1)
                  </span>
                  <input
                    type="number"
                    step="10"
                    min="1"
                    value={fxLeverage}
                    onChange={(e) => setFxLeverage(e.target.value)}
                    placeholder="400"
                    className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                    1 USD = {fxSizing.quote}
                  </span>
                  <input
                    type="number"
                    step="0.0001"
                    value={fxCrossRate}
                    onChange={(e) => setFxCrossRate(e.target.value)}
                    placeholder="Cross rate"
                    disabled={fxSizing.base === 'USD' || fxSizing.quote === 'USD'}
                    className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-[11px] tabular-nums disabled:opacity-45"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-light-on-surface tabular-nums pt-0.5">
                <span>
                  Stop: {fxSizing.stopPips.toFixed(1)}p (eff. {fxSizing.effectivePips.toFixed(1)}p)
                </span>
                {fxSizing.units !== null && (
                  <>
                    <span>
                      Size: {fxSizing.units.toLocaleString()} units (
                      {(fxSizing.units / 100000).toFixed(2)} std /{' '}
                      {(fxSizing.units / 10000).toFixed(1)} mini /{' '}
                      {(fxSizing.units / 1000).toFixed(0)} micro)
                    </span>
                  </>
                )}
                {fxSizing.notionalUsd !== null && (
                  <span>Notional: ${Math.round(fxSizing.notionalUsd).toLocaleString()}</span>
                )}
                {fxSizing.marginUsd !== null && (
                  <span className="text-light-primary font-semibold">
                    Est. Margin: ${Math.round(fxSizing.marginUsd).toLocaleString()}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Status
              </span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'CLOSED' | 'OPEN')}
                className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
              >
                <option value="CLOSED">Closed</option>
                <option value="OPEN">Open</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Impulse
              </span>
              <select
                value={impulseColor}
                onChange={(e) =>
                  setImpulseColor(e.target.value as 'Green' | 'Blue' | 'Red')
                }
                className="px-2.5 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
              >
                <option value="Green">Green</option>
                <option value="Blue">Blue</option>
                <option value="Red">Red</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 col-span-2">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                Realized R {status === 'OPEN' ? '(open)' : ''}
              </span>
              <input
                type="number"
                step="0.05"
                disabled={status === 'OPEN'}
                value={rMultiple}
                onChange={(e) => setRMultiple(Number(e.target.value) || 0)}
                className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums disabled:opacity-50"
              />
            </label>
          </div>

          {status === 'CLOSED' && (
            <div className="grid grid-cols-2 gap-gutter-md">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Exit Reason
                </span>
                <select
                  value={exitReason}
                  onChange={(e) => setExitReason(e.target.value as ExitReason)}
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
                  value={stopHandling}
                  onChange={(e) => setStopHandling(e.target.value as StopHandling)}
                  className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                >
                  <option value="Held Initial Stop">Held Initial Stop</option>
                  <option value="Moved to BE">Moved to BE</option>
                  <option value="Widened / Cut">Widened / Cut</option>
                </select>
              </label>
            </div>
          )}

          <div className="flex flex-col gap-gutter-sm p-gutter-sm bg-light-surface-container-low border border-light-outline-variant rounded-sm">
            <div className="grid grid-cols-3 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Nights Held
                </span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={nightsHeld}
                  onChange={(e) => setNightsHeld(Math.max(0, parseInt(e.target.value, 10) || 0))}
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
                  value={overnightFinancing}
                  onChange={(e) => setOvernightFinancing(parseFloat(e.target.value) || 0)}
                  placeholder="-8.40"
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
                  value={commission}
                  onChange={(e) => setCommission(parseFloat(e.target.value) || 0)}
                  placeholder="-4.50"
                  className="px-2.5 py-2 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
                />
              </label>
            </div>
            {(() => {
              const roll = estimateRolloverNights(date, nightsHeld);
              if (roll.nightsHeld === 0) return null;
              return (
                <p className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                  {settings.brokerName} rollover estimate: {roll.nightsHeld} night
                  {roll.nightsHeld === 1 ? '' : 's'}
                  {roll.wednesdays > 0
                    ? ` · includes ${roll.wednesdays} Wed 3× triple-swap (${roll.effectiveSwapUnits} swap units)`
                    : ` · ${roll.effectiveSwapUnits} swap unit${roll.effectiveSwapUnits === 1 ? '' : 's'}`}
                </p>
              );
            })()}
            <div className="grid grid-cols-2 gap-gutter-sm pt-1 border-t border-light-outline-variant">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  MAE (R · optional)
                </span>
                <input
                  type="number"
                  step="0.05"
                  value={maeR}
                  onChange={(e) => setMaeR(e.target.value)}
                  placeholder="-0.35"
                  className="px-2.5 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  MFE (R · optional)
                </span>
                <input
                  type="number"
                  step="0.05"
                  value={mfeR}
                  onChange={(e) => setMfeR(e.target.value)}
                  placeholder="+2.10"
                  className="px-2.5 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                />
              </label>
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Execution Notes
            </span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Document chart structure, market regime, or entry trigger..."
              className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md resize-y"
            />
          </label>

          <ScreenshotPanel
            title="Pre-Trade Chart Snapshots"
            stagedItems={stagedShots}
            onStagedChange={setStagedShots}
          />

          <DevilsAdvocateCard
            draft={{
              instrument,
              direction,
              setupId,
              system: activeSetupDef.system,
              session: getTradingSession(entryTime) ?? undefined,
              timeframeStack,
              impulseColor,
              higherImpulse: higherImpulse || undefined,
              intermediateImpulse: intermediateImpulse || undefined,
              elderStrategy:
                activeSetupDef.system === 'elder' || activeSetupDef.system === 'combined'
                  ? elderStrategy
                  : undefined,
              riskPercent,
              plannedRR: Number(calc.plannedRR.toFixed(2)),
              computedGrade,
              checklistPassed: checkedCount,
              checklistTotal: CHECKLIST_RULES.length,
              lifeIndexTotal: lifeEntryForDate?.total,
              apgarScore:
                (activeSetupDef.system === 'elder' || activeSetupDef.system === 'combined') &&
                elderStrategy === 'False breakout + divergence'
                  ? apgar.score
                  : undefined,
              dualImpulseVeto: dualVeto.blocked,
              notes,
            }}
            trades={trades}
            settings={settings}
          />

          <button
            type="submit"
            disabled={calc.invalidStop || calc.invalidTarget}
            className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-3 bg-light-primary text-light-on-primary border border-light-primary rounded-sm hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-colors font-label text-label-lg disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Save Trade to Meridian Ledger (Grade {computedGrade})
          </button>
        </form>
      </div>
    </div>
  );
}
