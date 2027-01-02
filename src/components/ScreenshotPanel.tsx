import { useCallback, useEffect, useRef, useState } from 'react';
import { Cloud, ImagePlus, PencilLine, Trash2, X } from 'lucide-react';
import {
  compressImageFile,
  deleteScreenshot,
  listScreenshots,
  saveScreenshot,
  ScreenshotAttachment,
} from '../utils/screenshots';
import {
  deleteScreenshotFromSupabase,
  downloadScreenshotDataUrl,
  listRemoteScreenshots,
  supabase,
  uploadScreenshotToSupabase,
} from '../utils/supabase';
import { clearPendingDeletes, recordPendingDeletes } from '../utils/storage';
import { ChartMarkupModal } from './ChartMarkupModal';

interface ScreenshotPanelProps {
  ownerKey?: string;
  onCountChange?: (count: number) => void;
  title?: string;
  /** Optional staged mode for attaching pre-trade screenshots before a trade ID exists */
  stagedItems?: ScreenshotAttachment[];
  onStagedChange?: (items: ScreenshotAttachment[]) => void;
}

export function ScreenshotPanel({
  ownerKey = '',
  onCountChange,
  title = 'Chart Screenshots',
  stagedItems,
  onStagedChange,
}: ScreenshotPanelProps) {
  const isStaged = Array.isArray(stagedItems) && typeof onStagedChange === 'function';
  const [storedItems, setStoredItems] = useState<ScreenshotAttachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<ScreenshotAttachment | null>(null);
  const [markupOpen, setMarkupOpen] = useState(false);
  const [cloudUserId, setCloudUserId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<ScreenshotAttachment[]>([]);

  const items = isStaged ? stagedItems : storedItems;
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Track active Supabase user transparently so Storage sync works across all views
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

  // Load IndexedDB items & hydrate any missing images from Supabase Storage
  useEffect(() => {
    if (isStaged || !ownerKey) return;
    let active = true;

    const load = async () => {
      const localList = await listScreenshots(ownerKey);
      if (!active) return;
      setStoredItems(localList);

      if (!cloudUserId) return;
      const remoteRes = await listRemoteScreenshots(cloudUserId, ownerKey);
      if (!active || !remoteRes.ok || !remoteRes.data) return;

      const localIds = new Set(localList.map((i) => i.id));
      const missingRemote = remoteRes.data.filter((r) => !localIds.has(r.id));
      if (missingRemote.length === 0) return;

      const downloaded: ScreenshotAttachment[] = [];
      for (const meta of missingRemote) {
        const dl = await downloadScreenshotDataUrl(meta.storage_path);
        if (!active || !dl.ok || !dl.data) continue;
        const att: ScreenshotAttachment = {
          id: meta.id,
          ownerKey: meta.owner_key,
          label: meta.label,
          dataUrl: dl.data,
          createdAt: meta.created_at,
        };
        await saveScreenshot(att);
        downloaded.push(att);
      }

      if (!active || downloaded.length === 0) return;
      const merged = [...downloaded, ...localList].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
      setStoredItems(merged);
      onCountChange?.(merged.length);
    };

    void load();
    return () => {
      active = false;
    };
  }, [ownerKey, isStaged, cloudUserId, onCountChange]);

  const ingestFiles = useCallback(
    async (files: File[]) => {
      const imageFiles = files.filter((f) => f.type.startsWith('image/'));
      if (imageFiles.length === 0) return;
      setBusy(true);
      try {
        const next = [...itemsRef.current];
        for (const file of imageFiles) {
          const dataUrl = await compressImageFile(file);
          const attachment: ScreenshotAttachment = {
            id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            ownerKey: ownerKey || 'staged',
            label: file.name || `Chart-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.jpg`,
            dataUrl,
            createdAt: new Date().toISOString(),
          };
          if (isStaged) {
            next.unshift(attachment);
          } else {
            const ok = await saveScreenshot(attachment);
            if (ok) {
              next.unshift(attachment);
              if (cloudUserId) {
                void uploadScreenshotToSupabase(cloudUserId, attachment);
              }
            }
          }
        }
        if (isStaged && onStagedChange) {
          onStagedChange(next);
        } else {
          setStoredItems(next);
          onCountChange?.(next.length);
        }
      } finally {
        setBusy(false);
      }
    },
    [ownerKey, isStaged, onStagedChange, onCountChange, cloudUserId]
  );

  // Global clipboard paste handler while panel is mounted
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const clipItems = Array.from(e.clipboardData?.items || []);
      const files: File[] = [];
      for (const item of clipItems) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void ingestFiles(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [ingestFiles]);

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) void ingestFiles(files);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) void ingestFiles(files);
  };

  const handleDelete = async (id: string) => {
    if (isStaged && onStagedChange) {
      const next = items.filter((item) => item.id !== id);
      onStagedChange(next);
      if (preview?.id === id) setPreview(null);
      return;
    }
    const ok = await deleteScreenshot(id);
    if (!ok) return;
    if (cloudUserId) {
      recordPendingDeletes('screenshots', [id]);
      if (navigator.onLine) {
        void deleteScreenshotFromSupabase(cloudUserId, id).then((res) => {
          if (res.ok) clearPendingDeletes('screenshots', [id]);
        });
      }
    }
    const next = items.filter((item) => item.id !== id);
    setStoredItems(next);
    if (preview?.id === id) setPreview(null);
    onCountChange?.(next.length);
  };

  const handleMarkupReplace = async (target: ScreenshotAttachment, dataUrl: string) => {
    const updated: ScreenshotAttachment = { ...target, dataUrl };
    if (isStaged && onStagedChange) {
      const next = items.map((item) => (item.id === target.id ? updated : item));
      onStagedChange(next);
      setPreview(updated);
      return;
    }
    const ok = await saveScreenshot(updated);
    if (!ok) return;
    if (cloudUserId && navigator.onLine) {
      void uploadScreenshotToSupabase(cloudUserId, updated);
    }
    const next = items.map((item) => (item.id === target.id ? updated : item));
    setStoredItems(next);
    setPreview(updated);
  };

  const handleMarkupCopy = async (target: ScreenshotAttachment, dataUrl: string) => {
    const baseLabel = (target.label || 'Chart').replace(/\s*\(marked\)$/i, '');
    const copy: ScreenshotAttachment = {
      id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ownerKey: target.ownerKey || ownerKey || 'staged',
      label: `${baseLabel} (marked)`,
      dataUrl,
      createdAt: new Date().toISOString(),
    };
    if (isStaged && onStagedChange) {
      const next = [copy, ...items];
      onStagedChange(next);
      setPreview(copy);
      return;
    }
    const ok = await saveScreenshot(copy);
    if (!ok) return;
    if (cloudUserId && navigator.onLine) {
      void uploadScreenshotToSupabase(cloudUserId, copy);
    }
    const next = [copy, ...items];
    setStoredItems(next);
    setPreview(copy);
    onCountChange?.(next.length);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`p-gutter-md border rounded-sm flex flex-col gap-gutter-sm transition-colors ${
        dragging
          ? 'bg-light-secondary-container/40 border-light-primary border-dashed'
          : 'bg-light-surface-container-low border-light-outline-variant'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-label text-label-sm uppercase text-light-primary">
          {title} ({items.length})
          {cloudUserId && !isStaged && (
            <Cloud className="w-3.5 h-3.5 text-success" aria-label="Synced to Supabase Storage" />
          )}
        </span>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleFileInput}
          className="hidden"
          aria-label="Attach chart screenshot"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-sm text-light-primary hover:border-light-primary disabled:opacity-50"
        >
          <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
          {busy ? 'Compressing…' : 'Attach Chart'}
        </button>
      </div>

      {items.length === 0 ? (
        <p className="font-body text-xs text-light-on-surface-variant">
          Drop chart images here, press <kbd className="px-1 py-0.5 border border-light-outline-variant rounded-sm font-mono text-[10px]">Ctrl/Cmd+V</kbd> to paste a screenshot, or click Attach Chart.
          {cloudUserId ? ' Syncs securely to your private Supabase Storage bucket.' : ' Saved locally in IndexedDB for offline review.'}
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="group relative border border-light-outline-variant rounded-sm overflow-hidden bg-light-surface-container-lowest"
            >
              <button
                type="button"
                onClick={() => setPreview(item)}
                className="block w-full aspect-video overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
                title={`View ${item.label}`}
              >
                <img
                  src={item.dataUrl}
                  alt={item.label}
                  className="w-full h-full object-cover"
                />
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(item.id)}
                aria-label={`Remove screenshot ${item.label}`}
                className="absolute top-1 right-1 p-1 bg-light-surface-container-lowest/90 text-light-error border border-light-outline-variant rounded-sm opacity-90 hover:bg-light-error-container"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
              </button>
              <div className="px-1.5 py-1 font-mono text-[10px] text-light-on-surface-variant truncate">
                {item.label}
              </div>
            </div>
          ))}
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            onClick={() => setPreview(null)}
            className="fixed inset-0 bg-light-on-surface/75"
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={preview.label}
            className="relative z-10 max-w-4xl max-h-[90vh] bg-light-surface-container-lowest border border-light-outline-variant rounded-sm flex flex-col overflow-hidden"
          >
            <div className="px-gutter-md py-gutter-sm border-b border-light-outline-variant flex items-center justify-between gap-2">
              <span className="font-mono text-mono-sm text-light-on-surface truncate">
                {preview.label}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setMarkupOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-light-primary text-light-on-primary rounded-sm font-label text-label-sm uppercase hover:bg-light-primary-container"
                >
                  <PencilLine className="w-3.5 h-3.5" aria-hidden="true" />
                  Mark Up
                </button>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  aria-label="Close image preview"
                  className="p-1 border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="overflow-auto p-2 bg-light-surface-container-low">
              <img
                src={preview.dataUrl}
                alt={preview.label}
                className="max-w-full max-h-[75vh] object-contain mx-auto block"
              />
            </div>
          </div>
        </div>
      )}

      {preview && (
        <ChartMarkupModal
          open={markupOpen}
          imageUrl={preview.dataUrl}
          title={preview.label}
          onClose={() => setMarkupOpen(false)}
          onSaveReplace={(dataUrl) => handleMarkupReplace(preview, dataUrl)}
          onSaveCopy={(dataUrl) => handleMarkupCopy(preview, dataUrl)}
        />
      )}
    </div>
  );
}
