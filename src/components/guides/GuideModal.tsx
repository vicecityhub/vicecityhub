import { useEffect, useRef, useState } from 'react';
import { CATEGORY_META, correctionHref, fmtDate, isTrackable, missionKey, neighbors, tagLabel, type GuideEntry, type GuidesData } from '../../lib/guides';
import { Chip, ShieldedText, SpoilerBadge } from './GuideBits';

interface Props {
  entry: GuideEntry;
  /** the list the visitor was browsing: previous/next walk through it */
  list: GuideEntry[];
  index: GuidesData['missionIndex'];
  done: boolean;
  shielded: boolean;
  onClose: () => void;
  onOpen: (e: GuideEntry) => void;
  onToggleDone: () => void;
  onReveal: () => void;
  onPickTag: (tag: string) => void;
  onPickArea: (area: string) => void;
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Full entry in a dialog: focus moves in and is kept in, Esc closes, arrows walk the list, focus returns to where it was. */
export function GuideModal({ entry, list, index, done, shielded, onClose, onOpen, onToggleDone, onReveal, onPickTag, onPickArea }: Props) {
  const meta = CATEGORY_META[entry.category];
  const box = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | undefined>(undefined);
  const { prev, next } = neighbors(list, entry.id);

  // focus in on open, back out on close; the page behind does not scroll meanwhile
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtn.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.();
      window.clearTimeout(copyTimer.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') { ev.preventDefault(); onClose(); return; }
      if (ev.key === 'ArrowLeft' && prev) { ev.preventDefault(); onOpen(prev); return; }
      if (ev.key === 'ArrowRight' && next) { ev.preventDefault(); onOpen(next); return; }
      if (ev.key === 'Tab' && box.current) {
        const els = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (!els.length) return;
        const first = els[0]; const last = els[els.length - 1];
        const at = document.activeElement;
        if (ev.shiftKey && (at === first || !box.current.contains(at))) { ev.preventDefault(); last.focus(); }
        else if (!ev.shiftKey && (at === last || !box.current.contains(at))) { ev.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onOpen, prev, next]);

  const copyLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}#${entry.id}`;
    try { await navigator.clipboard.writeText(url); } catch { window.prompt('Copy this link', url); return; }
    setCopied(true);
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1600);
  };

  const chapter = entry.category === 'walkthrough' && entry.chapter ? index.find((c) => c.chapter === entry.chapter) : null;
  const position = chapter ? chapter.missions.findIndex((m) => missionKey(m) === missionKey(entry.title)) + 1 : 0;
  const tracks = isTrackable(entry.category);
  const headingId = 'guide-modal-title';

  return (
    <div className="fixed inset-0 z-[800] flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        ref={box} role="dialog" aria-modal="true" aria-labelledby={headingId}
        onClick={(e) => e.stopPropagation()}
        className="glass-card-static slide-in custom-scrollbar flex max-h-[92vh] w-full max-w-2xl flex-col overflow-y-auto rounded-b-none rounded-t-2xl border p-5 sm:rounded-xl sm:p-6"
        style={{ borderColor: `${meta.color}55`, boxShadow: `0 0 40px ${meta.color}22` }}
      >
        <div className="mb-3 flex items-start justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-orbitron text-micro font-black tracking-widest" style={{ color: meta.color }}>{meta.icon} {meta.singular.toUpperCase()}</span>
            {chapter && position > 0 && <Chip color="#9ca3af">CHAPTER {chapter.chapter} &middot; MISSION {position} OF {chapter.missions.length}</Chip>}
            {entry.area && <Chip color={meta.color} onClick={() => onPickArea(entry.area as string)} title={`More in ${entry.area}`}>{entry.area}</Chip>}
            <SpoilerBadge spoiler={entry.spoiler} />
          </div>
          <button ref={closeBtn} type="button" onClick={onClose} aria-label="Close" className="-mr-1.5 -mt-1.5 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded text-xl font-black leading-none text-white/40 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neonCyan sm:-mr-1 sm:-mt-1 sm:h-8 sm:w-8">
            &times;
          </button>
        </div>

        <h2 id={headingId} className="mb-4 font-orbitron text-xl font-black leading-tight text-white sm:text-2xl">{entry.title}</h2>

        <ShieldedText shielded={shielded} onReveal={onReveal} className="mb-4">
          <p className="mb-4 text-[1.0625rem] leading-relaxed text-white/75">{entry.summary}</p>
          {entry.details.length > 0 && (
            <>
              <div className="mb-2 font-orbitron text-micro font-black tracking-widest" style={{ color: meta.color }}>WHAT TO KNOW</div>
              <ul className="space-y-2">
                {entry.details.map((d, i) => (
                  <li key={i} className="flex gap-2.5 text-sm leading-snug text-white/65">
                    <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 flex-shrink-0 rounded-full" style={{ background: meta.color, boxShadow: `0 0 6px ${meta.color}` }} />
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </ShieldedText>

        {entry.tags.length > 0 && (
          <div className="mb-4 flex flex-wrap gap-1.5">
            {entry.tags.map((t) => <Chip key={t} color="#9ca3af" onClick={() => onPickTag(t)} title={`Everything tagged ${tagLabel(t)}`}>#{tagLabel(t)}</Chip>)}
          </div>
        )}

        <p className="mb-5 text-mini leading-snug text-white/40">
          {entry.confidence === 'high'
            ? 'Cross-checked: more than one outlet agrees on this. '
            : "Not cross-checked yet: one outlet so far, or the outlets differ on a detail. Likely right, not gospel; if the game says otherwise, tell us. "}
          Checked {fmtDate(entry.checked)}.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {tracks && (
            <button type="button" onClick={onToggleDone} aria-pressed={done} className="btn-neon btn-neon-sm max-sm:min-h-10" style={done ? { background: meta.color, color: '#000', borderColor: meta.color } : { borderColor: meta.color, color: meta.color }}>
              {done ? `✓ ${meta.tracks === 'found' ? 'FOUND' : 'DONE'}` : meta.tracks === 'found' ? 'MARK AS FOUND' : 'MARK AS DONE'}
            </button>
          )}
          <button type="button" onClick={copyLink} className="btn-neon btn-neon-sm btn-neon-cyan max-sm:min-h-10">{copied ? 'LINK COPIED' : 'COPY LINK'}</button>
          <a href={correctionHref(entry)} className="text-micro font-bold tracking-wider text-white/40 underline decoration-white/20 underline-offset-4 transition-colors hover:text-neonPink max-sm:py-2.5">REPORT A CORRECTION</a>
          {list.length > 1 && (
            <span className="ml-auto flex items-center gap-2">
              <button type="button" disabled={!prev} onClick={() => prev && onOpen(prev)} aria-label={prev ? `Previous: ${prev.title}` : 'Previous'} title={prev ? prev.title : undefined} className="btn-neon btn-neon-sm max-sm:min-h-10 disabled:opacity-30">&lsaquo; PREV</button>
              <button type="button" disabled={!next} onClick={() => next && onOpen(next)} aria-label={next ? `Next: ${next.title}` : 'Next'} title={next ? next.title : undefined} className="btn-neon btn-neon-sm max-sm:min-h-10 disabled:opacity-30">NEXT &rsaquo;</button>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
