import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import raw from '../data/factions.json';
import {
  KINDS, KIND_META, SHIELD_LEVELS, applyFilters, fmtDate, getStore, hasNarrowing, hashFor, kindCounts, loadShield, parseHash, pickRandom, queryTokens, saveShield, summarize,
  type Faction, type FactionKind, type FactionsData, type Filters, type HashTarget, type ShieldLevel,
} from '../lib/factions';
import { FactionCard } from '../components/factions/FactionCard';
import { FactionModal } from '../components/factions/FactionModal';

const DATA = raw as unknown as FactionsData;
const BY_ID = new Map(DATA.entries.map((e) => [e.id, e]));
const STATS = summarize(DATA);
const CONTACT = 'vicecityhub@proton.me';

type Tab = FactionKind | 'all';
const TABS: { key: Tab; label: string; icon: string; color: string }[] = [
  { key: 'all', label: 'All', icon: '✶', color: '#ffffff' },
  ...KINDS.map((k) => ({ key: k as Tab, label: KIND_META[k].label, icon: KIND_META[k].icon, color: KIND_META[k].color })),
];
const SHIELD_LABEL: Record<ShieldLevel, { text: string; hint: string }> = {
  off: { text: 'SHOW ALL', hint: 'Show every secret' },
  major: { text: 'HIDE MAJOR', hint: 'Blur the text of major plot spoilers (default)' },
  all: { text: 'HIDE ALL', hint: 'Blur every secret that touches the story' },
};

const readHash = (): HashTarget => { try { return parseHash(window.location.hash, BY_ID); } catch { return { id: null, kind: null }; } };
/** The address follows the state (factions.html#kingfishers opens a dossier); replaceState keeps the browser history clean. */
const writeHash = (h: string) => {
  try { window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + h); } catch { /* embeds without history */ }
};

