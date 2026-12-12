import { CATEGORY_META, isTrackable, tagLabel, type GuideEntry } from '../../lib/guides';
import { Chip, ShieldedText, SpoilerBadge, TickButton } from './GuideBits';

interface Props {
  entry: GuideEntry;
  done: boolean;
  shielded: boolean;
  onOpen: () => void;
  onToggleDone: () => void;
  onReveal: () => void;
  onPickTag: (tag: string) => void;
  onPickArea: (area: string) => void;
}

/** One entry in a grid. The title button stretches over the whole card (after:inset-0); every other control sits above it (z-10). */
export function GuideCard({ entry, done, shielded, onOpen, onToggleDone, onReveal, onPickTag, onPickArea }: Props) {
  const meta = CATEGORY_META[entry.category];
  const tracks = isTrackable(entry.category);
  const tags = entry.tags.filter((t) => !/^chapter-\d$/.test(t)).slice(0, 2);
  return (
    <article
      className="glass-card-static relative flex flex-col gap-2 rounded-xl p-4 transition-all duration-200 hover:-translate-y-0.5 hover:brightness-110"
      style={{ borderColor: done ? `${meta.color}66` : undefined, boxShadow: done ? `0 0 18px ${meta.color}22` : undefined }}
      data-guide={entry.id}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-orbitron font-black text-micro tracking-widest" style={{ color: meta.color }}>
          {meta.icon} {meta.singular.toUpperCase()}
        </span>
        <span className="flex items-center gap-2">
          <SpoilerBadge spoiler={entry.spoiler} />
          {tracks && (
            <TickButton done={done} color={meta.color} onToggle={onToggleDone} label={done ? `Unmark ${entry.title}` : `Mark ${entry.title} as ${meta.tracks}`} />
          )}
        </span>
      </div>
      <h3 className="font-orbitron font-black text-[0.9375rem] leading-snug text-white">
        <button type="button" onClick={onOpen} className="text-left after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-neonCyan">
          {entry.title}
        </button>
      </h3>
      <ShieldedText shielded={shielded} onReveal={onReveal}>
        <p className="text-[0.9375rem] leading-snug text-white/60 line-clamp-3">{entry.summary}</p>
      </ShieldedText>
      {(entry.area || tags.length > 0) && (
        <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
          {entry.area && <Chip color={meta.color} onClick={() => onPickArea(entry.area as string)} title={`More in ${entry.area}`}>{entry.area}</Chip>}
          {tags.map((t) => <Chip key={t} onClick={() => onPickTag(t)} title={`Everything tagged ${tagLabel(t)}`} color="#9ca3af">#{tagLabel(t)}</Chip>)}
        </div>
      )}
    </article>
  );
}
