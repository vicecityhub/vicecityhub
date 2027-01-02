import { KIND_META, spoilerCounts, type Faction } from '../../lib/factions';
import { Chip } from '../guides/GuideBits';
import { FactionVisual } from './FactionEmblem';

interface Props { faction: Faction; onOpen: () => void }

/** One faction in a grid. The name button stretches over the whole card (after:inset-0). The card itself holds no spoiler: the secrets are inside the dossier. */
export function FactionCard({ faction: f, onOpen }: Props) {
  const meta = KIND_META[f.kind];
  const sp = spoilerCounts(f);
  const spoilers = sp.mild + sp.major;
  return (
    <article
      className="glass-card-static group relative flex flex-col overflow-hidden rounded-xl transition-all duration-200 hover:-translate-y-0.5 hover:brightness-110"
      style={{ borderColor: `${f.color}44`, boxShadow: `0 0 0 1px ${f.color}12` }}
      data-faction={f.id}
    >
      <FactionVisual faction={f} />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex min-h-[1.375rem] items-center justify-between gap-2">
          <span className="font-orbitron text-micro font-black tracking-widest" style={{ color: f.color }}>{meta.icon} {meta.singular.toUpperCase()}</span>
          {spoilers > 0 && (
            <Chip color={sp.major ? '#FF3B5C' : '#FFE135'} title={sp.major ? 'The dossier holds major story spoilers (behind the shield)' : 'The dossier mentions story events'}>
              SPOILERS INSIDE
            </Chip>
          )}
        </div>
        <h3 className="font-orbitron text-[0.9375rem] font-black leading-snug text-white">
          <button type="button" onClick={onOpen} className="text-left after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-neonCyan">
            {f.name}
          </button>
        </h3>
        {f.aka && <p className="-mt-1 text-mini text-white/40">aka {f.aka}</p>}
        <p className="line-clamp-3 text-[0.9375rem] leading-snug text-white/60">{f.tagline}</p>
        <dl className="mt-auto grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 pt-1 text-mini leading-snug text-white/60">
          <dt className="font-bold tracking-wider text-white/35">BASE</dt><dd>{f.home}</dd>
          <dt className="font-bold tracking-wider text-white/35">TRADE</dt><dd>{f.trade}</dd>
        </dl>
        <div className="flex items-center justify-between border-t border-white/[0.06] pt-2 text-micro font-bold tracking-wider text-white/40">
          <span>{f.secrets.length} {f.secrets.length === 1 ? 'SECRET' : 'SECRETS'}</span>
          <span>{f.hideouts.length} {f.hideouts.length === 1 ? 'HIDEOUT' : 'HIDEOUTS'}</span>
        </div>
      </div>
    </article>
  );
}
