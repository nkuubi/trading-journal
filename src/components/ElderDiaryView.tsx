import { useEffect, useMemo, useState } from 'react';
import { Activity, BookOpen, ClipboardCheck, Image, Link2, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import {
  AccountSettings,
  DailyReviewEntry,
  DiaryEntry,
  DiaryMood,
  LifeIndexEntry,
  MissedTradeRecord,
  TradeGrade,
  TradeRecord,
  WeeklyReviewEntry,
} from '../types';
import { formatShortDate, formatSignedR } from '../utils/analytics';
import {
  computeLifeIndexDomainScore,
  computeLifeIndexTotal,
  getLifeIndexGate,
  LIFE_INDEX_DOMAINS,
  LIFE_INDEX_MAX,
  lifeIndexToReadiness,
} from '../utils/tradingRules';
import { ScreenshotPanel } from './ScreenshotPanel';
import { CoachDebriefPanel } from './CoachDebriefPanel';

interface ElderDiaryViewProps {
  entries: DiaryEntry[];
  trades: TradeRecord[];
  activeAccountId: string;
  settings?: AccountSettings;
  missedTrades?: MissedTradeRecord[];
  lifeIndexEntries?: LifeIndexEntry[];
  onSaveLifeIndex?: (entry: LifeIndexEntry) => void;
  onDeleteLifeIndex?: (entry: LifeIndexEntry) => void;
  dailyReviews?: DailyReviewEntry[];
  weeklyReviews?: WeeklyReviewEntry[];
  onSaveDailyReview?: (review: DailyReviewEntry) => void;
  onDeleteDailyReview?: (review: DailyReviewEntry) => void;
  onSaveWeeklyReview?: (review: WeeklyReviewEntry) => void;
  onDeleteWeeklyReview?: (review: WeeklyReviewEntry) => void;
  onAddEntry: (entry: DiaryEntry) => void;
  onUpdateEntry: (entry: DiaryEntry) => void;
  onDeleteEntry: (entry: DiaryEntry) => void;
  onOpenTrade: (tradeId: string) => void;
  onNotify: (msg: string) => void;
}

const MOODS: DiaryMood[] = ['Disciplined', 'Focused', 'Cautious', 'Hesitant', 'Impulsive'];
const REGIMES: DiaryEntry['marketRegime'][] = ['Trending', 'Congestion', 'Reversal', 'Volatile'];

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getCurrentWeekBounds(): { start: string; end: string } {
  const now = new Date();
  const day = now.getDay(); // 0=Sun..6=Sat
  const diffToMon = (day + 6) % 7;
  const mon = new Date(now);
  mon.setDate(now.getDate() - diffToMon);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return { start: mon.toISOString().slice(0, 10), end: sun.toISOString().slice(0, 10) };
}

export function ElderDiaryView({
  entries,
  trades,
  activeAccountId,
  settings,
  missedTrades = [],
  lifeIndexEntries = [],
  onSaveLifeIndex,
  onDeleteLifeIndex,
  dailyReviews = [],
  weeklyReviews = [],
  onSaveDailyReview,
  onDeleteDailyReview,
  onSaveWeeklyReview,
  onDeleteWeeklyReview,
  onAddEntry,
  onUpdateEntry,
  onDeleteEntry,
  onOpenTrade,
  onNotify,
}: ElderDiaryViewProps) {
  const [activeTab, setActiveTab] = useState<'diary' | 'reviews' | 'life-index'>('diary');
  const [reviewMode, setReviewMode] = useState<'daily' | 'weekly'>('daily');
  const [coachOpen, setCoachOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [moodFilter, setMoodFilter] = useState<DiaryMood | 'all'>('all');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string>('');
  const [screenshotCount, setScreenshotCount] = useState<number>(0);
  const [tradeSearch, setTradeSearch] = useState('');

  // Structured Daily Review draft
  const [dailyRevDate, setDailyRevDate] = useState<string>(() => getTodayIso());
  const [dailyRevFollowed, setDailyRevFollowed] = useState<'Yes' | 'Partial' | 'No'>('Yes');
  const [dailyRevBest, setDailyRevBest] = useState('');
  const [dailyRevMistake, setDailyRevMistake] = useState('');
  const [dailyRevTomorrow, setDailyRevTomorrow] = useState('');

  // Structured Weekly Review draft
  const defaultWeek = useMemo(() => getCurrentWeekBounds(), []);
  const [wkStart, setWkStart] = useState<string>(defaultWeek.start);
  const [wkEnd, setWkEnd] = useState<string>(defaultWeek.end);
  const [wkGrade, setWkGrade] = useState<TradeGrade>('B');
  const [wkWins, setWkWins] = useState('');
  const [wkMistakes, setWkMistakes] = useState('');
  const [wkPlan, setWkPlan] = useState('');

  // Life Index state
  const [lifeDate, setLifeDate] = useState<string>(() => getTodayIso());
  const [lifeSelections, setLifeSelections] = useState<Record<string, number>>({});

  useEffect(() => {
    const match = dailyReviews.find((r) => r.date === dailyRevDate);
    if (match) {
      setDailyRevFollowed(match.followedPlan);
      setDailyRevBest(match.bestExecution);
      setDailyRevMistake(match.biggestMistake);
      setDailyRevTomorrow(match.tomorrowFocus);
    } else {
      setDailyRevFollowed('Yes');
      setDailyRevBest('');
      setDailyRevMistake('');
      setDailyRevTomorrow('');
    }
  }, [dailyRevDate, dailyReviews]);

  const weeklyStats = useMemo(() => {
    const inRange = trades.filter((t) => t.date >= wkStart && t.date <= wkEnd);
    const closed = inRange.filter((t) => t.status === 'CLOSED');
    const netR = closed.reduce((sum, t) => sum + t.rMultiple, 0);
    const diaryInRange = entries.filter((d) => d.date >= wkStart && d.date <= wkEnd);
    const compliancePct =
      diaryInRange.length > 0
        ? (diaryInRange.filter((d) => d.ruleCompliance).length / diaryInRange.length) * 100
        : inRange.length > 0
          ? (inRange.filter((t) => t.grade !== 'C').length / inRange.length) * 100
          : 100;
    return {
      tradeCount: inRange.length,
      closedCount: closed.length,
      netR: Number(netR.toFixed(2)),
      compliancePct: Math.round(compliancePct),
    };
  }, [trades, entries, wkStart, wkEnd]);

  const handleSaveDailyReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveDailyReview) return;
    const existing = dailyReviews.find((r) => r.date === dailyRevDate);
    onSaveDailyReview({
      id: existing?.id ?? `dr-${dailyRevDate}-${Date.now()}`,
      accountId: activeAccountId,
      date: dailyRevDate,
      followedPlan: dailyRevFollowed,
      bestExecution: dailyRevBest.trim(),
      biggestMistake: dailyRevMistake.trim(),
      tomorrowFocus: dailyRevTomorrow.trim(),
      updatedAt: new Date().toISOString(),
    });
    onNotify(`Saved daily wrap-up for ${formatShortDate(dailyRevDate)}.`);
  };

  const handleSaveWeeklyReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveWeeklyReview) return;
    const existing = weeklyReviews.find((r) => r.weekStart === wkStart && r.weekEnd === wkEnd);
    onSaveWeeklyReview({
      id: existing?.id ?? `wr-${wkStart}-${Date.now()}`,
      accountId: activeAccountId,
      weekStart: wkStart,
      weekEnd: wkEnd,
      grade: wkGrade,
      netR: weeklyStats.netR,
      tradeCount: weeklyStats.tradeCount,
      compliancePct: weeklyStats.compliancePct,
      wins: wkWins.trim(),
      mistakes: wkMistakes.trim(),
      nextWeekPlan: wkPlan.trim(),
      updatedAt: new Date().toISOString(),
    });
    onNotify(`Saved weekly scorecard (${formatShortDate(wkStart)} – ${formatShortDate(wkEnd)}).`);
  };

  useEffect(() => {
    const match = lifeIndexEntries.find((e) => e.date === lifeDate);
    setLifeSelections(match ? { ...match.selections } : {});
  }, [lifeDate, lifeIndexEntries]);

  const totalLifeMetrics = useMemo(
    () => LIFE_INDEX_DOMAINS.reduce((sum, d) => sum + d.metrics.length, 0),
    []
  );
  const answeredLifeMetrics = useMemo(
    () =>
      LIFE_INDEX_DOMAINS.reduce(
        (sum, d) =>
          sum + d.metrics.filter((m) => typeof lifeSelections[m.id] === 'number').length,
        0
      ),
    [lifeSelections]
  );
  const lifeTotal = useMemo(() => computeLifeIndexTotal(lifeSelections), [lifeSelections]);
  const lifeReadiness = useMemo(() => lifeIndexToReadiness(lifeTotal), [lifeTotal]);
  const lifeGate = useMemo(() => getLifeIndexGate(lifeTotal), [lifeTotal]);
  const sortedLifeHistory = useMemo(
    () => lifeIndexEntries.slice().sort((a, b) => b.date.localeCompare(a.date)),
    [lifeIndexEntries]
  );

  const handleSaveLife = () => {
    if (!onSaveLifeIndex) return;
    if (answeredLifeMetrics < totalLifeMetrics) {
      onNotify(`Answer all ${totalLifeMetrics} Life Index metrics before saving.`);
      return;
    }
    const existing = lifeIndexEntries.find((e) => e.date === lifeDate);
    const domains: Record<string, number> = {};
    LIFE_INDEX_DOMAINS.forEach((d) => {
      domains[d.id] = computeLifeIndexDomainScore(d, lifeSelections);
    });
    const entry: LifeIndexEntry = {
      id: existing?.id ?? `li-${lifeDate}-${Date.now()}`,
      accountId: activeAccountId,
      date: lifeDate,
      selections: { ...lifeSelections },
      total: lifeTotal,
      domains,
      updatedAt: new Date().toISOString(),
    };
    onSaveLifeIndex(entry);
    onNotify(
      `Saved Life Index for ${formatShortDate(lifeDate)}: ${lifeTotal}/${LIFE_INDEX_MAX} (Readiness ${lifeReadiness}/10 · ${lifeGate.shortLabel}).`
    );
  };

  const [date, setDate] = useState<string>(() => getTodayIso());
  const [title, setTitle] = useState('');
  const [mood, setMood] = useState<DiaryMood>('Disciplined');
  const [impulseRead, setImpulseRead] = useState<'Green' | 'Blue' | 'Red'>('Green');
  const [marketRegime, setMarketRegime] = useState<DiaryEntry['marketRegime']>('Trending');
  const [gradeSummary, setGradeSummary] = useState('');
  const [linkedTradeIds, setLinkedTradeIds] = useState<string[]>([]);
  const [body, setBody] = useState('');
  const [lesson, setLesson] = useState('');
  const [ruleCompliance, setRuleCompliance] = useState(true);

  useEffect(() => {
    if (!editorOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditorOpen(false);
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [editorOpen]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries
      .filter((e) => {
        if (moodFilter !== 'all' && e.mood !== moodFilter) return false;
        if (q) {
          const hay = `${e.title} ${e.body} ${e.lesson} ${e.marketRegime} ${e.linkedTradeIds.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [entries, search, moodFilter]);

  const tradeLookup = useMemo(() => {
    const map = new Map<string, TradeRecord>();
    trades.forEach((t) => map.set(t.id, t));
    return map;
  }, [trades]);

  const selectableTrades = useMemo(() => {
    const q = tradeSearch.trim().toLowerCase();
    const sorted = trades.slice().sort((a, b) => b.date.localeCompare(a.date) || b.tradeNumber - a.tradeNumber);
    if (!q) return sorted.slice(0, 12);
    return sorted
      .filter((t) => `${t.id} ${t.instrument} ${t.date}`.toLowerCase().includes(q))
      .slice(0, 16);
  }, [trades, tradeSearch]);

  const compliancePct = useMemo(() => {
    if (entries.length === 0) return 0;
    const ok = entries.filter((e) => e.ruleCompliance).length;
    return (ok / entries.length) * 100;
  }, [entries]);

  const toggleLinkedTrade = (id: string) => {
    setLinkedTradeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const openNew = () => {
    setEditingId(null);
    setDraftId(`D-${String(Date.now()).slice(-6)}`);
    setScreenshotCount(0);
    setDate(getTodayIso());
    setTitle('');
    setMood('Disciplined');
    setImpulseRead('Green');
    setMarketRegime('Trending');
    setGradeSummary('');
    setLinkedTradeIds([]);
    setTradeSearch('');
    setBody('');
    setLesson('');
    setRuleCompliance(true);
    setEditorOpen(true);
  };

  const openEdit = (entry: DiaryEntry) => {
    setEditingId(entry.id);
    setDraftId(entry.id);
    setScreenshotCount(entry.screenshotCount ?? 0);
    setDate(entry.date);
    setTitle(entry.title);
    setMood(entry.mood);
    setImpulseRead(entry.impulseRead);
    setMarketRegime(entry.marketRegime);
    setGradeSummary(entry.gradeSummary);
    setLinkedTradeIds(entry.linkedTradeIds.slice());
    setTradeSearch('');
    setBody(entry.body);
    setLesson(entry.lesson);
    setRuleCompliance(entry.ruleCompliance);
    setEditorOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    const computedSummary =
      gradeSummary.trim() ||
      (linkedTradeIds.length > 0
        ? `${linkedTradeIds.length} linked trade${linkedTradeIds.length > 1 ? 's' : ''}`
        : 'Session Review');

    if (editingId) {
      const existing = entries.find((x) => x.id === editingId);
      if (existing) {
        onUpdateEntry({
          ...existing,
          date,
          title: title.trim(),
          mood,
          impulseRead,
          marketRegime,
          linkedTradeIds,
          gradeSummary: computedSummary,
          body: body.trim(),
          lesson: lesson.trim(),
          ruleCompliance,
          screenshotCount,
        });
        onNotify(`Updated diary entry "${title.trim()}".`);
      }
    } else {
      onAddEntry({
        id: draftId || `D-${String(Date.now()).slice(-6)}`,
        accountId: activeAccountId,
        date,
        title: title.trim(),
        mood,
        impulseRead,
        marketRegime,
        linkedTradeIds,
        gradeSummary: computedSummary,
        body: body.trim(),
        lesson: lesson.trim() || 'Maintain written plan adherence across sessions.',
        ruleCompliance,
        screenshotCount,
      });
      onNotify(`Saved new Elder Diary reflection.`);
    }
    setEditorOpen(false);
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md pb-gutter-lg border-b border-light-outline-variant">
        <div className="flex flex-col gap-gutter-xs max-w-2xl">
          <span className="font-mono text-mono-sm uppercase text-light-primary tracking-wider">
            PSYCHOLOGY &amp; DISCIPLINE JOURNAL
          </span>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance">
            Elder Diary
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Structured session reviews capturing market regime, emotional composure, Impulse
            context, and linked trades from the execution ledger.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <div
            role="tablist"
            aria-label="Diary view mode"
            className="inline-flex items-center p-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm gap-1"
          >
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'diary'}
              onClick={() => setActiveTab('diary')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm font-label text-label-sm uppercase transition-colors ${
                activeTab === 'diary'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              Daily Diary ({entries.length})
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'reviews'}
              onClick={() => setActiveTab('reviews')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm font-label text-label-sm uppercase transition-colors ${
                activeTab === 'reviews'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Reviews ({dailyReviews.length + weeklyReviews.length})
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'life-index'}
              onClick={() => setActiveTab('life-index')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm font-label text-label-sm uppercase transition-colors ${
                activeTab === 'life-index'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <Activity className="w-3.5 h-3.5" aria-hidden="true" />
              Life Index ({lifeIndexEntries.length})
            </button>
          </div>

          {activeTab === 'diary' && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary border border-light-primary rounded-sm hover:bg-light-primary-container transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span className="font-label text-label-lg">New Diary Entry</span>
            </button>
          )}
        </div>
      </section>

      {activeTab === 'reviews' ? (
        <div className="flex flex-col gap-gutter-lg">
          <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex w-fit items-center p-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm gap-1">
            <button
              type="button"
              onClick={() => setReviewMode('daily')}
              className={`px-3 py-1.5 rounded-sm font-label text-label-sm uppercase ${
                reviewMode === 'daily'
                  ? 'bg-light-surface-container-lowest text-light-primary border border-light-primary/40'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Daily Wrap-Up ({dailyReviews.length})
            </button>
            <button
              type="button"
              onClick={() => setReviewMode('weekly')}
              className={`px-3 py-1.5 rounded-sm font-label text-label-sm uppercase ${
                reviewMode === 'weekly'
                  ? 'bg-light-surface-container-lowest text-light-primary border border-light-primary/40'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Weekly Scorecard ({weeklyReviews.length})
            </button>
          </div>
          {settings && (
            <button
              type="button"
              onClick={() => setCoachOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-light-primary text-light-on-primary rounded-sm font-label text-label-sm uppercase hover:bg-light-primary-container"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              AI Coach Debrief
            </button>
          )}
          </div>

          {reviewMode === 'daily' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
              <form
                onSubmit={handleSaveDailyReviewSubmit}
                className="lg:col-span-5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md"
              >
                <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    End-of-Day Wrap-Up
                  </h2>
                  <button
                    type="button"
                    onClick={() => setDailyRevDate(getTodayIso())}
                    className="font-mono text-[11px] text-light-primary hover:underline"
                  >
                    Today
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-gutter-sm">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Date
                    </span>
                    <input
                      type="date"
                      value={dailyRevDate}
                      onChange={(e) => setDailyRevDate(e.target.value)}
                      className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Followed Plan?
                    </span>
                    <select
                      value={dailyRevFollowed}
                      onChange={(e) =>
                        setDailyRevFollowed(e.target.value as 'Yes' | 'Partial' | 'No')
                      }
                      className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                    >
                      <option value="Yes">Yes</option>
                      <option value="Partial">Partial</option>
                      <option value="No">No</option>
                    </select>
                  </label>
                </div>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Best Execution
                  </span>
                  <textarea
                    rows={2}
                    value={dailyRevBest}
                    onChange={(e) => setDailyRevBest(e.target.value)}
                    placeholder="What did you execute cleanly according to plan?"
                    className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md resize-y"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Biggest Mistake / Friction
                  </span>
                  <textarea
                    rows={2}
                    value={dailyRevMistake}
                    onChange={(e) => setDailyRevMistake(e.target.value)}
                    placeholder="Any rushed entries, missed setups, or rule drift?"
                    className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md resize-y"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Tomorrow&apos;s One Focus
                  </span>
                  <input
                    type="text"
                    value={dailyRevTomorrow}
                    onChange={(e) => setDailyRevTomorrow(e.target.value)}
                    placeholder="One crisp commitment for the next session"
                    className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                  />
                </label>
                <button
                  type="submit"
                  disabled={!onSaveDailyReview}
                  className="inline-flex items-center justify-center gap-1.5 px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary rounded-sm font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50"
                >
                  Save Daily Wrap-Up
                </button>
              </form>

              <div className="lg:col-span-7 flex flex-col gap-gutter-sm">
                {dailyReviews.length === 0 ? (
                  <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-8 text-center font-body text-body-md text-light-on-surface-variant">
                    No daily wrap-ups saved yet. Complete your first end-of-day review on the left.
                  </div>
                ) : (
                  dailyReviews
                    .slice()
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .map((rev) => (
                      <article
                        key={rev.id}
                        className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-mono-sm font-semibold text-light-on-surface">
                              {formatShortDate(rev.date)}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-sm font-mono text-[11px] uppercase ${
                                rev.followedPlan === 'Yes'
                                  ? 'bg-success-container text-success'
                                  : rev.followedPlan === 'Partial'
                                    ? 'bg-warning-container text-warning'
                                    : 'bg-light-error-container text-light-error'
                              }`}
                            >
                              Plan: {rev.followedPlan}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setDailyRevDate(rev.date)}
                              className="px-2 py-0.5 border border-light-outline-variant rounded-sm font-label text-label-sm text-light-primary hover:bg-light-surface-container-low"
                            >
                              Edit
                            </button>
                            {onDeleteDailyReview && (
                              <button
                                type="button"
                                onClick={() => onDeleteDailyReview(rev)}
                                aria-label={`Delete daily review for ${rev.date}`}
                                className="p-1 text-light-on-surface-variant hover:text-light-error"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                        {rev.bestExecution && (
                          <p className="font-body text-body-md text-light-on-surface">
                            <strong className="font-label text-label-sm uppercase text-success mr-1">
                              Best:
                            </strong>
                            {rev.bestExecution}
                          </p>
                        )}
                        {rev.biggestMistake && (
                          <p className="font-body text-body-md text-light-on-surface-variant">
                            <strong className="font-label text-label-sm uppercase text-light-error mr-1">
                              Mistake:
                            </strong>
                            {rev.biggestMistake}
                          </p>
                        )}
                        {rev.tomorrowFocus && (
                          <p className="font-body text-body-md text-light-primary">
                            <strong className="font-label text-label-sm uppercase mr-1">
                              Next Focus:
                            </strong>
                            {rev.tomorrowFocus}
                          </p>
                        )}
                      </article>
                    ))
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
              <form
                onSubmit={handleSaveWeeklyReviewSubmit}
                className="lg:col-span-5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md"
              >
                <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    Weekly Scorecard
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      const b = getCurrentWeekBounds();
                      setWkStart(b.start);
                      setWkEnd(b.end);
                    }}
                    className="font-mono text-[11px] text-light-primary hover:underline"
                  >
                    This Week
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                      Week Start
                    </span>
                    <input
                      type="date"
                      value={wkStart}
                      onChange={(e) => setWkStart(e.target.value)}
                      className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-[12px]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                      Week End
                    </span>
                    <input
                      type="date"
                      value={wkEnd}
                      onChange={(e) => setWkEnd(e.target.value)}
                      className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-[12px]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                      Week Grade
                    </span>
                    <select
                      value={wkGrade}
                      onChange={(e) => setWkGrade(e.target.value as TradeGrade)}
                      className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                    >
                      <option value="A">Grade A</option>
                      <option value="B">Grade B</option>
                      <option value="C">Grade C</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2 p-2.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono tabular-nums">
                  <div>
                    <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                      Net R
                    </span>
                    <span
                      className={`text-mono-sm font-semibold ${
                        weeklyStats.netR >= 0 ? 'text-success' : 'text-light-error'
                      }`}
                    >
                      {formatSignedR(weeklyStats.netR)}
                    </span>
                  </div>
                  <div>
                    <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                      Trades
                    </span>
                    <span className="text-mono-sm text-light-on-surface">
                      {weeklyStats.tradeCount}
                    </span>
                  </div>
                  <div>
                    <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                      Compliance
                    </span>
                    <span className="text-mono-sm text-light-primary">
                      {weeklyStats.compliancePct}%
                    </span>
                  </div>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Key Wins &amp; Edge Working
                  </span>
                  <textarea
                    rows={2}
                    value={wkWins}
                    onChange={(e) => setWkWins(e.target.value)}
                    placeholder="Which setups and habits drove positive expectancy?"
                    className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md resize-y"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Recurring Mistakes
                  </span>
                  <textarea
                    rows={2}
                    value={wkMistakes}
                    onChange={(e) => setWkMistakes(e.target.value)}
                    placeholder="What leaks need tightening next week?"
                    className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md resize-y"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Next Week Game Plan
                  </span>
                  <textarea
                    rows={2}
                    value={wkPlan}
                    onChange={(e) => setWkPlan(e.target.value)}
                    placeholder="Risk cap, pair focus, and execution rules for next week..."
                    className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md resize-y"
                  />
                </label>
                <button
                  type="submit"
                  disabled={!onSaveWeeklyReview}
                  className="inline-flex items-center justify-center gap-1.5 px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary rounded-sm font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50"
                >
                  Save Weekly Scorecard
                </button>
              </form>

              <div className="lg:col-span-7 flex flex-col gap-gutter-sm">
                {weeklyReviews.length === 0 ? (
                  <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-8 text-center font-body text-body-md text-light-on-surface-variant">
                    No weekly scorecards saved yet. Summarize this week&apos;s executions on the left.
                  </div>
                ) : (
                  weeklyReviews
                    .slice()
                    .sort((a, b) => b.weekStart.localeCompare(a.weekStart))
                    .map((rev) => (
                      <article
                        key={rev.id}
                        className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
                          <div className="flex flex-wrap items-center gap-2 font-mono text-mono-sm tabular-nums">
                            <span className="font-semibold text-light-on-surface">
                              {formatShortDate(rev.weekStart)} – {formatShortDate(rev.weekEnd)}
                            </span>
                            <span className="px-2 py-0.5 rounded-sm bg-light-secondary-container text-light-primary">
                              GRADE {rev.grade}
                            </span>
                            <span
                              className={`font-semibold ${
                                rev.netR >= 0 ? 'text-success' : 'text-light-error'
                              }`}
                            >
                              {formatSignedR(rev.netR)}
                            </span>
                            <span className="text-light-on-surface-variant">
                              {rev.tradeCount} trades · {rev.compliancePct}% compliant
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setWkStart(rev.weekStart);
                                setWkEnd(rev.weekEnd);
                                setWkGrade(rev.grade);
                                setWkWins(rev.wins);
                                setWkMistakes(rev.mistakes);
                                setWkPlan(rev.nextWeekPlan);
                              }}
                              className="px-2 py-0.5 border border-light-outline-variant rounded-sm font-label text-label-sm text-light-primary hover:bg-light-surface-container-low"
                            >
                              Edit
                            </button>
                            {onDeleteWeeklyReview && (
                              <button
                                type="button"
                                onClick={() => onDeleteWeeklyReview(rev)}
                                aria-label={`Delete weekly review starting ${rev.weekStart}`}
                                className="p-1 text-light-on-surface-variant hover:text-light-error"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                        {rev.wins && (
                          <p className="font-body text-body-md text-light-on-surface">
                            <strong className="font-label text-label-sm uppercase text-success mr-1">
                              Wins:
                            </strong>
                            {rev.wins}
                          </p>
                        )}
                        {rev.mistakes && (
                          <p className="font-body text-body-md text-light-on-surface-variant">
                            <strong className="font-label text-label-sm uppercase text-light-error mr-1">
                              Mistakes:
                            </strong>
                            {rev.mistakes}
                          </p>
                        )}
                        {rev.nextWeekPlan && (
                          <p className="font-body text-body-md text-light-primary">
                            <strong className="font-label text-label-sm uppercase mr-1">
                              Next Week:
                            </strong>
                            {rev.nextWeekPlan}
                          </p>
                        )}
                      </article>
                    ))
                )}
              </div>
            </div>
          )}
        </div>
      ) : activeTab === 'life-index' ? (
        <div className="flex flex-col gap-gutter-lg">
          {/* Date Selector & Live Score Gate */}
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
            <div className="flex flex-wrap items-end gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Check-in Date
                </span>
                <input
                  type="date"
                  value={lifeDate}
                  onChange={(e) => setLifeDate(e.target.value)}
                  className="px-3 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
                />
              </label>
              <button
                type="button"
                onClick={() => setLifeDate(getTodayIso())}
                className="px-3 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-label text-label-sm uppercase text-light-on-surface hover:border-light-primary"
              >
                Load Today
              </button>
              <button
                type="button"
                onClick={handleSaveLife}
                disabled={answeredLifeMetrics < totalLifeMetrics || !onSaveLifeIndex}
                className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 bg-light-primary text-light-on-primary rounded-sm font-label text-label-lg hover:bg-light-primary-container disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Save Check-in ({answeredLifeMetrics}/{totalLifeMetrics})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-md">
              <div className="font-mono tabular-nums">
                <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                  Life Index Score
                </span>
                <span className="text-mono-lg font-semibold text-light-on-surface">
                  {lifeTotal} / {LIFE_INDEX_MAX}
                </span>
              </div>
              <div className="font-mono tabular-nums">
                <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                  Readiness
                </span>
                <span className="text-mono-lg font-semibold text-light-primary">
                  {lifeReadiness} / 10
                </span>
              </div>
              <span
                className={`px-3 py-1.5 border rounded-sm font-mono text-mono-sm font-semibold ${
                  lifeGate.tone === 'success'
                    ? 'bg-success-container text-success border-success/30'
                    : lifeGate.tone === 'primary'
                      ? 'bg-light-secondary-container text-light-primary border-light-primary/30'
                      : lifeGate.tone === 'warning'
                        ? 'bg-warning-container text-warning border-warning/30'
                        : 'bg-light-error-container text-light-error border-light-error/30'
                }`}
              >
                {lifeGate.label}
              </span>
            </div>
          </section>

          {/* 4 Domain Progress Bars */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            {LIFE_INDEX_DOMAINS.map((domain) => {
              const score = computeLifeIndexDomainScore(domain, lifeSelections);
              const pct = Math.min(100, (score / domain.max) * 100);
              return (
                <div
                  key={domain.id}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col gap-2"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      {domain.label}
                    </span>
                    <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                      {score} / {domain.max}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-light-surface-container-high rounded-sm overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        score >= 8 ? 'bg-success' : score >= 5 ? 'bg-light-primary' : 'bg-warning'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </section>

          {/* 2×2 Domain Metric Selectors */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
            {LIFE_INDEX_DOMAINS.map((domain) => (
              <div
                key={domain.id}
                className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md"
              >
                <div className="flex items-center justify-between pb-gutter-xs border-b border-light-outline-variant">
                  <h2 className="font-title text-title-md text-light-on-surface">
                    {domain.label}
                  </h2>
                  <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                    {computeLifeIndexDomainScore(domain, lifeSelections)} / {domain.max} pts
                  </span>
                </div>
                <div className="flex flex-col gap-gutter-sm">
                  {domain.metrics.map((metric) => {
                    const selected = lifeSelections[metric.id];
                    return (
                      <div key={metric.id} className="flex flex-col gap-1.5">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          {metric.label}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {metric.opts.map(([label, pts]) => {
                            const isPicked = selected === pts;
                            return (
                              <button
                                key={label}
                                type="button"
                                onClick={() =>
                                  setLifeSelections((prev) => ({ ...prev, [metric.id]: pts }))
                                }
                                className={`px-2.5 py-1 border rounded-sm font-mono text-[11px] transition-colors tabular-nums ${
                                  isPicked
                                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                                    : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:border-light-primary'
                                }`}
                              >
                                {label} ({pts})
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>

          {/* Life Index History Table */}
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-md text-light-on-surface">
              Readiness History ({sortedLifeHistory.length})
            </h2>
            {sortedLifeHistory.length === 0 ? (
              <p className="font-body text-body-md text-light-on-surface-variant">
                No pre-trade Life Index check-ins saved yet. Complete the 12 questions above to
                record your daily readiness gate.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-mono-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-light-outline-variant text-light-on-surface-variant uppercase text-[11px]">
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Sleep</th>
                      <th className="py-2 pr-4">Physical</th>
                      <th className="py-2 pr-4">Mind</th>
                      <th className="py-2 pr-4">Financial</th>
                      <th className="py-2 pr-4">Total</th>
                      <th className="py-2 pr-4">Gate</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedLifeHistory.map((row) => {
                      const gate = getLifeIndexGate(row.total);
                      return (
                        <tr
                          key={row.id}
                          onClick={() => setLifeDate(row.date)}
                          className="border-b border-light-outline-variant/60 hover:bg-light-surface-container-low cursor-pointer"
                        >
                          <td className="py-2 pr-4 text-light-on-surface">
                            {formatShortDate(row.date)}
                          </td>
                          <td className="py-2 pr-4">{row.domains.sleep ?? 0}</td>
                          <td className="py-2 pr-4">{row.domains.physical ?? 0}</td>
                          <td className="py-2 pr-4">{row.domains.mind ?? 0}</td>
                          <td className="py-2 pr-4">{row.domains.financial ?? 0}</td>
                          <td className="py-2 pr-4 font-semibold text-light-on-surface">
                            {row.total}/40 ({lifeIndexToReadiness(row.total)}/10)
                          </td>
                          <td className="py-2 pr-4">
                            <span
                              className={`px-1.5 py-0.5 rounded-sm text-[10px] font-semibold ${
                                gate.tone === 'success'
                                  ? 'bg-success-container text-success'
                                  : gate.tone === 'primary'
                                    ? 'bg-light-secondary-container text-light-primary'
                                    : gate.tone === 'warning'
                                      ? 'bg-warning-container text-warning'
                                      : 'bg-light-error-container text-light-error'
                              }`}
                            >
                              {gate.shortLabel}
                            </span>
                          </td>
                          <td className="py-2 text-right">
                            {onDeleteLifeIndex && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteLifeIndex(row);
                                }}
                                aria-label={`Delete Life Index for ${row.date}`}
                                className="p-1 text-light-on-surface-variant hover:text-light-error rounded-sm"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
      {/* Summary KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
            Recorded Sessions
          </span>
          <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
            {entries.length}
          </span>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
            Rule Compliance Rate
          </span>
          <span className="font-mono text-mono-lg text-success tabular-nums">
            {compliancePct.toFixed(0)}%
          </span>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
            Active Filter Matches
          </span>
          <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
            {filtered.length}
          </span>
        </div>
      </section>

      {/* Search & Mood Filter */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col sm:flex-row gap-gutter-sm">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-light-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search session notes, regimes, trade IDs, or lessons..."
            aria-label="Search diary entries"
            className="w-full pl-9 pr-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
          />
        </div>
        <select
          value={moodFilter}
          onChange={(e) => setMoodFilter(e.target.value as DiaryMood | 'all')}
          aria-label="Filter by mood"
          className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
        >
          <option value="all">All Composure States</option>
          {MOODS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </section>

      {/* Diary Entries Grid */}
      {filtered.length === 0 ? (
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-12 text-center flex flex-col items-center gap-gutter-sm">
          <BookOpen className="w-6 h-6 text-light-outline" aria-hidden="true" />
          <p className="font-title text-title-md text-light-on-surface">No diary entries found</p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Log a session reflection to build qualitative discipline records alongside your R-multiples.
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-stretch">
          {filtered.map((entry) => (
            <article
              key={entry.id}
              className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col justify-between gap-gutter-md"
            >
              <div className="flex flex-col gap-gutter-sm">
                <header className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
                  <div className="flex flex-col gap-1">
                    <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                      {formatShortDate(entry.date)} · {entry.marketRegime} · Impulse {entry.impulseRead}
                    </span>
                    <h2 className="font-headline text-headline-md text-light-on-surface">
                      {entry.title}
                    </h2>
                  </div>
                  <span
                    className={`font-mono text-mono-sm px-gutter-sm py-gutter-xs rounded-sm whitespace-nowrap shrink-0 ${
                      entry.ruleCompliance
                        ? 'text-success bg-success-container'
                        : 'text-light-error bg-light-error-container'
                    }`}
                  >
                    {entry.ruleCompliance ? 'COMPLIANT' : 'BREACH'}
                  </span>
                </header>

                <p className="font-body text-body-md text-light-on-surface leading-relaxed">
                  {entry.body}
                </p>

                {entry.linkedTradeIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-gutter-xs pt-1">
                    <span className="inline-flex items-center gap-1 font-label text-label-sm uppercase text-light-on-surface-variant mr-1">
                      <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Linked:
                    </span>
                    {entry.linkedTradeIds.map((tid) => {
                      const tr = tradeLookup.get(tid);
                      return (
                        <button
                          key={tid}
                          type="button"
                          onClick={() => onOpenTrade(tid)}
                          className="font-mono text-mono-sm px-2 py-0.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm text-light-primary hover:bg-light-secondary-container tabular-nums"
                        >
                          {tid}
                          {tr
                            ? ` · ${tr.instrument} ${
                                tr.status === 'OPEN' ? 'OPEN' : formatSignedR(tr.rMultiple)
                              }`
                            : ''}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                  <span className="font-label text-label-sm uppercase text-light-primary block mb-1">
                    Key Lesson
                  </span>
                  <p className="font-body text-body-md text-light-on-surface-variant italic">
                    “{entry.lesson}”
                  </p>
                </div>
              </div>

              <footer className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-between gap-gutter-sm">
                <span className="font-mono text-mono-sm text-light-on-surface-variant inline-flex items-center gap-2">
                  <span>
                    {entry.mood} · {entry.gradeSummary}
                  </span>
                  {(entry.screenshotCount ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-1 text-light-primary">
                      <Image className="w-3.5 h-3.5" aria-hidden="true" />
                      {entry.screenshotCount}
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-gutter-xs">
                  <button
                    type="button"
                    onClick={() => openEdit(entry)}
                    className="px-gutter-sm py-1 border border-light-outline-variant rounded-sm font-label text-label-sm text-light-primary hover:bg-light-surface-container-low"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteEntry(entry)}
                    aria-label={`Delete ${entry.title}`}
                    className="p-1.5 border border-light-outline-variant rounded-sm text-light-error hover:bg-light-error-container"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </footer>
            </article>
          ))}
        </section>
      )}
        </>
      )}

      {/* Editor Modal / Drawer */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            onClick={() => setEditorOpen(false)}
            className="fixed inset-0 bg-light-on-surface/25"
            aria-hidden="true"
          />
          <form
            onSubmit={handleSave}
            role="dialog"
            aria-modal="true"
            aria-label={editingId ? 'Edit diary entry' : 'New diary entry'}
            className="relative z-10 w-full max-w-lg h-full bg-light-surface-container-lowest border-l border-light-outline-variant flex flex-col"
          >
            <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                {editingId ? 'Edit Diary Entry' : 'New Diary Entry'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Close diary editor"
                className="w-8 h-8 inline-flex items-center justify-center border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-gutter-lg flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Headline
                </span>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. ES Morning Pullback & TTE Discipline"
                  className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                />
              </label>

              <div className="grid grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Session Date
                  </span>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-md tabular-nums"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Composure State
                  </span>
                  <select
                    value={mood}
                    onChange={(e) => setMood(e.target.value as DiaryMood)}
                    className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                  >
                    {MOODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Market Regime
                  </span>
                  <select
                    value={marketRegime}
                    onChange={(e) =>
                      setMarketRegime(e.target.value as DiaryEntry['marketRegime'])
                    }
                    className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                  >
                    {REGIMES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Impulse Read
                  </span>
                  <select
                    value={impulseRead}
                    onChange={(e) =>
                      setImpulseRead(e.target.value as 'Green' | 'Blue' | 'Red')
                    }
                    className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                  >
                    <option value="Green">Green</option>
                    <option value="Blue">Blue</option>
                    <option value="Red">Red</option>
                  </select>
                </label>
              </div>

              {/* Linked Trades Picker */}
              <div className="flex flex-col gap-2 p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Link Trades ({linkedTradeIds.length} selected)
                  </span>
                  <input
                    type="text"
                    value={tradeSearch}
                    onChange={(e) => setTradeSearch(e.target.value)}
                    placeholder="Find ID or symbol..."
                    className="w-40 px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  {selectableTrades.map((tr) => {
                    const selected = linkedTradeIds.includes(tr.id);
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => toggleLinkedTrade(tr.id)}
                        className={`px-2 py-1 rounded-sm font-mono text-mono-sm border tabular-nums transition-colors ${
                          selected
                            ? 'bg-light-primary text-light-on-primary border-light-primary'
                            : 'bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant hover:border-light-primary'
                        }`}
                      >
                        {tr.id} · {tr.instrument} (
                        {tr.status === 'OPEN' ? 'OPEN' : formatSignedR(tr.rMultiple, 1)})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-gutter-md items-end">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Session Summary
                  </span>
                  <input
                    type="text"
                    value={gradeSummary}
                    onChange={(e) => setGradeSummary(e.target.value)}
                    placeholder="e.g. 1 Grade A · +2.1R"
                    className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                  />
                </label>
                <label className="flex items-center gap-2 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ruleCompliance}
                    onChange={(e) => setRuleCompliance(e.target.checked)}
                    className="w-4 h-4 accent-light-primary"
                  />
                  <span className="font-label text-label-lg text-light-on-surface">
                    Full rule compliance
                  </span>
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Session Narrative
                </span>
                <textarea
                  rows={4}
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Describe market behavior, execution timing, and psychological state..."
                  className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md resize-y"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Key Lesson
                </span>
                <input
                  type="text"
                  value={lesson}
                  onChange={(e) => setLesson(e.target.value)}
                  placeholder="Single actionable takeaway for the next session"
                  className="px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                />
              </label>

              <ScreenshotPanel
                ownerKey={`diary:${editingId || draftId}`}
                onCountChange={setScreenshotCount}
                title="Session Chart Snapshots"
              />
            </div>

            <div className="px-gutter-lg py-gutter-md border-t border-light-outline-variant bg-light-surface-container-low flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="px-gutter-md py-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary border border-light-primary rounded-sm font-label text-label-lg hover:bg-light-primary-container"
              >
                {editingId ? 'Save Changes' : 'Save Entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      {settings && (
        <CoachDebriefPanel
          open={coachOpen}
          periodLabel={
            reviewMode === 'weekly' ? `Week of ${wkStart} to ${wkEnd}` : 'Recent Diary & Reviews'
          }
          trades={
            reviewMode === 'weekly'
              ? trades.filter((t) => t.date >= wkStart && t.date <= wkEnd)
              : trades
          }
          diaryEntries={
            reviewMode === 'weekly'
              ? entries.filter((d) => d.date >= wkStart && d.date <= wkEnd)
              : entries
          }
          missedTrades={missedTrades}
          lifeIndexEntries={lifeIndexEntries}
          dailyReviews={dailyReviews}
          weeklyReviews={weeklyReviews}
          settings={settings}
          activeSystem="all"
          onClose={() => setCoachOpen(false)}
          onOpenTrade={onOpenTrade}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