export default function Factions() {
  const [start] = useState(readHash);
  const [kind, setKind] = useState<Tab>(start.id ? 'all' : start.kind ?? 'all');
  const [openId, setOpenId] = useState<string | null>(start.id);
  const [query, setQuery] = useState('');
  const [shield, setShield] = useState<ShieldLevel>(() => loadShield(getStore()));
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const searchRef = useRef<HTMLInputElement>(null);

  // ---- state changes that also touch the address or the browser's storage
  const choose = useCallback((k: Tab) => { setKind(k); writeHash(hashFor(k, null)); }, []);
  const open = useCallback((f: Faction) => { setOpenId(f.id); writeHash('#' + f.id); }, []);
  const close = useCallback(() => { setOpenId(null); writeHash(hashFor(kind, null)); }, [kind]);
  const chooseShield = (l: ShieldLevel) => { setShield(l); saveShield(getStore(), l); };
  const reveal = useCallback((key: string) => setRevealed((p) => new Set(p).add(key)), []);
  const clearFilters = () => { setQuery(''); choose('all'); };

  // "/" jumps to the search box
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== '/' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      ev.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // the visitor edits the address or follows a link to this very page
  useEffect(() => {
    const onHash = () => {
      const t = readHash();
      if (t.id) setOpenId(t.id);
      else { setOpenId(null); if (t.kind) setKind(t.kind); }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // ---- what is on screen
  const filters: Filters = useMemo(() => ({ kind, query }), [kind, query]);
  const narrowing = hasNarrowing(filters);
  const searching = queryTokens(query).length > 0;
  const list = useMemo(() => applyFilters(DATA.entries, filters), [filters]);
  const counts = useMemo(() => kindCounts(DATA.entries, query), [query]);
  const view: 'overview' | 'grid' = kind === 'all' && !searching ? 'overview' : 'grid';
  const groups = useMemo(() => (view === 'overview' ? KINDS.map((k) => ({ k, items: list.filter((e) => e.kind === k) })).filter((g) => g.items.length) : []), [view, list]);

  const openEntry = openId ? BY_ID.get(openId) || null : null;
  const modalList = useMemo(() => (openEntry && list.some((e) => e.id === openEntry.id) ? list : DATA.entries), [openEntry, list]);

  const randomDossier = () => {
    const f = pickRandom(DATA.entries.filter((e) => e.id !== openId));
    if (f) open(f);
  };

  const onTabKey = (ev: ReactKeyboardEvent, i: number) => {
    const d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    ev.preventDefault();
    const t = TABS[(i + d + TABS.length) % TABS.length];
    choose(t.key);
    document.getElementById(`tab-${t.key}`)?.focus();
  };

  const card = (f: Faction) => <FactionCard key={f.id} faction={f} onOpen={() => open(f)} />;
  const grid = 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3';
  const meta = kind === 'all' ? null : KIND_META[kind];
  const total = DATA.entries.length;

  return (
    <div className="min-h-screen" style={{ background: 'linear-gradient(180deg, #05050a 0%, #0a0a18 100%)' }}>
      {openEntry && (
        <FactionModal faction={openEntry} list={modalList} shield={shield} revealed={revealed} onClose={close} onOpen={open} onReveal={reveal} />
      )}

      {/* HERO */}
      <header className="relative overflow-hidden border-b border-white/[0.07]" style={{ background: 'linear-gradient(135deg, rgba(199,125,255,0.10) 0%, rgba(0,255,255,0.05) 55%, rgba(255,45,120,0.08) 100%)' }}>
        <div className="mx-auto max-w-7xl px-4 py-8 sm:py-10">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <span className="rounded border border-neonCyan/30 bg-neonCyan/10 px-3 py-1 font-orbitron text-micro font-black tracking-widest text-neonCyan">GTA VI</span>
            <span className="rounded border border-neonPink/30 bg-neonPink/10 px-3 py-1 font-orbitron text-micro font-black tracking-widest text-neonPink">LEONIDA STATE</span>
            <span className="text-micro font-bold uppercase text-white/40">Updated: {fmtDate(DATA.updated)}</span>
          </div>
          <h1 className="mb-3 w-fit max-w-full font-orbitron text-3xl font-black tracking-wider sm:text-4xl" style={{ background: 'linear-gradient(90deg,#C77DFF,#00FFFF)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            FACTIONS
          </h1>
          <p className="mb-5 max-w-3xl text-sm leading-relaxed text-white/60">
            Leonida runs on guns, boats and a loose understanding of property law. Meet the people holding all three: who they are, where they hide, what they trade and what you can
            take from them. Written in our own words, behind a spoiler shield, and{' '}
            <span className="font-bold text-neonCyan">honest about the parts of the story the guides never explained</span>.
          </p>
          <div className="mb-5 flex flex-wrap gap-3">
            <button type="button" onClick={randomDossier} className="btn-neon btn-neon-sm max-sm:min-h-10" style={{ borderColor: '#C77DFF', color: '#C77DFF' }}>{'✶'} RANDOM DOSSIER</button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { val: `${STATS.total}`, label: 'Factions', color: '#C77DFF' },
              { val: `${STATS.secrets}`, label: 'Secrets on file', color: '#00FFFF' },
              { val: `${STATS.hideouts}`, label: 'Hideouts', color: '#FFE135' },
              { val: `${STATS.theories}`, label: 'Unconfirmed theories', color: '#FF2D78' },
            ].map((s) => (
              <div key={s.label} className="glass-card-static rounded-xl border border-white/[0.05] px-3 py-2.5 text-center">
                <div className="font-orbitron text-xl font-black sm:text-2xl" style={{ color: s.color, textShadow: `0 0 12px ${s.color}66` }}>{s.val}</div>
                <div className="mt-0.5 text-micro font-bold tracking-wider text-white/40">{s.label.toUpperCase()}</div>
              </div>
            ))}
          </div>
        </div>
      </header>

      {/* TOOLBAR */}
      <div className="mx-auto max-w-7xl px-4 py-6">
        <div className="glass-card-static mb-5 rounded-xl border border-white/[0.05] p-4">
          <div className="mb-4 flex items-center gap-3 border-b border-neonPink/35 pb-2">
            <input
              ref={searchRef} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" spellCheck={false}
              value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search factions"
              onKeyDown={(e) => { if (e.key === 'Escape') { if (query) setQuery(''); else (e.target as HTMLInputElement).blur(); } }}
              placeholder={`SEARCH ${total} FACTIONS: "KINGFISHERS", "WATSON BAY", "TIGER"`}
              className="w-full min-w-0 truncate bg-transparent text-xs font-bold tracking-wider text-white outline-none placeholder:text-white/25 sm:text-sm"
            />
            {query ? (
              <button type="button" onClick={() => { setQuery(''); searchRef.current?.focus(); }} aria-label="Clear search" className="flex-shrink-0 text-lg font-black leading-none text-white/40 hover:text-white">&times;</button>
            ) : (
              <kbd className="hidden flex-shrink-0 rounded border border-white/15 px-1.5 py-0.5 font-mono text-micro text-white/30 sm:block" aria-hidden="true">/</kbd>
            )}
          </div>

          <div role="tablist" aria-label="Faction types" className="custom-scrollbar -mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1.5">
            {TABS.map((t, i) => {
              const active = kind === t.key;
              const n = counts[t.key];
              return (
                <button
                  key={t.key} type="button" role="tab" id={`tab-${t.key}`} aria-selected={active} aria-controls="factions-panel" tabIndex={active ? 0 : -1}
                  onClick={() => choose(t.key)} onKeyDown={(e) => onTabKey(e, i)}
                  className={`flex-shrink-0 whitespace-nowrap rounded border px-3 py-2 font-orbitron text-micro font-black tracking-wider transition-all ${!active && searching && n === 0 ? 'opacity-35' : ''}`}
                  style={{
                    color: active ? t.color : 'rgba(255,255,255,0.4)',
                    borderColor: active ? `${t.color}80` : 'rgba(255,255,255,0.1)',
                    background: active ? `${t.color}1c` : 'transparent',
                    boxShadow: active ? `0 0 14px ${t.color}25` : undefined,
                  }}
                >
                  {t.icon} {t.label.toUpperCase()} <span className="ml-1 opacity-70">{n}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
            <div className="flex items-center gap-2" role="group" aria-label="Spoiler shield">
              <span className="text-micro font-bold tracking-widest text-white/40">SPOILERS</span>
              <div className="flex overflow-hidden rounded border border-white/15">
                {SHIELD_LEVELS.map((l) => (
                  <button
                    key={l} type="button" aria-pressed={shield === l} title={SHIELD_LABEL[l].hint} onClick={() => chooseShield(l)}
                    className={`px-2.5 py-1.5 max-sm:py-2.5 font-orbitron text-micro font-black tracking-wider transition-colors ${shield === l ? 'bg-neonPink/20 text-neonPink' : 'text-white/35 hover:text-white/70'}`}
                  >
                    {SHIELD_LABEL[l].text}
                  </button>
                ))}
              </div>
            </div>
            {narrowing && <button type="button" onClick={clearFilters} className="font-orbitron text-micro font-black tracking-wider text-neonPink/70 transition-colors hover:text-neonPink max-sm:py-2">CLEAR FILTERS</button>}
          </div>
        </div>

        {/* RESULTS */}
        <div id="factions-panel" role="tabpanel" aria-labelledby={`tab-${kind}`}>
          {view === 'grid' && <h2 className="sr-only">{meta ? meta.label : 'All factions'}</h2>}
          <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <p className="max-w-2xl text-xs leading-relaxed text-white/45">
              {meta ? meta.blurb : 'Pick a dossier, or just start typing. Every card opens a file with history, secrets and hideouts.'}
            </p>
            <p className="text-micro font-bold tracking-wide text-white/35" aria-live="polite">{list.length} of {total} factions</p>
          </div>

          {view === 'overview' && groups.map((g) => {
            const m = KIND_META[g.k];
            return (
              <section key={g.k} className="mb-10" aria-label={m.label}>
                <div className="mb-3">
                  <h2 className="font-orbitron text-sm font-black tracking-widest" style={{ color: m.color }}>{m.icon} {m.label.toUpperCase()} ({g.items.length})</h2>
                  <p className="max-w-3xl text-xs text-white/45">{m.blurb}</p>
                </div>
                <div className={grid}>{g.items.map(card)}</div>
              </section>
            );
          })}

          {view === 'grid' && list.length > 0 && <div className={grid}>{list.map(card)}</div>}

          {list.length === 0 && (
            <div className="py-16 text-center">
              <div className="mb-3 font-orbitron text-sm tracking-widest text-white/30">NOBODY BY THAT NAME. THE GANGS WILL BE RELIEVED.</div>
              {kind !== 'all' && counts.all > 0 && (
                <p className="mb-3 text-xs text-white/45">
                  {counts.all} {counts.all === 1 ? 'match' : 'matches'} in other tabs.{' '}
                  <button type="button" onClick={() => choose('all')} className="font-bold text-neonCyan hover:text-white">SEARCH EVERYTHING</button>
                </p>
              )}
              {narrowing && <button type="button" onClick={clearFilters} className="text-micro font-bold text-neonPink/70 transition-colors hover:text-neonPink">CLEAR ALL FILTERS</button>}
            </div>
          )}
        </div>

        {/* PLAIN INDEX: every name as a link, for scanning with Ctrl+F and for crawlers that never click a tab */}
        <details className="glass-card-static mt-8 rounded-xl border border-white/[0.05] p-5">
          <summary className="cursor-pointer font-orbitron text-micro font-black tracking-widest text-neonCyan">FULL INDEX: ALL {total} FACTIONS AT A GLANCE</summary>
          <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {KINDS.map((k) => {
              const m = KIND_META[k];
              const items = DATA.entries.filter((e) => e.kind === k);
              return (
                <div key={k}>
                  <h3 className="mb-2 font-orbitron text-mini font-black tracking-widest" style={{ color: m.color }}>{m.icon} {m.label.toUpperCase()} ({items.length})</h3>
                  <ul className="space-y-1 text-xs">
                    {items.map((e) => (
                      <li key={e.id}><a href={`#${e.id}`} className="text-white/55 transition-colors hover:text-neonPink">{e.name}</a></li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </details>

        {/* ABOUT */}
        <div className="glass-card-static mt-12 rounded-xl border border-white/[0.05] p-5">
          <div className="mb-3 font-orbitron text-micro font-black tracking-widest text-neonCyan">ABOUT THESE DOSSIERS</div>
          <p className="mb-3 text-xs leading-relaxed text-white/50">
            Every dossier is compiled by hand from public reporting, fan wikis and guides, then rewritten in our own words, so nothing here is a copy of anybody's page.
            The backstory is the thin part: the sources say little about who founded what and when, so a dossier says so instead of inventing a leader. Where a detail rests on one guide
            or one wiki, the text says that too, and rumors are labelled <span className="text-white/75">THEORY</span> and start with the word Unconfirmed or Rumor.
            Last update: {fmtDate(DATA.updated)}.
          </p>
          <p className="mb-3 text-xs leading-relaxed text-white/50">
            Secrets come in four flavors: <span className="text-white/75">LOOT</span> is what you can take, <span className="text-white/75">DETAIL</span> is what is worth noticing,
            <span className="text-white/75"> STORY</span> is what happens (shielded, because spoilers) and <span className="text-white/75">THEORY</span> is talk nobody has confirmed.
            Spoiler shield: <span className="text-white/75">HIDE MAJOR</span> blurs the text of plot-defining secrets, <span className="text-white/75">HIDE ALL</span> blurs everything that touches
            the story. Your choice is stored in this browser only: no account, no cookies, no tracking.
          </p>
          <p className="mb-3 text-xs leading-relaxed text-white/50">
            Pictures: La Polilla Negra wears a concept image, marked as such, not an in-game screenshot. Everybody else wears a neon emblem that we drew: a stand-in, not a photograph.
          </p>
          <p className="mb-4 text-mini leading-relaxed text-white/35">
            Grand Theft Auto, GTA VI and related names are trademarks of Take-Two Interactive and Rockstar Games. Vice City Hub is an unofficial fan project and is not affiliated with or endorsed by them.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-micro font-bold tracking-wider">
            <a href={`mailto:${CONTACT}?subject=${encodeURIComponent('Factions: tip or correction')}`} className="text-neonPink/80 underline decoration-neonPink/30 underline-offset-4 transition-colors hover:text-neonPink">SPOTTED A MISTAKE? TELL US</a>
          </div>
        </div>
      </div>
    </div>
  );
}
