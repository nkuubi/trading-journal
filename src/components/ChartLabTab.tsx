import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, ImagePlus, PencilLine, Trash2, X } from 'lucide-react';
import { DiaryEntry, MissedTradeRecord, TradeGrade, TradeRecord } from '../types';
import { SETUP_DEFINITIONS } from '../data/seedTrades';
import { formatSignedR } from '../utils/analytics';
import {
  compressImageFile,
  deleteScreenshot,
  listAllScreenshots,
  saveScreenshot,
  ScreenshotAttachment,
} from '../utils/screenshots';
import {
  deleteScreenshotFromSupabase,
  supabase,
  uploadScreenshotToSupabase,
} from '../utils/supabase';
import { clearPendingDeletes, recordPendingDeletes } from '../utils/storage';
import { ChartMarkupModal } from './ChartMarkupModal';

interface ChartLabTabProps {
  trades: TradeRecord[];
  missedTrades: MissedTradeRecord[];
  diaryEntries: DiaryEntry[];
  onOpenTrade: (tradeId: string) => void;
  onOpenMissedTrade?: (missedId: string) => void;
  onUpdateTradeShotCount: (tradeId: string, count: number) => void;
  onNotify: (msg: string) => void;
}

type SourceFilter = 'all' | 'trade' | 'missed' | 'diary';
type OutcomeFilter = 'all' | 'win' | 'loss' | 'open';

interface EnrichedShot {
  shot: ScreenshotAttachment;
  kind: 'trade' | 'missed' | 'diary' | 'other';
  entityId: string;
  date: string;
  title: string;
  subtitle: string;
  badge?: string;
  outcome?: 'win' | 'loss' | 'open' | 'neutral';
  grade?: TradeGrade;
  instrument?: string;
  notes?: string;
  isExternal?: boolean;
}

