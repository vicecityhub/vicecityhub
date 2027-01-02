import { imageUrl, type Faction } from '../../lib/factions';

const BASE: string = import.meta.env.BASE_URL || '/';

type EmblemFaction = Pick<Faction, 'monogram' | 'color' | 'kind'>;

/**
 * The stand-in for a picture: a neon crest with the faction's letters. It is drawn, not photographed, on purpose: a faction without
 * an official or supplied picture gets an emblem that looks like an emblem, never a fake screenshot and never a "photo missing" box.
 */
export function FactionEmblem({ faction, className = '' }: { faction: EmblemFaction; className?: string }) {
  const c = faction.color;
  const n = faction.monogram.length;
  const size = n <= 2 ? 38 : n === 3 ? 30 : 24;
  return (
    <div
      aria-hidden="true"
      className={`flex items-center justify-center overflow-hidden ${className}`}
      style={{ background: `radial-gradient(circle at 50% 46%, ${c}38 0%, ${c}12 38%, transparent 72%), linear-gradient(135deg, #0d0d1f 0%, #05050a 100%)` }}
    >
      <div className="absolute inset-0 opacity-[0.16]" style={{ backgroundImage: `repeating-linear-gradient(0deg, ${c} 0, ${c} 1px, transparent 1px, transparent 7px)` }} />
      <svg viewBox="0 0 120 120" className="relative h-[72%] w-auto" style={{ filter: `drop-shadow(0 0 9px ${c}b0)` }} focusable="false">
        {faction.kind === 'gang' && (
          <>
            <polygon points="60,6 106,32 106,88 60,114 14,88 14,32" fill={`${c}1c`} stroke={c} strokeWidth="2.5" strokeLinejoin="round" />
            <polygon points="60,18 95,38 95,82 60,102 25,82 25,38" fill="none" stroke={c} strokeWidth="1" strokeOpacity="0.5" strokeLinejoin="round" />
          </>
        )}
        {faction.kind === 'crew' && (
          <>
            <polygon points="60,5 115,60 60,115 5,60" fill={`${c}1c`} stroke={c} strokeWidth="2.5" strokeLinejoin="round" />
            <polygon points="60,20 100,60 60,100 20,60" fill="none" stroke={c} strokeWidth="1" strokeOpacity="0.5" strokeLinejoin="round" />
          </>
        )}
        {faction.kind === 'other' && (
          <>
            <circle cx="60" cy="60" r="52" fill={`${c}1c`} stroke={c} strokeWidth="2.5" strokeDasharray="10 6" />
            <circle cx="60" cy="60" r="40" fill="none" stroke={c} strokeWidth="1" strokeOpacity="0.5" />
          </>
        )}
        <text x="60" y="60" textAnchor="middle" dominantBaseline="central" fontFamily="Orbitron, sans-serif" fontWeight="900" fontSize={size} fill={c} letterSpacing="1">
          {faction.monogram}
        </text>
      </svg>
    </div>
  );
}

/** The 16:9 picture slot of a card or a dossier: the supplied picture when there is one, the drawn emblem when there is not. */
export function FactionVisual({ faction, eager = false, className = '' }: { faction: Pick<Faction, 'monogram' | 'color' | 'kind' | 'image'>; eager?: boolean; className?: string }) {
  const im = faction.image;
  return (
    <div className={`relative aspect-video w-full overflow-hidden bg-[#05050a] ${className}`} data-visual={im ? 'photo' : 'emblem'}>
      {im ? (
        <img
          src={imageUrl(BASE, im.src)} alt={im.alt} width={im.width} height={im.height}
          loading={eager ? 'eager' : 'lazy'} decoding="async"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      ) : (
        <FactionEmblem faction={faction} className="absolute inset-0 transition-transform duration-500 group-hover:scale-[1.03]" />
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3" style={{ background: 'linear-gradient(180deg, transparent, rgba(5,5,10,0.6))' }} />
    </div>
  );
}
