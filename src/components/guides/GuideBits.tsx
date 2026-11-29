import type { ReactNode } from 'react';
import { spoilerLabel, type Spoiler } from '../../lib/guides';

/** Small label; with onClick it is a filter button (sits above a card's stretched link, hence z-10). */
export function Chip({ children, color = '#ffffff', onClick, title, active }: { children: ReactNode; color?: string; onClick?: () => void; title?: string; active?: boolean }) {
  const style = { color: active ? '#000' : color, borderColor: `${color}55`, background: active ? color : `${color}14` };
  const cls = 'inline-flex items-center text-[10px] font-bold tracking-wide px-2 py-0.5 rounded border leading-tight';
  return onClick ? (
    <button type="button" onClick={onClick} title={title} aria-pressed={!!active} className={`${cls} relative z-10 max-sm:py-1.5 hover:brightness-125 transition`} style={style}>{children}</button>
  ) : (
    <span className={cls} title={title} style={style}>{children}</span>
  );
}

export function SpoilerBadge({ spoiler }: { spoiler: Spoiler }) {
  if (spoiler === 'none') return null;
  const major = spoiler === 'major';
  const c = major ? '#FF3B5C' : '#FFE135';
  return <Chip color={c} title={major ? 'Reveals a major plot event, a death or an ending' : 'Mentions story events'}>{spoilerLabel(spoiler).toUpperCase()}</Chip>;
}

/** The "done / found" box. Sits above a card's stretched link (z-10). */
export function TickButton({ done, color, label, onToggle }: { done: boolean; color: string; label: string; onToggle: () => void }) {
  return (
    <button
      type="button" role="checkbox" aria-checked={done} aria-label={label} title={label} onClick={onToggle}
      className="relative z-10 flex-shrink-0 w-5 h-5 rounded border flex items-center justify-center text-[12px] font-black leading-none transition-all hover:brightness-125 after:absolute after:-inset-2 after:content-['']"
      style={{ borderColor: done ? color : 'rgba(255,255,255,0.28)', background: done ? `${color}30` : 'transparent', color, boxShadow: done ? `0 0 8px ${color}55` : undefined }}
    >
      {done ? '✓' : ''}
    </button>
  );
}

/**
 * Text behind the spoiler shield: blurred, hidden from assistive tech, with one big button on top that lifts the shield for this entry.
 * (A courtesy, not a lock: the text is in the page.)
 */
export function ShieldedText({ shielded, onReveal, children, className = '' }: { shielded: boolean; onReveal: () => void; children: ReactNode; className?: string }) {
  if (!shielded) return <div className={className}>{children}</div>;
  return (
    <div className={`relative min-h-[3.25rem] ${className}`}>
      <div aria-hidden="true" className="select-none pointer-events-none" style={{ filter: 'blur(6px)', opacity: 0.7 }}>{children}</div>
      <button
        type="button" onClick={onReveal}
        className="absolute inset-0 z-10 flex items-center justify-center rounded-md border border-dashed border-neonPink/40 bg-black/30 text-[10px] font-orbitron font-black tracking-widest text-neonPink hover:bg-neonPink/10 transition-colors"
      >
        SPOILER &middot; TAP TO REVEAL
      </button>
    </div>
  );
}

export function ProgressBar({ value, total, color }: { value: number; total: number; color: string }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={value}>
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: color, boxShadow: `0 0 8px ${color}88` }} />
    </div>
  );
}