export function ChartLabTab({
  trades,
  missedTrades,
  diaryEntries,
  onOpenTrade,
  onOpenMissedTrade,
  onUpdateTradeShotCount,
  onNotify,
}: ChartLabTabProps) {
  const [shots, setShots] = useState<ScreenshotAttachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>('all');
  const [gradeFilter, setGradeFilter] = useState<'all' | TradeGrade>('all');
  const [search, setSearch] = useState('');
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [markupOpen, setMarkupOpen] = useState(false);
  const [attachTradeId, setAttachTradeId] = useState<string>('');
  const [cloudUserId, setCloudUserId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let active = true;
    void client.auth.getSession().then(({ data }) => {
      if (active) setCloudUserId(data.session?.user?.id ?? null);
    });
    const { data: sub } = client.auth.onAuthStateChange((_ev, session) => {
      if (active) setCloudUserId(session?.user?.id ?? null);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const reload = async () => {
    setLoading(true);
    const list = await listAllScreenshots();
    setShots(list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    setLoading(false);
  };

  useEffect(() => {
    void reload();
  }, []);

  useEffect(() => {
    if (!attachTradeId && trades.length > 0) {
      const sorted = trades.slice().sort((a, b) => b.date.localeCompare(a.date));
      setAttachTradeId(sorted[0].id);
    }
  }, [trades, attachTradeId]);

  const enriched = useMemo<EnrichedShot[]>(() => {
    const tradeMap = new Map(trades.map((t) => [t.id, t]));
    const missedMap = new Map(missedTrades.map((m) => [m.id, m]));
    const diaryMap = new Map(diaryEntries.map((d) => [d.id, d]));

    const localItems: EnrichedShot[] = shots.map((shot) => {
      if (shot.ownerKey.startsWith('trade:')) {
        const id = shot.ownerKey.slice(6);
        const t = tradeMap.get(id);
        if (t) {
          return {
            shot,
            kind: 'trade',
            entityId: t.id,
            date: t.date,
            title: `${t.instrument} ${t.direction} (${t.id})`,
            subtitle: `${SETUP_DEFINITIONS[t.setupId]?.name ?? t.setupId} · Grade ${t.grade}`,
            badge: t.status === 'OPEN' ? 'OPEN' : formatSignedR(t.rMultiple, 2),
            outcome: t.status === 'OPEN' ? 'open' : t.rMultiple >= 0 ? 'win' : 'loss',
            grade: t.grade,
            instrument: t.instrument,
            notes: t.notes,
          };
        }
      }
      if (shot.ownerKey.startsWith('missed:')) {
        const id = shot.ownerKey.slice(7);
        const m = missedMap.get(id);
        if (m) {
          return {
            shot,
            kind: 'missed',
            entityId: m.id,
            date: m.date,
            title: `MISSED · ${m.instrument} ${m.direction}`,
            subtitle: `${SETUP_DEFINITIONS[m.setupId]?.name ?? m.setupId} · ${m.reason}`,
            badge: m.outcome === 'Pending' ? 'PENDING' : formatSignedR(m.hypotheticalR, 2),
            outcome: m.outcome === 'Winner' ? 'win' : m.outcome === 'Loser' ? 'loss' : 'neutral',
            instrument: m.instrument,
            notes: m.notes,
          };
        }
      }
      if (shot.ownerKey.startsWith('diary:')) {
        const id = shot.ownerKey.slice(6);
        const d = diaryMap.get(id);
        if (d) {
          return {
            shot,
            kind: 'diary',
            entityId: d.id,
            date: d.date,
            title: d.title,
            subtitle: `Elder Diary · ${d.mood} · ${d.marketRegime}`,
            badge: `${d.impulseRead}`,
            outcome: 'neutral',
            notes: d.lesson || d.body,
          };
        }
      }
      return {
        shot,
        kind: 'other',
        entityId: shot.ownerKey,
        date: shot.createdAt.slice(0, 10),
        title: shot.label || 'Chart Snapshot',
        subtitle: shot.ownerKey,
        outcome: 'neutral',
      };
    });

    const externalItems: EnrichedShot[] = [];
    for (const t of trades) {
      if (!t.chartLinks || t.chartLinks.length === 0) continue;
      t.chartLinks
        .filter((l) => l.isImage)
        .forEach((link, idx) => {
          externalItems.push({
            shot: {
              id: `ext-${t.id}-${idx}`,
              ownerKey: `trade:${t.id}`,
              label: link.label,
              dataUrl: link.url,
              createdAt: `${t.date}T00:00:00.000Z`,
            },
            kind: 'trade',
            entityId: t.id,
            date: t.date,
            title: `${t.instrument} ${t.direction} (${t.id})`,
            subtitle: `${link.label} · Grade ${t.grade} · External URL`,
            badge: t.status === 'OPEN' ? 'OPEN' : formatSignedR(t.rMultiple, 2),
            outcome: t.status === 'OPEN' ? 'open' : t.rMultiple >= 0 ? 'win' : 'loss',
            grade: t.grade,
            instrument: t.instrument,
            notes: t.notes,
            isExternal: true,
          });
        });
    }

    return [...localItems, ...externalItems].sort((a, b) => b.date.localeCompare(a.date));
  }, [shots, trades, missedTrades, diaryEntries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((item) => {
      if (sourceFilter !== 'all' && item.kind !== sourceFilter) return false;
      if (outcomeFilter !== 'all' && item.outcome !== outcomeFilter) return false;
      if (gradeFilter !== 'all' && item.grade !== gradeFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.subtitle} ${item.instrument ?? ''} ${item.notes ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enriched, sourceFilter, outcomeFilter, gradeFilter, search]);

  useEffect(() => {
    if (lightboxIdx === null || markupOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      else if (e.key === 'ArrowRight' && filtered.length > 0) {
        setLightboxIdx((prev) => (prev === null ? null : (prev + 1) % filtered.length));
      } else if (e.key === 'ArrowLeft' && filtered.length > 0) {
        setLightboxIdx((prev) =>
          prev === null ? null : (prev - 1 + filtered.length) % filtered.length
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, markupOpen, filtered.length]);

  const handleQuickUpload = async (file: File) => {
    if (!attachTradeId) {
      onNotify('Select a trade to attach the chart screenshot to.');
      return;
    }
    const dataUrl = await compressImageFile(file);
    const id = `S-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const ownerKey = `trade:${attachTradeId}`;
    const attachment: ScreenshotAttachment = {
      id,
      ownerKey,
      label: file.name || 'Chart Snapshot',
      dataUrl,
      createdAt: new Date().toISOString(),
    };
    const ok = await saveScreenshot(attachment);
    if (!ok) {
      onNotify('Could not save screenshot to browser storage.');
      return;
    }
    const updatedList = await listAllScreenshots();
    setShots(updatedList.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    const newCount = updatedList.filter((s) => s.ownerKey === ownerKey).length;
    onUpdateTradeShotCount(attachTradeId, newCount);
    if (cloudUserId && navigator.onLine) {
      const up = await uploadScreenshotToSupabase(cloudUserId, attachment);
      if (!up.ok && up.error) {
        onNotify(`Saved locally; cloud upload warning: ${up.error}`);
        return;
      }
      onNotify(`Attached & synced chart screenshot to trade ${attachTradeId}.`);
      return;
    }
    onNotify(`Attached chart screenshot to trade ${attachTradeId}.`);
  };

  const handleDeleteShot = async (item: EnrichedShot) => {
    await deleteScreenshot(item.shot.id);
    if (cloudUserId) {
      recordPendingDeletes('screenshots', [item.shot.id]);
      if (navigator.onLine) {
        void deleteScreenshotFromSupabase(cloudUserId, item.shot.id).then((res) => {
          if (res.ok) clearPendingDeletes('screenshots', [item.shot.id]);
        });
      }
    }
    const updatedList = await listAllScreenshots();
    setShots(updatedList.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    if (item.kind === 'trade') {
      const newCount = updatedList.filter((s) => s.ownerKey === item.shot.ownerKey).length;
      onUpdateTradeShotCount(item.entityId, newCount);
    }
    setLightboxIdx(null);
    onNotify('Removed chart snapshot from Chart Lab.');
  };

  const handleMarkupReplace = async (item: EnrichedShot, dataUrl: string) => {
    const updated: ScreenshotAttachment = {
      ...item.shot,
      dataUrl,
    };
    const ok = await saveScreenshot(updated);
    if (!ok) {
      onNotify('Could not save annotated screenshot.');
      return;
    }
    const updatedList = await listAllScreenshots();
    setShots(updatedList.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    if (cloudUserId && navigator.onLine) {
      const up = await uploadScreenshotToSupabase(cloudUserId, updated);
      if (!up.ok && up.error) {
        onNotify(`Saved locally; cloud sync warning: ${up.error}`);
        return;
      }
    }
    onNotify('Saved annotated chart markup.');
  };

  const handleMarkupCopy = async (item: EnrichedShot, dataUrl: string) => {
    const id = `S-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const baseLabel = (item.shot.label || 'Chart Snapshot').replace(/\s*\(marked\)$/i, '');
    const copy: ScreenshotAttachment = {
      id,
      ownerKey: item.shot.ownerKey,
      label: `${baseLabel} (marked)`,
      dataUrl,
      createdAt: new Date().toISOString(),
    };
    const ok = await saveScreenshot(copy);
    if (!ok) {
      onNotify('Could not save annotated copy.');
      return;
    }
    const updatedList = await listAllScreenshots();
    setShots(updatedList.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    if (item.kind === 'trade') {
      const newCount = updatedList.filter((s) => s.ownerKey === item.shot.ownerKey).length;
      onUpdateTradeShotCount(item.entityId, newCount);
    }
    if (cloudUserId && navigator.onLine) {
      const up = await uploadScreenshotToSupabase(cloudUserId, copy);
      if (!up.ok && up.error) {
        onNotify(`Saved copy locally; cloud sync warning: ${up.error}`);
        return;
      }
    }
    setLightboxIdx(0);
    onNotify('Saved annotated chart as a new copy.');
  };

  const activeShot = lightboxIdx !== null ? filtered[lightboxIdx] ?? null : null;

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Filter & Quick Attach Bar */}
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-md flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <div className="flex items-center gap-1 bg-light-surface-container-low border border-light-outline-variant p-1 rounded-sm">
            {([
              ['all', 'All'],
              ['trade', 'Trades'],
              ['missed', 'Missed'],
              ['diary', 'Diary'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSourceFilter(key)}
                className={`px-2.5 py-1 rounded-sm font-label text-label-sm uppercase ${
                  sourceFilter === key
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={outcomeFilter}
            onChange={(e) => setOutcomeFilter(e.target.value as OutcomeFilter)}
            aria-label="Filter by outcome"
            className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-label text-label-sm text-light-on-surface"
          >
            <option value="all">All Outcomes</option>
            <option value="win">Winners</option>
            <option value="loss">Losers</option>
            <option value="open">Open</option>
          </select>

          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value as 'all' | TradeGrade)}
            aria-label="Filter by grade"
            className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-label text-label-sm text-light-on-surface"
          >
            <option value="all">All Grades</option>
            <option value="A">Grade A</option>
            <option value="B">Grade B</option>
            <option value="C">Grade C</option>
          </select>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search symbol or note..."
            className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-sm w-44"
          />
        </div>

        {/* Quick attach to a trade */}
        {trades.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={attachTradeId}
              onChange={(e) => setAttachTradeId(e.target.value)}
              aria-label="Select trade for chart upload"
              className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm text-light-on-surface max-w-[200px]"
            >
              {trades
                .slice()
                .sort((a, b) => b.date.localeCompare(a.date))
                .slice(0, 40)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.id} · {t.instrument} ({t.date})
                  </option>
                ))}
            </select>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleQuickUpload(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-light-primary text-light-on-primary rounded-sm font-label text-label-sm uppercase hover:bg-light-primary-container"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              Attach Chart
            </button>
          </div>
        )}
      </div>

      {/* Gallery Grid */}
      {loading ? (
        <div className="py-12 text-center font-body text-body-md text-light-on-surface-variant">
          Loading Chart Lab gallery...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-light-surface-container-lowest border border-dashed border-light-outline-variant rounded-sm py-14 px-6 text-center flex flex-col items-center gap-2">
          <ImagePlus className="w-7 h-7 text-light-on-surface-variant/70" />
          <p className="font-title text-title-md text-light-on-surface">
            {enriched.length === 0 ? 'No chart screenshots captured yet' : 'No screenshots match current filters'}
          </p>
          <p className="font-body text-xs text-light-on-surface-variant max-w-md">
            Attach chart images using the uploader above, inside any Trade Log drawer, in Setup Checklist, in Elder Diary, or on a Missed Setup. Every snapshot automatically appears here for visual pattern review.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
          {filtered.map((item, idx) => (
            <button
              key={item.shot.id}
              type="button"
              onClick={() => setLightboxIdx(idx)}
              className="group text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-sm overflow-hidden hover:border-light-primary transition-colors flex flex-col"
            >
              <div className="aspect-video w-full bg-light-surface-container overflow-hidden relative">
                <img
                  src={item.shot.dataUrl}
                  alt={item.title}
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-150"
                />
                {item.isExternal && (
                  <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-sm font-mono text-[10px] font-semibold uppercase bg-light-surface-container-lowest/95 text-light-on-surface-variant border border-light-outline-variant">
                    EXT
                  </span>
                )}
                {item.badge && (
                  <span
                    className={`absolute top-2 right-2 px-2 py-0.5 rounded-sm font-mono text-[11px] font-semibold tabular-nums border ${
                      item.outcome === 'win'
                        ? 'bg-success-container text-on-success-container border-success/30'
                        : item.outcome === 'loss'
                          ? 'bg-light-error-container text-light-on-error-container border-light-error/30'
                          : 'bg-light-surface-container-lowest/95 text-light-on-surface border-light-outline-variant'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </div>
              <div className="p-gutter-md flex flex-col gap-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-title text-title-md text-light-on-surface truncate">
                    {item.title}
                  </span>
                  <span className="font-mono text-[11px] text-light-on-surface-variant shrink-0">
                    {item.date}
                  </span>
                </div>
                <span className="font-body text-xs text-light-on-surface-variant truncate">
                  {item.subtitle}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Fullscreen Lightbox */}
      {activeShot && (
        <div
          className="fixed inset-0 z-50 bg-light-on-surface/80 flex items-center justify-center p-4"
          onClick={() => setLightboxIdx(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Chart Lab preview"
        >
          <div
            className="w-full max-w-5xl bg-light-surface-container-lowest border border-light-outline-variant rounded-sm overflow-hidden flex flex-col max-h-[92vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-title text-title-lg text-light-on-surface truncate">
                  {activeShot.title}
                </h3>
                <p className="font-body text-xs text-light-on-surface-variant truncate">
                  {activeShot.date} · {activeShot.subtitle}
                  {activeShot.badge ? ` · ${activeShot.badge}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {activeShot.isExternal ? (
                  <a
                    href={activeShot.shot.dataUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-light-outline-variant rounded-sm font-label text-label-sm uppercase hover:bg-light-surface-container-low"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Image
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => setMarkupOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-light-primary text-light-on-primary rounded-sm font-label text-label-sm uppercase hover:bg-light-primary-container"
                  >
                    <PencilLine className="w-3.5 h-3.5" aria-hidden="true" />
                    Mark Up
                  </button>
                )}
                {activeShot.kind === 'trade' && (
                  <button
                    type="button"
                    onClick={() => {
                      setLightboxIdx(null);
                      onOpenTrade(activeShot.entityId);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-light-outline-variant rounded-sm font-label text-label-sm uppercase hover:bg-light-surface-container-low"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Trade
                  </button>
                )}
                {activeShot.kind === 'missed' && onOpenMissedTrade && (
                  <button
                    type="button"
                    onClick={() => {
                      setLightboxIdx(null);
                      onOpenMissedTrade(activeShot.entityId);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-light-outline-variant rounded-sm font-label text-label-sm uppercase hover:bg-light-surface-container-low"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Missed Setup
                  </button>
                )}
                {!activeShot.isExternal && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteShot(activeShot)}
                    aria-label="Delete screenshot"
                    className="p-1.5 text-light-on-surface-variant hover:text-light-error"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxIdx(null)}
                  aria-label="Close preview"
                  className="p-1.5 text-light-on-surface-variant hover:text-light-on-surface"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-light-surface-container flex items-center justify-center relative overflow-auto p-3 min-h-[260px]">
              <img
                src={activeShot.shot.dataUrl}
                alt={activeShot.title}
                className="max-h-[68vh] max-w-full object-contain rounded-sm"
              />
              {filtered.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIdx((prev) =>
                        prev === null ? null : (prev - 1 + filtered.length) % filtered.length
                      )
                    }
                    aria-label="Previous chart"
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2 bg-light-surface-container-lowest/90 border border-light-outline-variant rounded-sm hover:border-light-primary"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIdx((prev) =>
                        prev === null ? null : (prev + 1) % filtered.length
                      )
                    }
                    aria-label="Next chart"
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 bg-light-surface-container-lowest/90 border border-light-outline-variant rounded-sm hover:border-light-primary"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>

            {activeShot.notes && (
              <div className="px-gutter-lg py-gutter-md border-t border-light-outline-variant bg-light-surface-container-low font-body text-sm text-light-on-surface">
                {activeShot.notes}
              </div>
            )}
          </div>
        </div>
      )}

      {activeShot && !activeShot.isExternal && (
        <ChartMarkupModal
          open={markupOpen}
          imageUrl={activeShot.shot.dataUrl}
          title={activeShot.title}
          onClose={() => setMarkupOpen(false)}
          onSaveReplace={(dataUrl) => handleMarkupReplace(activeShot, dataUrl)}
          onSaveCopy={(dataUrl) => handleMarkupCopy(activeShot, dataUrl)}
        />
      )}
    </div>
  );
}
