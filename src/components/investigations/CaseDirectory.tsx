import { REGIONS, STATUSES, STATUS_META, filterCases, isShielded, sortCases, statusCounts } from '../../lib/investigations';
import type { CaseFilters, Investigation, Region, SpoilerPref, CaseStatus } from '../../lib/investigations';
import { StatusChip, fieldCls } from './shared';
import { timeAgo } from '../../lib/timeAgo';

interface Props {
  cases: Investigation[];
  counts: Record<string, number>;
  filters: CaseFilters;
  onFilters: (f: CaseFilters) => void;
  spoilerPref: SpoilerPref;
  onSpoilerPref: (p: SpoilerPref) => void;
  revealed: Set<string>;
  onReveal: (id: string) => void;
  selectedSlug: string | null;
  onOpen: (c: Investigation) => void;
}

export default function CaseDirectory({ cases, counts, filters, onFilters, spoilerPref, onSpoilerPref, revealed, onReveal, selectedSlug, onOpen }: Props) {
  const shown = sortCases(filterCases(cases, filters));
  const per = statusCounts(cases);
  const hiding = spoilerPref === 'hide';

  return (
    <section aria-labelledby="inv-dir">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <h2 id="inv-dir" className="font-orbitron text-xl text-white">Case Directory <span className="text-gray-500 text-base">({shown.length}/{cases.length})</span></h2>
        <button
          type="button"
          role="switch"
          aria-checked={hiding}
          onClick={() => onSpoilerPref(hiding ? 'show' : 'hide')}
          className={`inv-btn inline-flex items-center gap-2 min-h-[44px] px-4 rounded-lg border-2 font-orbitron font-bold uppercase tracking-wider text-xs ${hiding ? 'border-neonYellow text-neonYellow' : 'border-white/30 text-gray-300'}`}
          title="Ending-tagged cases and clues stay blurred until you click them"
        >
          <span aria-hidden>{hiding ? '🙈' : '👁'}</span>{hiding ? 'Reveal Ending Spoilers' : 'Hide Ending Spoilers'}
        </button>
      </div>

      <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Filter by status">
        {(['all', ...STATUSES] as (CaseStatus | 'all')[]).map((s) => {
          const on = filters.status === s;
          const color = s === 'all' ? '#ffffff' : STATUS_META[s].color;
          return (
            <button key={s} type="button" aria-pressed={on} onClick={() => onFilters({ ...filters, status: s })}
              className="inv-btn min-h-[44px] px-4 rounded-lg border-2 font-orbitron font-bold uppercase tracking-wider text-xs transition-all"
              style={{ color: on ? '#000' : color, background: on ? color : 'transparent', borderColor: color + (on ? 'ff' : '88') }}>
              {s === 'all' ? 'All' : STATUS_META[s].label} <span className="opacity-70">{per[s]}</span>
            </button>
          );
        })}
      </div>

      <div className="grid sm:grid-cols-2 gap-3 mb-6">
        <label className="block">
          <span className="font-rajdhani text-xs text-gray-400 uppercase tracking-wider">Leonida region</span>
          <select className={fieldCls} value={filters.region} onChange={(e) => onFilters({ ...filters, region: e.target.value as Region | 'all' })}>
            <option value="all">All regions</option>
            {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="font-rajdhani text-xs text-gray-400 uppercase tracking-wider">Search cases</span>
          <input className={fieldCls} type="search" placeholder="Gallo, Dalton, bunker..." value={filters.query} onChange={(e) => onFilters({ ...filters, query: e.target.value })} />
        </label>
      </div>

      {shown.length === 0 && (
        <div className="glass-card p-6 text-center font-rajdhani text-gray-300">
          No cases match. Either you are too picky or Leonida is hiding something.
          <div className="mt-3"><button className="inv-btn min-h-[44px] px-4 rounded-lg border-2 border-neonCyan text-neonCyan font-orbitron font-bold uppercase text-xs" onClick={() => onFilters({ status: 'all', region: 'all', query: '' })}>Clear filters</button></div>
        </div>
      )}

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {shown.map((c) => {
          const shield = isShielded(c.spoiler_level, spoilerPref, revealed.has(c.id));
          const on = c.slug === selectedSlug;
          return (
            <article key={c.id} className={`glass-card relative p-5 flex flex-col ${on ? 'ring-2 ring-neonCyan' : ''}`}>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <StatusChip status={c.status} />
                <span className="px-2 py-0.5 rounded border border-white/20 text-gray-300 font-rajdhani font-bold uppercase text-micro">{c.region}</span>
                {c.spoiler_level === 'ending' && <span className="px-2 py-0.5 rounded border border-red-400/70 text-red-300 font-orbitron font-bold uppercase tracking-wider text-micro">Ending spoilers</span>}
              </div>
              <div className={shield ? 'blur-md select-none pointer-events-none' : ''} aria-hidden={shield}>
                <h3 className="font-orbitron text-base text-white leading-snug mb-2">{c.title}</h3>
                <p className="font-rajdhani text-sm text-gray-300 line-clamp-4">{c.summary}</p>
              </div>
              {shield && (
                <button type="button" onClick={() => onReveal(c.id)} className="inv-btn absolute inset-0 flex items-center justify-center rounded-xl bg-black/40 font-orbitron font-bold uppercase tracking-wider text-xs text-neonYellow">
                  Ending spoilers. Click to reveal
                </button>
              )}
              <div className="mt-auto pt-4 flex items-center justify-between gap-3">
                <span className="font-rajdhani text-xs text-gray-400">{counts[c.id] || 0} clue{(counts[c.id] || 0) === 1 ? '' : 's'} · updated {timeAgo(c.updated_at)}</span>
                <button type="button" disabled={shield} onClick={() => onOpen(c)} className="inv-btn min-h-[44px] px-4 rounded-lg border-2 border-neonPink text-neonPink hover:bg-neonPink/10 font-orbitron font-bold uppercase tracking-wider text-xs disabled:opacity-30">
                  {on ? 'On the board' : 'Open the board'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
