import { useEffect, useRef, useState } from 'react';
import { parseDrawing, renderDrawing } from '../../lib/investigations';

/**
 * Re-renders the stored vector layer (drawing_json) over its base picture, crisp at any size, with a switch to hide the annotations.
 * The flat composite (media_url) is the fallback when the vector data cannot be drawn.
 */
export default function DrawingView({ drawing, flatUrl, alt }: { drawing: unknown; flatUrl: string | null; alt: string }) {
  const doc = parseDrawing(drawing);
  const ref = useRef<HTMLCanvasElement>(null);
  const [base, setBase] = useState<HTMLImageElement | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [annotations, setAnnotations] = useState(true);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setBase(null);
    if (!doc) { setState('failed'); return; }
    if (doc.bg === 'grid') { setState('ready'); return; }
    setState('loading');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { setBase(img); setState('ready'); };
    img.onerror = () => setState('failed');
    img.src = doc.base_url as string;
    return () => { img.onload = null; img.onerror = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.base_url, doc?.bg]);

  useEffect(() => {
    const c = ref.current;
    if (!c || !doc || state !== 'ready') return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    renderDrawing(ctx as any, doc, base, { annotations });
  }, [doc, base, state, annotations]);

  if (!doc || state === 'failed') {
    return flatUrl ? <img src={flatUrl} alt={alt} loading="lazy" className="w-full rounded-lg border border-white/10" /> : null;
  }
  return (
    <figure>
      <div className={`rounded-lg border border-white/10 bg-black ${zoomed ? 'overflow-auto max-h-[70vh]' : ''}`}>
        <canvas ref={ref} width={doc.w} height={doc.h} role="img" aria-label={alt} onClick={() => setZoomed((z) => !z)}
          className={zoomed ? 'max-w-none cursor-zoom-out' : 'w-full h-auto cursor-zoom-in'} style={zoomed ? { width: doc.w } : undefined} />
      </div>
      {state === 'loading' && <p className="font-rajdhani text-xs text-gray-400 mt-1">Loading the picture...</p>}
      <figcaption className="flex flex-wrap items-center gap-3 mt-2 font-rajdhani text-xs text-gray-300">
        <label className="inline-flex items-center gap-2 min-h-[32px]"><input type="checkbox" checked={annotations} onChange={(e) => setAnnotations(e.target.checked)} />Show annotations ({doc.shapes.length})</label>
        <button type="button" className="inv-btn underline min-h-[32px]" onClick={() => setZoomed((z) => !z)}>{zoomed ? 'Fit to width' : 'Actual size'}</button>
        {flatUrl && <a className="underline min-h-[32px] inline-flex items-center" href={flatUrl} target="_blank" rel="noopener noreferrer">Open full-resolution image</a>}
      </figcaption>
    </figure>
  );
}
