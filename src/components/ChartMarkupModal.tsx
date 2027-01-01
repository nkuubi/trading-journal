import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Copy,
  Download,
  Minus,
  MoveRight,
  Pencil,
  Redo2,
  Save,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';

export type MarkupTool = 'line' | 'hline' | 'arrow' | 'rect' | 'pen' | 'text';

interface Point {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

type MarkupShape =
  | {
      type: 'line' | 'arrow' | 'rect';
      start: Point;
      end: Point;
      color: string;
      width: number;
      dashed: boolean;
    }
  | {
      type: 'hline';
      y: number;
      color: string;
      width: number;
      dashed: boolean;
      label?: string;
    }
  | {
      type: 'pen';
      points: Point[];
      color: string;
      width: number;
      dashed: boolean;
    }
  | {
      type: 'text';
      pos: Point;
      text: string;
      color: string;
      width: number;
    };

const TOOLS: Array<{ id: MarkupTool; label: string; icon: typeof Minus; hint: string }> = [
  { id: 'arrow', label: 'Arrow', icon: MoveRight, hint: 'Drag to draw arrow' },
  { id: 'line', label: 'Line', icon: ArrowUpRight, hint: 'Drag to draw trendline' },
  { id: 'hline', label: 'Level', icon: Minus, hint: 'Click to place horizontal level' },
  { id: 'rect', label: 'Zone', icon: Square, hint: 'Drag to draw highlight zone' },
  { id: 'pen', label: 'Draw', icon: Pencil, hint: 'Freehand markup' },
  { id: 'text', label: 'Label', icon: Type, hint: 'Click to add note label' },
];

const COLORS = [
  { hex: '#10b981', name: 'Emerald (Entry / Target)' },
  { hex: '#ef4444', name: 'Red (Stop / Risk)' },
  { hex: '#f59e0b', name: 'Amber (Level / Hook)' },
  { hex: '#06b6d4', name: 'Cyan (Structure)' },
  { hex: '#8b5cf6', name: 'Violet (Divergence)' },
  { hex: '#ffffff', name: 'White' },
  { hex: '#111827', name: 'Ink Black' },
];

const WIDTHS: Array<{ value: number; label: string }> = [
  { value: 2, label: 'S' },
  { value: 3.5, label: 'M' },
  { value: 5.5, label: 'L' },
];

const QUICK_LABELS = ['ENTRY', 'STOP', 'TARGET', 'BE', 'RH', '1-2-3', 'DIV', 'TTE'];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(16,185,129,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function drawShape(
  ctx: CanvasRenderingContext2D,
  shape: MarkupShape,
  w: number,
  h: number,
  scaleFactor: number
) {
  ctx.save();
  const strokeW = Math.max(1.5, shape.width * scaleFactor);
  ctx.strokeStyle = shape.color;
  ctx.fillStyle = shape.color;
  ctx.lineWidth = strokeW;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (shape.type === 'hline') {
    const py = shape.y * h;
    ctx.setLineDash(shape.dashed ? [10 * scaleFactor, 7 * scaleFactor] : []);
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(w, py);
    ctx.stroke();
    if (shape.label) {
      ctx.setLineDash([]);
      const fontSize = Math.max(12, Math.round(13 * scaleFactor));
      ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      const metrics = ctx.measureText(shape.label);
      const padX = 6 * scaleFactor;
      const boxH = fontSize + 8 * scaleFactor;
      const boxW = metrics.width + padX * 2;
      const bx = 10 * scaleFactor;
      const by = py - boxH / 2;
      ctx.fillStyle = hexToRgba('#0f172a', 0.86);
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeStyle = shape.color;
      ctx.lineWidth = Math.max(1, 1.5 * scaleFactor);
      ctx.strokeRect(bx, by, boxW, boxH);
      ctx.fillStyle = shape.color === '#111827' ? '#ffffff' : shape.color;
      ctx.textBaseline = 'middle';
      ctx.fillText(shape.label, bx + padX, py);
    }
    ctx.restore();
    return;
  }

  if (shape.type === 'line') {
    ctx.setLineDash(shape.dashed ? [10 * scaleFactor, 7 * scaleFactor] : []);
    ctx.beginPath();
    ctx.moveTo(shape.start.x * w, shape.start.y * h);
    ctx.lineTo(shape.end.x * w, shape.end.y * h);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (shape.type === 'arrow') {
    const x1 = shape.start.x * w;
    const y1 = shape.start.y * h;
    const x2 = shape.end.x * w;
    const y2 = shape.end.y * h;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.max(12, strokeW * 4.2);

    ctx.setLineDash(shape.dashed ? [10 * scaleFactor, 7 * scaleFactor] : []);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headLen * Math.cos(angle - Math.PI / 6),
      y2 - headLen * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      x2 - headLen * Math.cos(angle + Math.PI / 6),
      y2 - headLen * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  if (shape.type === 'rect') {
    const x = Math.min(shape.start.x, shape.end.x) * w;
    const y = Math.min(shape.start.y, shape.end.y) * h;
    const rw = Math.abs(shape.end.x - shape.start.x) * w;
    const rh = Math.abs(shape.end.y - shape.start.y) * h;
    ctx.fillStyle = hexToRgba(shape.color, 0.16);
    ctx.fillRect(x, y, rw, rh);
    ctx.setLineDash(shape.dashed ? [10 * scaleFactor, 7 * scaleFactor] : []);
    ctx.strokeRect(x, y, rw, rh);
    ctx.restore();
    return;
  }

  if (shape.type === 'pen') {
    if (shape.points.length < 2) {
      ctx.restore();
      return;
    }
    ctx.setLineDash(shape.dashed ? [10 * scaleFactor, 7 * scaleFactor] : []);
    ctx.beginPath();
    ctx.moveTo(shape.points[0].x * w, shape.points[0].y * h);
    for (let i = 1; i < shape.points.length; i++) {
      ctx.lineTo(shape.points[i].x * w, shape.points[i].y * h);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (shape.type === 'text') {
    const px = shape.pos.x * w;
    const py = shape.pos.y * h;
    const fontSize = Math.max(13, Math.round((12 + shape.width * 2.2) * scaleFactor));
    ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const metrics = ctx.measureText(shape.text);
    const padX = 7 * scaleFactor;
    const padY = 4 * scaleFactor;
    const boxW = metrics.width + padX * 2;
    const boxH = fontSize + padY * 2;
    const isLightText = shape.color !== '#111827';
    ctx.fillStyle = isLightText ? hexToRgba('#0f172a', 0.84) : hexToRgba('#f8fafc', 0.92);
    ctx.fillRect(px, py - boxH / 2, boxW, boxH);
    ctx.strokeStyle = shape.color;
    ctx.lineWidth = Math.max(1, 1.5 * scaleFactor);
    ctx.strokeRect(px, py - boxH / 2, boxW, boxH);
    ctx.fillStyle = shape.color;
    ctx.textBaseline = 'middle';
    ctx.fillText(shape.text, px + padX, py);
    ctx.restore();
  }
}

interface ChartMarkupModalProps {
  open: boolean;
  imageUrl: string;
  title: string;
  onClose: () => void;
  onSaveReplace: (dataUrl: string) => Promise<void> | void;
  onSaveCopy?: (dataUrl: string) => Promise<void> | void;
}

export function ChartMarkupModal({
  open,
  imageUrl,
  title,
  onClose,
  onSaveReplace,
  onSaveCopy,
}: ChartMarkupModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const textInputRef = useRef<HTMLInputElement>(null);

  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);
  const [tool, setTool] = useState<MarkupTool>('arrow');
  const [color, setColor] = useState('#10b981');
  const [strokeWidth, setStrokeWidth] = useState(3.5);
  const [dashed, setDashed] = useState(false);
  const [levelLabel, setLevelLabel] = useState('');
  const [shapes, setShapes] = useState<MarkupShape[]>([]);
  const [redoStack, setRedoStack] = useState<MarkupShape[]>([]);
  const [draftShape, setDraftShape] = useState<MarkupShape | null>(null);
  const [textAnchor, setTextAnchor] = useState<Point | null>(null);
  const [textValue, setTextValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Load base image once modal opens
  useEffect(() => {
    if (!open || !imageUrl) return;
    let active = true;
    setLoadError(null);
    setShapes([]);
    setRedoStack([]);
    setDraftShape(null);
    setTextAnchor(null);
    setTextValue('');
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      imgRef.current = img;
      const maxDim = 1600;
      const scale = Math.max(img.naturalWidth, img.naturalHeight) > maxDim
        ? maxDim / Math.max(img.naturalWidth, img.naturalHeight)
        : 1;
      setImgSize({
        w: Math.max(1, Math.round(img.naturalWidth * scale)),
        h: Math.max(1, Math.round(img.naturalHeight * scale)),
      });
    };
    img.onerror = () => {
      if (active) setLoadError('Could not load chart image for markup.');
    };
    img.src = imageUrl;
    return () => {
      active = false;
    };
  }, [open, imageUrl]);

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !imgSize) return;
    canvas.width = imgSize.w;
    canvas.height = imgSize.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, imgSize.w, imgSize.h);
    ctx.drawImage(img, 0, 0, imgSize.w, imgSize.h);
    const scaleFactor = Math.max(0.75, Math.min(2.2, imgSize.w / 1000));
    for (const s of shapes) drawShape(ctx, s, imgSize.w, imgSize.h, scaleFactor);
    if (draftShape) drawShape(ctx, draftShape, imgSize.w, imgSize.h, scaleFactor);
  }, [imgSize, shapes, draftShape]);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  useEffect(() => {
    if (textAnchor) {
      const t = window.setTimeout(() => textInputRef.current?.focus(), 0);
      return () => window.clearTimeout(t);
    }
  }, [textAnchor]);

  const commitShape = useCallback((shape: MarkupShape) => {
    setShapes((prev) => [...prev, shape]);
    setRedoStack([]);
  }, []);

  const handleUndo = useCallback(() => {
    setShapes((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r, last]);
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setShapes((s) => [...s, last]);
      return prev.slice(0, -1);
    });
  }, []);

  // Keyboard shortcuts isolated to markup editor
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const inInput =
        e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (textAnchor) {
          setTextAnchor(null);
          setTextValue('');
        } else {
          onClose();
        }
        return;
      }
      if (inInput) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        e.stopPropagation();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, textAnchor, onClose, handleUndo, handleRedo]);

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const commitText = () => {
    if (!textAnchor) return;
    const trimmed = textValue.trim();
    if (trimmed) {
      commitShape({
        type: 'text',
        pos: textAnchor,
        text: trimmed,
        color,
        width: strokeWidth,
      });
    }
    setTextAnchor(null);
    setTextValue('');
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;

    if (tool === 'text') {
      if (textAnchor && textValue.trim()) commitText();
      setTextAnchor(pt);
      setTextValue('');
      return;
    }

    if (tool === 'hline') {
      setDraftShape({
        type: 'hline',
        y: pt.y,
        color,
        width: strokeWidth,
        dashed,
        label: levelLabel.trim() || undefined,
      });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'pen') {
      setDraftShape({
        type: 'pen',
        points: [pt],
        color,
        width: strokeWidth,
        dashed,
      });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    setDraftShape({
      type: tool,
      start: pt,
      end: pt,
      color,
      width: strokeWidth,
      dashed,
    });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draftShape) return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;

    if (draftShape.type === 'hline') {
      setDraftShape({ ...draftShape, y: pt.y });
    } else if (draftShape.type === 'pen') {
      setDraftShape({ ...draftShape, points: [...draftShape.points, pt] });
    } else if (
      draftShape.type === 'line' ||
      draftShape.type === 'arrow' ||
      draftShape.type === 'rect'
    ) {
      setDraftShape({ ...draftShape, end: pt });
    }
  };

  const handlePointerUp = () => {
    if (!draftShape) return;
    if (draftShape.type === 'hline') {
      commitShape(draftShape);
    } else if (draftShape.type === 'pen') {
      if (draftShape.points.length >= 2) commitShape(draftShape);
    } else if (
      draftShape.type === 'line' ||
      draftShape.type === 'arrow' ||
      draftShape.type === 'rect'
    ) {
      const dx = draftShape.end.x - draftShape.start.x;
      const dy = draftShape.end.y - draftShape.start.y;
      if (Math.hypot(dx, dy) > 0.008) commitShape(draftShape);
    }
    setDraftShape(null);
  };

  const exportDataUrl = (
    mime: 'image/jpeg' | 'image/png' = 'image/jpeg',
    extraShape?: MarkupShape
  ): string | null => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !imgSize) return null;
    renderCanvas();
    if (extraShape) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const scaleFactor = Math.max(0.75, Math.min(2.2, imgSize.w / 1000));
        drawShape(ctx, extraShape, imgSize.w, imgSize.h, scaleFactor);
      }
    }
    return mime === 'image/png'
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', 0.88);
  };

  const getPendingTextShape = (): MarkupShape | undefined => {
    if (!textAnchor) return undefined;
    const trimmed = textValue.trim();
    if (!trimmed) return undefined;
    return {
      type: 'text',
      pos: textAnchor,
      text: trimmed,
      color,
      width: strokeWidth,
    };
  };

  const handleSave = async (mode: 'replace' | 'copy') => {
    const pendingText = getPendingTextShape();
    if (pendingText) {
      setShapes((prev) => [...prev, pendingText]);
      setTextAnchor(null);
      setTextValue('');
    }
    const url = exportDataUrl('image/jpeg', pendingText);
    if (!url) return;
    setSaving(true);
    try {
      if (mode === 'copy' && onSaveCopy) {
        await onSaveCopy(url);
      } else {
        await onSaveReplace(url);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = () => {
    const url = exportDataUrl('image/png', getPendingTextShape());
    if (!url) return;
    const safeName = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chart-markup';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}-annotated.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  if (!open) return null;

  const activeToolMeta = TOOLS.find((t) => t.id === tool);

  return (
    <div
      className="fixed inset-0 z-[70] bg-light-on-surface/85 flex items-center justify-center p-2 sm:p-4"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Mark up chart ${title}`}
    >
      <div
        className="w-full max-w-6xl max-h-[94vh] bg-light-surface-container-lowest border border-light-outline-variant rounded-sm flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-gutter-md py-gutter-sm border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2 bg-light-surface-container-low">
          <div className="min-w-0">
            <h3 className="font-title text-title-md text-light-on-surface truncate">
              Chart Markup · {title}
            </h3>
            <p className="font-mono text-[11px] text-light-on-surface-variant truncate">
              {activeToolMeta?.hint}
              {shapes.length > 0 ? ` · ${shapes.length} annotation${shapes.length === 1 ? '' : 's'}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={shapes.length === 0}
              title="Undo (Ctrl/Cmd+Z)"
              aria-label="Undo last annotation"
              className="p-1.5 border border-light-outline-variant rounded-sm hover:border-light-primary disabled:opacity-40"
            >
              <Undo2 className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo (Ctrl/Cmd+Shift+Z)"
              aria-label="Redo annotation"
              className="p-1.5 border border-light-outline-variant rounded-sm hover:border-light-primary disabled:opacity-40"
            >
              <Redo2 className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setShapes([]);
                setRedoStack([]);
              }}
              disabled={shapes.length === 0}
              title="Clear all annotations"
              aria-label="Clear all annotations"
              className="p-1.5 border border-light-outline-variant rounded-sm hover:border-light-error hover:text-light-error disabled:opacity-40"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleDownload}
              title="Download annotated PNG"
              aria-label="Download annotated PNG"
              className="p-1.5 border border-light-outline-variant rounded-sm hover:border-light-primary"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close chart markup editor"
              className="p-1.5 border border-light-outline-variant rounded-sm hover:bg-light-surface-container"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Toolbar */}
        <div className="px-gutter-md py-2 border-b border-light-outline-variant flex flex-wrap items-center gap-x-4 gap-y-2 bg-light-surface-container-lowest">
          {/* Tool Buttons */}
          <div className="flex items-center gap-1 flex-wrap">
            {TOOLS.map((t) => {
              const Icon = t.icon;
              const active = tool === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTool(t.id);
                    if (t.id !== 'text') {
                      setTextAnchor(null);
                      setTextValue('');
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm font-label text-label-sm uppercase border transition-colors ${
                    active
                      ? 'bg-light-primary text-light-on-primary border-light-primary'
                      : 'border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Colors */}
          <div className="flex items-center gap-1.5" role="group" aria-label="Annotation color">
            {COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.name}
                aria-label={c.name}
                aria-pressed={color === c.hex}
                onClick={() => setColor(c.hex)}
                className={`w-5 h-5 rounded-sm border transition-transform ${
                  color === c.hex
                    ? 'scale-110 ring-2 ring-light-primary ring-offset-1 border-light-on-surface'
                    : 'border-light-outline-variant'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>

          {/* Stroke Width & Dash */}
          <div className="flex items-center gap-1">
            {WIDTHS.map((w) => (
              <button
                key={w.value}
                type="button"
                onClick={() => setStrokeWidth(w.value)}
                aria-label={`Stroke width ${w.label}`}
                className={`w-6 h-6 rounded-sm font-mono text-[11px] border ${
                  strokeWidth === w.value
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'border-light-outline-variant text-light-on-surface-variant'
                }`}
              >
                {w.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setDashed((d) => !d)}
              className={`ml-1 px-2 h-6 rounded-sm font-mono text-[10px] uppercase border ${
                dashed
                  ? 'bg-light-primary text-light-on-primary border-light-primary'
                  : 'border-light-outline-variant text-light-on-surface-variant'
              }`}
            >
              {dashed ? 'Dashed' : 'Solid'}
            </button>
          </div>

          {/* Contextual Level Tag */}
          {tool === 'hline' && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <input
                type="text"
                value={levelLabel}
                onChange={(e) => setLevelLabel(e.target.value)}
                placeholder="Level label (e.g. ENTRY)"
                className="px-2 py-1 w-36 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-[11px]"
              />
              {['ENTRY', 'STOP', 'TARGET', 'BE'].map((lbl) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => setLevelLabel(lbl)}
                  className="px-1.5 py-0.5 border border-light-outline-variant rounded-sm font-mono text-[10px] text-light-on-surface-variant hover:border-light-primary hover:text-light-primary"
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}

          {/* Contextual Quick Label Stamps */}
          {tool === 'text' && (
            <div className="flex items-center gap-1 flex-wrap">
              <span className="font-mono text-[10px] uppercase text-light-on-surface-variant mr-1">
                Quick stamp:
              </span>
              {QUICK_LABELS.map((lbl) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => {
                    if (textAnchor) {
                      commitShape({
                        type: 'text',
                        pos: textAnchor,
                        text: lbl,
                        color,
                        width: strokeWidth,
                      });
                      setTextAnchor(null);
                      setTextValue('');
                    } else {
                      setTextValue(lbl);
                    }
                  }}
                  className="px-1.5 py-0.5 border border-light-outline-variant rounded-sm font-mono text-[10px] text-light-on-surface-variant hover:border-light-primary hover:text-light-primary"
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Canvas Workspace */}
        <div className="flex-1 bg-light-surface-container overflow-auto flex items-center justify-center p-3 min-h-[260px]">
          {loadError ? (
            <div className="font-body text-sm text-light-error">{loadError}</div>
          ) : !imgSize ? (
            <div className="font-mono text-xs text-light-on-surface-variant">
              Loading chart canvas…
            </div>
          ) : (
            <div className="relative inline-block leading-none select-none shadow-sm border border-light-outline-variant bg-[#0f172a]">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="block max-w-full max-h-[64vh] w-auto h-auto touch-none cursor-crosshair"
              />
              {textAnchor && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitText();
                  }}
                  className="absolute z-10 flex items-center gap-1 bg-light-surface-container-lowest border border-light-primary rounded-sm p-1 shadow-md"
                  style={{
                    left: `${Math.min(72, textAnchor.x * 100)}%`,
                    top: `${Math.min(88, Math.max(4, textAnchor.y * 100))}%`,
                    transform: 'translateY(-50%)',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    ref={textInputRef}
                    type="text"
                    value={textValue}
                    onChange={(e) => setTextValue(e.target.value)}
                    placeholder="Type label…"
                    className="px-1.5 py-0.5 w-32 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-[11px] text-light-on-surface focus:outline-none focus:border-light-primary"
                  />
                  <button
                    type="submit"
                    className="px-2 py-0.5 bg-light-primary text-light-on-primary rounded-sm font-label text-[10px] uppercase"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTextAnchor(null);
                      setTextValue('');
                    }}
                    aria-label="Cancel label"
                    className="p-0.5 text-light-on-surface-variant hover:text-light-on-surface"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-gutter-md py-gutter-sm border-t border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-light-on-surface-variant">
            Annotations bake into the image and sync to cloud storage automatically when signed in.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-sm uppercase hover:bg-light-surface-container"
            >
              Cancel
            </button>
            {onSaveCopy && (
              <button
                type="button"
                disabled={saving || !imgSize || (shapes.length === 0 && !textValue.trim())}
                onClick={() => void handleSave('copy')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-light-surface-container-lowest border border-light-primary text-light-primary rounded-sm font-label text-label-sm uppercase hover:bg-light-secondary-container/40 disabled:opacity-45"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Save as Copy
              </button>
            )}
            <button
              type="button"
              disabled={saving || !imgSize || (shapes.length === 0 && !textValue.trim())}
              onClick={() => void handleSave('replace')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-light-primary text-light-on-primary rounded-sm font-label text-label-sm uppercase hover:bg-light-primary-container disabled:opacity-45"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              {saving ? 'Saving…' : 'Save & Replace'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
