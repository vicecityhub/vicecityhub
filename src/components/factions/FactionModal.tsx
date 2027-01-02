import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KIND_META, SECRET_META, correctionHref, fmtDate, isSecretShielded, neighbors, secretKey, type Faction, type ShieldLevel } from '../../lib/factions';
import { Chip, ShieldedText, SpoilerBadge } from '../guides/GuideBits';
import { FactionVisual } from './FactionEmblem';

interface Props {
  faction: Faction;
  /** the list the visitor was browsing: previous/next walk through it */
  list: Faction[];
  shield: ShieldLevel;
  /** secret keys (see secretKey) the visitor already opened this visit */
  revealed: ReadonlySet<string>;
  onClose: () => void;
  onOpen: (f: Faction) => void;
  onReveal: (key: string) => void;
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

function Section({ title, color, children }: { title: string; color: string; children: ReactNode }) {
  return (
    <section className="mb-5">
      <h3 className="mb-2 font-orbitron text-micro font-black tracking-widest" style={{ color }}>{title}</h3>
      {children}
    </section>
  );
}

/** The dossier: focus moves in and is kept in, Esc closes, arrows walk the list, focus returns to where it was. */
export function FactionModal({ faction: f, list, shield, revealed, onClose, onOpen, onReveal }: Props) {
  const meta = KIND_META[f.kind];
  const box = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | undefined>(undefined);
  const { prev, next } = neighbors(list, f.id);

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

  // PREV/NEXT keep this component mounted: start the next dossier at the top and forget "LINK COPIED" of the previous one
  useEffect(() => {
    box.current?.scrollTo?.(0, 0);
    setCopied(false);
  }, [f.id]);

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
    const url = `${window.location.origin}${window.location.pathname}#${f.id}`;
    try { await navigator.clipboard.writeText(url); } catch { window.prompt('Copy this link', url); return; }
    setCopied(true);
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1600);
  };

  const headingId = 'faction-modal-title';

  return (
    <div className="fixed inset-0 z-[800] flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        ref={box} role="dialog" aria-modal="true" aria-labelledby={headingId}
        onClick={(e) => e.stopPropagation()}
        className="glass-card-static slide-in custom-scrollbar flex max-h-[92vh] w-full max-w-2xl flex-col overflow-y-auto rounded-b-none rounded-t-2xl border p-5 sm:rounded-xl sm:p-6"
        style={{ borderColor: `${f.color}55`, boxShadow: `0 0 40px ${f.color}22` }}
      >
        <div className="mb-3 flex items-start justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-orbitron text-micro font-black tracking-widest" style={{ color: f.color }}>{meta.icon} {meta.singular.toUpperCase()}</span>
            <Chip color={f.confidence === 'high' ? '#44ff88' : '#FFE135'} title={f.confidence === 'high' ? 'Several outlets agree on the core facts' : 'Thinner coverage: fewer outlets, or they differ on details'}>
              {f.confidence === 'high' ? 'CROSS-CHECKED' : 'THIN COVERAGE'}
            </Chip>
          </div>
          <button ref={closeBtn} type="button" onClick={onClose} aria-label="Close" className="-mr-1.5 -mt-1.5 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded text-xl font-black leading-none text-white/40 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neonCyan sm:-mr-1 sm:-mt-1 sm:h-8 sm:w-8">
            &times;
          </button>
        </div>

        <figure className="mb-4">
          <FactionVisual faction={f} eager className="rounded-lg border border-white/[0.08]" />
          {f.image && <figcaption className="mt-1.5 text-mini leading-snug text-white/45">{f.image.caption}</figcaption>}
        </figure>

        <h2 id={headingId} className="font-orbitron text-xl font-black leading-tight text-white sm:text-2xl">{f.name}</h2>
        {f.aka && <p className="mt-0.5 text-sm text-white/45">aka {f.aka}</p>}
        <p className="mb-4 mt-2 text-[1.0625rem] italic leading-snug" style={{ color: f.color }}>{f.tagline}</p>

        <dl className="mb-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {[['BASE', f.home], ['TRADE', f.trade]].map(([k, v]) => (
            <div key={k} className="rounded-lg border border-white/[0.07] bg-white/[0.03] px-3 py-2">
              <dt className="font-orbitron text-micro font-black tracking-widest text-white/35">{k}</dt>
              <dd className="text-sm leading-snug text-white/80">{v}</dd>
            </div>
          ))}
        </dl>

        <Section title="WHO THEY ARE" color={f.color}>
          <p className="text-[1.0625rem] leading-relaxed text-white/75">{f.summary}</p>
        </Section>

        <Section title="HISTORY" color={f.color}>
          <div className="space-y-2.5">
            {f.history.map((p, i) => <p key={i} className="text-sm leading-relaxed text-white/65">{p}</p>)}
          </div>
        </Section>

        <Section title={`SECRETS (${f.secrets.length})`} color={f.color}>
          {f.secrets.length === 0 ? (
            <p className="text-sm text-white/45">Nothing on file yet. Rockstar is not talking and neither are the guides.</p>
          ) : (
            <ul className="space-y-3">
              {f.secrets.map((s, i) => {
                const m = SECRET_META[s.kind];
                const key = secretKey(f, i);
                return (
                  <li key={key} className="rounded-lg border border-white/[0.07] bg-white/[0.025] p-3" data-secret={s.kind}>
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <Chip color={m.color}>{m.icon} {m.label}</Chip>
                      <SpoilerBadge spoiler={s.spoiler} />
                    </div>
                    <ShieldedText shielded={isSecretShielded(s, shield, revealed, key)} onReveal={() => onReveal(key)}>
                      <p className="text-sm leading-relaxed text-white/70">{s.text}</p>
                    </ShieldedText>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        {f.hideouts.length > 0 && (
          <Section title={`HIDEOUTS (${f.hideouts.length})`} color={f.color}>
            <ul className="space-y-2.5">
              {f.hideouts.map((h) => (
                <li key={h.name} className="flex gap-2.5 text-sm leading-snug text-white/65">
                  <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 flex-shrink-0 rounded-full" style={{ background: f.color, boxShadow: `0 0 6px ${f.color}` }} />
                  <span>
                    <span className="font-bold text-white/90">{h.name}</span>
                    {h.area && <span className="text-white/40">{' · '}{h.area}</span>}
                    <br />
                    {h.note}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        )}

        <p className="mb-5 text-mini leading-snug text-white/40">
          {f.confidence === 'high'
            ? 'Cross-checked: several outlets agree on the core facts. A detail that rests on one guide or one wiki says so in its text. '
            : "Thin coverage: fewer outlets, or they differ on details. Likely right, not gospel; if the game says otherwise, tell us. "}
          Checked {fmtDate(f.checked)}.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={copyLink} className="btn-neon btn-neon-sm btn-neon-cyan max-sm:min-h-10">{copied ? 'LINK COPIED' : 'COPY LINK'}</button>
          <a href={correctionHref(f)} className="text-micro font-bold tracking-wider text-white/40 underline decoration-white/20 underline-offset-4 transition-colors hover:text-neonPink max-sm:py-2.5">REPORT A CORRECTION</a>
          {list.length > 1 && (
            <span className="ml-auto flex items-center gap-2">
              <button type="button" disabled={!prev} onClick={() => prev && onOpen(prev)} aria-label={prev ? `Previous: ${prev.name}` : 'Previous'} title={prev ? prev.name : undefined} className="btn-neon btn-neon-sm max-sm:min-h-10 disabled:opacity-30">&lsaquo; PREV</button>
              <button type="button" disabled={!next} onClick={() => next && onOpen(next)} aria-label={next ? `Next: ${next.name}` : 'Next'} title={next ? next.name : undefined} className="btn-neon btn-neon-sm max-sm:min-h-10 disabled:opacity-30">NEXT &rsaquo;</button>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
