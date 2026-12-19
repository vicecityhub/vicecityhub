import { createPortal } from 'react-dom';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createClue, removeImages, uploadImage } from '../../lib/investigationsApi';
import {
  CANVAS_H, CANVAS_W, COLORS, DESC_MAX, ITEM_TYPES, MAX_SHAPES, PALETTE, STROKES, TAGS, TEXT_MAX, TITLE_MAX, TYPE_META,
  clueError, emptyDrawing, fitSize, imageFileError, nextFreePosition, renderDrawing, shapeFromDrag, simplifyPoints, drawShape,
} from '../../lib/investigations';
import type { ClueDraft, DrawingDoc, EvidenceItem, ItemType, Shape, Tool, VerificationTag } from '../../lib/investigations';
import { btnCyan, btnGhost, btnPink, fieldCls } from './shared';
import type { Notify } from './shared';

interface Props {
  caseId: string;
  userId: string;
  existing: EvidenceItem[];
  onCreated: (item: EvidenceItem) => void;
  onClose: () => void;
  notify: Notify;
}

type Mode = 'image' | 'grid';
const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'pen', label: 'Pen', key: 'P' }, { id: 'arrow', label: 'Arrow', key: 'A' }, { id: 'circle', label: 'Circle', key: 'C' },
  { id: 'rect', label: 'Rectangle', key: 'R' }, { id: 'text', label: 'Text', key: 'T' },
];

function toBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Your browser could not export the picture. Try a smaller screenshot.'))), 'image/webp', 0.9));
}

