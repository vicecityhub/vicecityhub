import { CATEGORY_META, type ChapterBlock, type GuideEntry } from '../../lib/guides';
import { Chip, ProgressBar, ShieldedText, SpoilerBadge, TickButton } from './GuideBits';

interface Props {
  blocks: ChapterBlock[];
  /** chapters that are expanded; with `forceOpen` (a search or filter is on) all of them are */
  open: ReadonlySet<number>;
  forceOpen: boolean;
  done: ReadonlySet<string>;
  isShielded: (e: GuideEntry) => boolean;
  onToggleChapter: (chapter: number) => void;
  onOpen: (e: GuideEntry) => void;
  onToggleDone: (id: string) => void;
  onReveal: (id: string) => void;
}

const color = CATEGORY_META.walkthrough.color;

/** The story, chapter by chapter, in play order. Missions we have not written up yet stay in the list as muted "pending" rows. */
export function MissionList({ blocks, open, forceOpen, done, isShielded, onToggleChapter, onOpen, onToggleDone, onReveal }: Props) {
  return (
    <div className="space-y-4">
      {blocks.map((b) => {
        const isOpen = forceOpen || open.has(b.chapter);
        const doneHere = b.rows.filter((r) => r.entry && done.has(r.entry.id)).length;
        const covered = b.rows.filter((r) => r.entry).length;
        const panelId = `chapter-${b.chapter}-missions`;
        return (
          <section key={b.chapter} className="glass-card-static overflow-hidden rounded-xl" aria-label={`Chapter ${b.chapter}`}>
            <h2>
              <button
                type="button" aria-expanded={isOpen} aria-controls={panelId} onClick={() => onToggleChapter(b.chapter)}
                className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neonCyan"
              >
                <span className="font-orbitron text-xs font-black tracking-widest" style={{ color }}>CHAPTER {b.chapter}</span>
                <span className="text-mini font-bold text-white/45">{b.covered}/{b.total} write-ups</span>
                <span className="ml-auto flex items-center gap-3">
                  <span className="text-mini font-bold text-neonCyan">{doneHere}/{covered} done</span>
                  <span aria-hidden="true" className="w-4 text-center text-lg font-black leading-none text-white/40">{isOpen ? '−' : '+'}</span>
                </span>
                <span className="basis-full"><ProgressBar value={doneHere} total={Math.max(covered, 1)} color={color} /></span>
              </button>
            </h2>
            {isOpen && (
              <ol id={panelId} className="border-t border-white/[0.06]">
                {b.rows.map((r) => {
                  const e = r.entry;
                  const pos = String(r.position).padStart(2, '0');
                  if (!e) {
                    return (
                      <li key={r.order} className="flex items-center gap-3 border-t border-white/[0.04] px-4 py-2.5 first:border-t-0 opacity-45">
                        <span className="h-5 w-5 flex-shrink-0 rounded border border-dashed border-white/20" aria-hidden="true" />
                        <span className="w-6 flex-shrink-0 font-orbitron text-micro text-white/30">{pos}</span>
                        <span className="font-orbitron text-[0.9375rem] font-bold text-white/70">{r.name}</span>
                        <span className="ml-auto text-micro font-bold uppercase tracking-widest text-white/35">Write-up pending</span>
                      </li>
                    );
                  }
                  const isDone = done.has(e.id);
                  return (
                    <li key={e.id} data-guide={e.id} className="relative flex items-start gap-3 border-t border-white/[0.04] px-4 py-3 first:border-t-0 transition-colors hover:bg-white/[0.04]">
                      <span className="pt-0.5"><TickButton done={isDone} color={color} onToggle={() => onToggleDone(e.id)} label={isDone ? `Unmark ${e.title}` : `Mark ${e.title} as done`} /></span>
                      <span className="w-6 flex-shrink-0 pt-1 font-orbitron text-micro text-white/30">{pos}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h3 className="font-orbitron text-[0.9375rem] font-bold text-white">
                            <button type="button" onClick={() => onOpen(e)} className="text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-neonCyan">
                              {e.title}
                            </button>
                          </h3>
                          {e.spoiler === 'major' && <SpoilerBadge spoiler={e.spoiler} />}
                          {e.area && <Chip color={color}>{e.area}</Chip>}
                        </div>
                        <ShieldedText shielded={isShielded(e)} onReveal={() => onReveal(e.id)} className="mt-1">
                          <p className="line-clamp-2 text-xs leading-snug text-white/50">{e.summary}</p>
                        </ShieldedText>
                      </div>
                      <span aria-hidden="true" className="pt-1 text-lg leading-none text-white/25">&rsaquo;</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        );
      })}
    </div>
  );
}
