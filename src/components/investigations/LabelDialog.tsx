import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { LABEL_MAX, cleanLabel } from '../../lib/investigations';
import { btnCyan, btnGhost, fieldCls } from './shared';

interface Props { title: string; hint: string; initial: string; confirmText: string; onSubmit: (label: string) => void; onCancel: () => void }

/** Asks what a red string means. The Hub's own dialog, because window.prompt looks like a 2009 phishing page. */
export default function LabelDialog({ title, hint, initial, confirmText, onSubmit, onCancel }: Props) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
  const clean = cleanLabel(value);
  return createPortal(
    <div className="fixed inset-0 z-[350] flex items-center justify-center p-4 bg-black/70" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <form className="w-full max-w-md rounded-xl border-2 border-red-500/70 bg-[#0e0b18] p-5 flex flex-col gap-3 shadow-[0_0_30px_rgba(239,68,68,0.3)]" onSubmit={(e) => { e.preventDefault(); if (clean) onSubmit(clean); }}>
        <h2 className="font-orbitron font-bold uppercase tracking-wider text-base text-white">{title}</h2>
        <p className="font-rajdhani text-sm text-gray-300">{hint}</p>
        <input ref={ref} value={value} maxLength={LABEL_MAX} onChange={(e) => setValue(e.target.value)} className={fieldCls} aria-label="String label" placeholder="Same watermark, same night" />
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onCancel}>Cancel</button>
          <button type="submit" className={btnCyan} disabled={!clean}>{confirmText}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