/** Modal for building a piece of evidence: a screenshot or a grid blueprint, marked up with vector shapes, then pinned to the board. */
export default function AnnotationStudio({ caseId, userId, existing, onCreated, onClose, notify }: Props) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [base, setBase] = useState<HTMLImageElement | null>(null);
  const [size, setSize] = useState({ w: CANVAS_W, h: CANVAS_H });
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState<string>(COLORS[0]);
  const [stroke, setStroke] = useState<number>(STROKES[1]);
  const [textAt, setTextAt] = useState<{ x: number; y: number } | null>(null);
  const [textVal, setTextVal] = useState('');
  const [form, setForm] = useState<ClueDraft>({ title: '', description: '', item_type: 'screenshot', verification_tag: 'THEORY', map_coords: '', source_url: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const objectUrl = useRef<string | null>(null);
  const pts = useRef<[number, number][]>([]);
  const start = useRef<{ x: number; y: number } | null>(null);
  const textRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const firstRef = useRef<HTMLButtonElement>(null);

  const doc: DrawingDoc = useMemo(() => ({ ...emptyDrawing(mode === 'grid' ? 'grid' : 'image', size.w, size.h), shapes }), [mode, size, shapes]);

  // on open, pull the eye and the keyboard to the studio: scroll it into view and focus its first control
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    panelRef.current?.scrollIntoView({ block: 'center' });
    firstRef.current?.focus({ preventScroll: true });
    return () => { prev?.focus?.({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    if (mode) panelRef.current?.querySelector<HTMLInputElement>('input[type="text"],input:not([type])')?.focus({ preventScroll: true });
  }, [mode]);

  useEffect(() => () => { if (objectUrl.current) URL.revokeObjectURL(objectUrl.current); }, []);

  // paint: background, committed shapes, and the shape being dragged
  useEffect(() => {
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx || !mode) return;
    ctx.clearRect(0, 0, c.width, c.height);
    renderDrawing(ctx as any, doc, base);
    if (draft) drawShape(ctx as any, draft);
  }, [doc, base, draft, mode]);

  const pick = (m: Mode) => {
    setMode(m); setShapes([]); setDraft(null); setError('');
    setForm((f) => ({ ...f, item_type: m === 'grid' ? 'blueprint' : 'screenshot' }));
    if (m === 'grid') { setBase(null); setSize({ w: CANVAS_W, h: CANVAS_H }); }
  };

  const onFile = (file: File | undefined) => {
    if (!file) return;
    const bad = imageFileError(file);
    if (bad) { setError(bad); return; }
    if (shapes.length && !window.confirm('Swap the picture? Your marks will be lost.')) return;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    const url = URL.createObjectURL(file);
    objectUrl.current = url;
    const img = new Image();
    img.onload = () => { pick('image'); setBase(img); setSize(fitSize(img.naturalWidth, img.naturalHeight)); };
    img.onerror = () => setError('That file could not be read as a picture. Try another one.');
    img.src = url;
  };

  const point = (e: React.PointerEvent): [number, number] => {
    const c = canvasRef.current as HTMLCanvasElement;
    const r = c.getBoundingClientRect();
    return [Math.max(0, Math.min(size.w, ((e.clientX - r.left) * size.w) / r.width)), Math.max(0, Math.min(size.h, ((e.clientY - r.top) * size.h) / r.height))];
  };

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (busy || e.button !== 0) return;
    if (shapes.length >= MAX_SHAPES) { notify('error', `That is plenty of ink: ${MAX_SHAPES} marks is the limit. Undo something first.`); return; }
    const [x, y] = point(e);
    if (tool === 'text') { commitText(); setTextAt({ x, y }); setTextVal(''); window.setTimeout(() => textRef.current?.focus(), 0); return; }
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x, y };
    if (tool === 'pen') { pts.current = [[x, y]]; setDraft({ t: 'pen', c: color, w: stroke, pts: [[x, y]] }); }
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!start.current) return;
    const [x, y] = point(e);
    if (tool === 'pen') { pts.current.push([x, y]); setDraft({ t: 'pen', c: color, w: stroke, pts: pts.current.slice() }); }
    else if (tool !== 'text') setDraft(shapeFromDrag(tool, color, stroke, start.current.x, start.current.y, x, y));
  };
  const up = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const [x, y] = point(e);
    let shape: Shape | null = null;
    if (tool === 'pen') shape = { t: 'pen', c: color, w: stroke, pts: simplifyPoints(pts.current.concat([[x, y]])) };
    else if (tool !== 'text') shape = shapeFromDrag(tool, color, stroke, s.x, s.y, x, y);
    setDraft(null);
    if (shape) setShapes((a) => a.concat(shape as Shape));
  };

  const commitText = useCallback(() => {
    const text = textVal.replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX);
    if (textAt && text) setShapes((a) => a.concat({ t: 'text', c: color, w: stroke, x: textAt.x, y: textAt.y, text }));
    setTextAt(null); setTextVal('');
  }, [textAt, textVal, color, stroke]);

  const undo = useCallback(() => setShapes((a) => a.slice(0, -1)), []);
  const clear = () => { if (!shapes.length || window.confirm('Wipe every mark off this picture?')) setShapes([]); };
  const startOver = () => {
    if (shapes.length && !window.confirm('Start over? Your marks on this picture will be lost.')) return;
    setMode(null); setBase(null); setShapes([]); setDraft(null); setTextAt(null); setError('');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.matches?.('input,textarea,select');
      if (e.key === 'Escape') { if (textAt) { setTextAt(null); setTextVal(''); } else if (!busy) onClose(); return; }
      if (typing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
      const t = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
      if (t && !e.ctrlKey && !e.metaKey && !e.altKey) setTool(t.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [textAt, busy, onClose, undo]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !mode) return;
    const problem = clueError(form);
    if (problem) { setError(problem); return; }
    const c = canvasRef.current as HTMLCanvasElement;
    setBusy(true); setError('');
    const uploaded: string[] = [];
    try {
      // 1. the flat picture with the marks burned in: what the card and old browsers show
      const flat = await uploadImage(userId, await toBlob(c), 'flat');
      uploaded.push(flat);
      // 2. for screenshots, the clean picture too, so the marks stay vectors that can be hidden again
      let drawing: DrawingDoc = { ...doc };
      if (mode === 'image' && base) {
        const off = document.createElement('canvas');
        off.width = size.w; off.height = size.h;
        const octx = off.getContext('2d');
        if (!octx) throw new Error('Your browser could not prepare the picture.');
        octx.drawImage(base, 0, 0, size.w, size.h);
        const baseUrl = await uploadImage(userId, await toBlob(off), 'base');
        uploaded.push(baseUrl);
        drawing = { ...doc, base_url: baseUrl };
      }
      const pos = nextFreePosition(existing.map((i) => ({ x: i.coords_x, y: i.coords_y })));
      const item = await createClue({ ...form, caseId, userId, x: pos.x, y: pos.y, media_url: flat, drawing });
      onCreated(item);
      notify('ok', 'Pinned to the board. The other detectives have been notified, in the sense that they can see it.');
      onClose();
    } catch (err: any) {
      if (uploaded.length) removeImages(uploaded).catch(() => undefined); // do not leave orphans behind a failed submit
      setError(err.message || 'Could not save the clue.');
      setBusy(false);
    }
  };

  const set = <K extends keyof ClueDraft>(k: K, v: ClueDraft[K]) => setForm((f) => ({ ...f, [k]: v }));

  return createPortal(
    <div className="fixed inset-0 z-[320] bg-black/80 flex items-center justify-center px-2 pb-2 pt-[76px] sm:px-4 sm:pb-4" role="dialog" aria-modal="true" aria-label="Annotation studio" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy && !shapes.length && !form.title) onClose(); }}>
      <div ref={panelRef} tabIndex={-1} className="w-[min(96vw,76rem)] max-h-[calc(100dvh-92px)] sm:max-h-[calc(100dvh-100px)] flex flex-col rounded-xl border-2 border-neonPink/70 bg-[#0e0b18] shadow-[0_0_40px_rgba(255,16,240,0.25)] outline-none">
        <header className="shrink-0 flex items-center justify-between gap-3 px-4 py-2 border-b border-white/10">
          <h2 className="font-orbitron font-bold uppercase tracking-wider text-base text-white">Annotation Studio</h2>
          <button type="button" className={btnGhost} onClick={onClose} disabled={busy} aria-label="Close the studio">Close</button>
        </header>

        {!mode ? (
          <div className="p-6 grid gap-4 md:grid-cols-2 overflow-y-auto">
            <button ref={firstRef} type="button" onClick={() => fileRef.current?.click()} className="inv-btn text-left rounded-xl border-2 border-neonCyan/60 hover:border-neonCyan bg-black/40 p-5 flex flex-col gap-2">
              <span className="font-orbitron font-bold uppercase tracking-wider text-sm text-neonCyan">▣ Upload a screenshot</span>
              <span className="font-rajdhani text-sm text-gray-300">PNG, JPG or WebP up to 10 MB. Circle the thing everyone scrolled past.</span>
            </button>
            <button type="button" onClick={() => pick('grid')} className="inv-btn text-left rounded-xl border-2 border-neonYellow/60 hover:border-neonYellow bg-black/40 p-5 flex flex-col gap-2">
              <span className="font-orbitron font-bold uppercase tracking-wider text-sm text-neonYellow">▦ Start from a blueprint grid</span>
              <span className="font-rajdhani text-sm text-gray-300">Blank drafting paper for floor plans, route sketches and conspiracies with measurements.</span>
            </button>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Choose a screenshot" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
            {error && <p role="alert" className="md:col-span-2 font-rajdhani text-sm text-red-300">{error}</p>}
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_21rem] overflow-y-auto min-h-0">
            <div className="flex flex-col gap-3 min-w-0">
              <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Drawing tools">
                {TOOLS.map((t) => (
                  <button key={t.id} type="button" onClick={() => setTool(t.id)} aria-pressed={tool === t.id} title={`${t.label} (${t.key})`}
                    className={`inv-btn min-h-[44px] px-3 rounded-lg border-2 font-orbitron font-bold uppercase tracking-wider text-xs ${tool === t.id ? 'border-neonCyan text-neonCyan bg-neonCyan/10' : 'border-white/20 text-gray-300 hover:border-white/50'}`}>{t.label}</button>
                ))}
                <span className="mx-1 h-6 w-px bg-white/15" aria-hidden="true" />
                {PALETTE.map((p) => (
                  <button key={p.id} type="button" onClick={() => setColor(p.hex)} aria-pressed={color === p.hex} aria-label={`${p.label} ink`} title={p.label}
                    className={`inv-btn w-11 h-11 rounded-full border-2 ${color === p.hex ? 'border-white scale-110' : 'border-white/25'}`} style={{ background: p.hex }} />
                ))}
                <span className="mx-1 h-6 w-px bg-white/15" aria-hidden="true" />
                {STROKES.map((w) => (
                  <button key={w} type="button" onClick={() => setStroke(w)} aria-pressed={stroke === w} aria-label={`Stroke width ${w}`} title={`Stroke ${w}`}
                    className={`inv-btn w-11 h-11 rounded-lg border-2 flex items-center justify-center ${stroke === w ? 'border-neonCyan' : 'border-white/20'}`}>
                    <span className="rounded-full bg-white" style={{ width: w + 4, height: w + 4 }} />
                  </button>
                ))}
                <span className="mx-1 h-6 w-px bg-white/15" aria-hidden="true" />
                <button type="button" className={btnGhost} onClick={undo} disabled={!shapes.length || busy}>Undo</button>
                <button type="button" className={btnGhost} onClick={clear} disabled={!shapes.length || busy}>Clear</button>
              </div>
              <div className="relative rounded-lg border-2 border-white/15 overflow-hidden bg-black mx-auto" style={{ aspectRatio: `${size.w} / ${size.h}`, width: `min(100%, calc((100dvh - 300px) * ${size.w / size.h}))` }}>
                <canvas ref={canvasRef} width={size.w} height={size.h} className="block w-full h-full touch-none" style={{ cursor: tool === 'text' ? 'text' : 'crosshair' }}
                  onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { start.current = null; setDraft(null); }} aria-label="Drawing canvas" />
                {textAt && (
                  <input ref={textRef} value={textVal} maxLength={TEXT_MAX} onChange={(e) => setTextVal(e.target.value)} onBlur={commitText} aria-label="Text label"
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitText(); } }}
                    className="absolute font-rajdhani text-sm font-bold px-2 py-1 rounded bg-black/80 border-2 border-neonCyan text-white w-48"
                    style={{ left: `${(textAt.x / size.w) * 100}%`, top: `${(textAt.y / size.h) * 100}%`, maxWidth: '60%' }} placeholder="Type, press Enter" />
                )}
              </div>
              <p className="font-rajdhani text-sm text-gray-400">{shapes.length} of {MAX_SHAPES} marks. Shortcuts: P, A, C, R, T pick a tool, Ctrl+Z undoes.</p>
            </div>

            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 font-rajdhani text-sm text-gray-200">Title
                <input className={fieldCls} value={form.title} maxLength={TITLE_MAX} onChange={(e) => set('title', e.target.value)} placeholder="Watermark matches the Sharktooth poster" required />
              </label>
              <label className="flex flex-col gap-1 font-rajdhani text-sm text-gray-200">What did you find?
                <textarea className={`${fieldCls} min-h-[110px] py-2`} value={form.description} maxLength={DESC_MAX} onChange={(e) => set('description', e.target.value)} placeholder="What it shows, where it came from, why it matters." />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 font-rajdhani text-sm text-gray-200">Type
                  <select className={fieldCls} value={form.item_type} onChange={(e) => set('item_type', e.target.value as ItemType)}>
                    {ITEM_TYPES.map((t) => <option key={t} value={t}>{TYPE_META[t].label}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1 font-rajdhani text-sm text-gray-200">How sure are you?
                  <select className={fieldCls} value={form.verification_tag} onChange={(e) => set('verification_tag', e.target.value as VerificationTag)}>
                    {TAGS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
              </div>
              <label className="flex flex-col gap-1 font-rajdhani text-sm text-gray-200">Map location (optional)
                <input className={fieldCls} value={form.map_coords} maxLength={160} onChange={(e) => set('map_coords', e.target.value)} placeholder="Ocean Drive, Vice City or 25.7N 80.1W" />
              </label>
              <label className="flex flex-col gap-1 font-rajdhani text-sm text-gray-200">Source link (optional)
                <input className={fieldCls} type="url" value={form.source_url} onChange={(e) => set('source_url', e.target.value)} placeholder="https://" />
              </label>
              {error && <p role="alert" className="font-rajdhani text-sm text-red-300">{error}</p>}
              <div className="flex flex-wrap gap-2 mt-1">
                <button type="submit" className={btnPink} disabled={busy}>{busy ? 'Pinning…' : 'Pin to the board'}</button>
                <button type="button" className={btnGhost} onClick={startOver} disabled={busy}>Start over</button>
                {mode === 'image' && <button type="button" className={btnCyan} onClick={() => fileRef.current?.click()} disabled={busy}>Swap picture</button>}
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Choose another screenshot" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
              </div>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
