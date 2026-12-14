import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import raw from '../data/guides.json';
import {
  CATEGORIES, CATEGORY_META, DEFAULT_CATEGORY, SHIELD_LEVELS, applyFilters, areaOptions, categoryCounts, chapterBlocks, fmtDate, getStore, hasNarrowing,
  hashFor, isShielded, isTrackable, loadDone, loadShield, parseHash, pickRandom, progress, queryTokens, saveDone, saveShield, sortEntries, summarize, topTags,
  type Category, type Filters, type GuideEntry, type GuidesData, type HashTarget, type ShieldLevel, type SortKey,
} from '../lib/guides';
import { GuideCard } from '../components/guides/GuideCard';
import { GuideModal } from '../components/guides/GuideModal';
import { MissionList } from '../components/guides/MissionList';
import { Chip, ProgressBar } from '../components/guides/GuideBits';

const DATA = raw as unknown as GuidesData;
const BY_ID = new Map(DATA.entries.map((e) => [e.id, e]));
const TRACKABLE_IDS = new Set(DATA.entries.filter((e) => isTrackable(e.category)).map((e) => e.id));
const STATS = summarize(DATA);
const CHAPTER_TAGS: ReadonlySet<string> = new Set(DATA.entries.flatMap((e) => e.tags).filter((t) => /^chapter-\d$/.test(t)));
const STORY = DATA.entries.filter((e) => e.category === 'walkthrough'); // data order = story order
const NONE: ReadonlySet<string> = new Set();
const PREVIEW = 6;
const CONTACT = 'vicecityhub@proton.me';

type Tab = Category | 'all';
const TABS: { key: Tab; label: string; icon: string; color: string }[] = [
  { key: 'all', label: 'All', icon: '◈', color: '#ffffff' },
  ...CATEGORIES.map((c) => ({ key: c as Tab, label: CATEGORY_META[c].label, icon: CATEGORY_META[c].icon, color: CATEGORY_META[c].color })),
];
const SHIELD_LABEL: Record<ShieldLevel, { text: string; hint: string }> = {
  off: { text: 'SHOW ALL', hint: 'Show every spoiler' },
  major: { text: 'HIDE MAJOR', hint: 'Blur the text of major plot spoilers (default)' },
  all: { text: 'HIDE ALL', hint: 'Blur everything that touches the story' },
};

const readHash = (): HashTarget => { try { return parseHash(window.location.hash, BY_ID); } catch { return { id: null, category: null }; } };
/** The address follows the state (guides.html#egg-... opens an entry); replaceState keeps the browser history clean. */
const writeHash = (h: string) => {
  try { window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + h); } catch { /* embeds without history */ }
};

/** The chapter a visitor is "in": the first one that still has a write-up they have not ticked off. */
function firstOpenChapter(done: ReadonlySet<string>): number {
  for (const c of DATA.missionIndex) {
    if (STORY.some((e) => e.chapter === c.chapter && !done.has(e.id))) return c.chapter;
  }
  return DATA.missionIndex[0]?.chapter ?? 1;
}

/** Overview teaser of a category: what is still left to do comes first. */
function teaser(items: GuideEntry[], done: ReadonlySet<string>, n: number): GuideEntry[] {
  const open = items.filter((e) => !done.has(e.id));
  const rest = items.filter((e) => done.has(e.id));
  return [...open, ...rest].slice(0, n);
}

export default function Guides() {
  const [start] = useState(readHash);
  const [cat, setCat] = useState<Tab>(start.category ?? DEFAULT_CATEGORY);
  const [openId, setOpenId] = useState<string | null>(start.id);
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [area, setArea] = useState<string | null>(null);
  const [confirmedOnly, setConfirmedOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>('az');
  const [shield, setShield] = useState<ShieldLevel>(() => loadShield(getStore()));
  const [done, setDone] = useState<Set<string>>(() => loadDone(getStore(), TRACKABLE_IDS));
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const [openChapters, setOpenChapters] = useState<Set<number>>(() => new Set([firstOpenChapter(loadDone(getStore(), TRACKABLE_IDS))]));
  const doneRef = useRef(done);
  const searchRef = useRef<HTMLInputElement>(null);

  // ---- state changes that also touch the address or the browser's storage
  const choose = useCallback((c: Tab) => { setCat(c); writeHash(hashFor(c, null)); }, []);
  const open = useCallback((e: GuideEntry) => { setOpenId(e.id); writeHash('#' + e.id); }, []);
  const close = useCallback(() => { setOpenId(null); writeHash(hashFor(cat, null)); }, [cat]);
  const toggleDone = useCallback((id: string) => {
    const n = new Set(doneRef.current);
    if (n.has(id)) n.delete(id); else n.add(id);
    doneRef.current = n; setDone(n); saveDone(getStore(), n);
  }, []);
  const resetProgress = () => {
    if (!window.confirm('Clear everything you ticked off on this page? (It only lives in this browser.)')) return;
    doneRef.current = new Set(); setDone(new Set()); saveDone(getStore(), new Set());
  };
  const chooseShield = (l: ShieldLevel) => { setShield(l); saveShield(getStore(), l); };
  const reveal = useCallback((id: string) => setRevealed((p) => new Set(p).add(id)), []);
  const toggleChapter = useCallback((ch: number) => setOpenChapters((p) => { const n = new Set(p); if (n.has(ch)) n.delete(ch); else n.add(ch); return n; }), []);
  const pickTag = useCallback((t: string) => { setTag(t); setCat('all'); setOpenId(null); writeHash('#all'); }, []);
  const pickArea = useCallback((a: string) => { setArea(a); setCat('all'); setOpenId(null); writeHash('#all'); }, []);
  const clearFilters = () => { setQuery(''); setTag(null); setArea(null); setConfirmedOnly(false); };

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
      if (t.id) { setOpenId(t.id); setCat((c) => (c === 'all' ? c : (t.category as Tab))); }
      else { setOpenId(null); if (t.category) setCat(t.category); }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // ---- what is on screen
  const filters: Filters = useMemo(() => ({ category: cat, query, tag, area, confirmedOnly }), [cat, query, tag, area, confirmedOnly]);
  const narrowing = hasNarrowing(filters);
  const searching = queryTokens(query).length > 0;
  const list = useMemo(() => applyFilters(DATA.entries, filters), [filters]);
  const counts = useMemo(() => categoryCounts(DATA.entries, filters), [filters]);
  const view: 'story' | 'overview' | 'grid' = cat === 'walkthrough' ? 'story' : cat === 'all' && !narrowing ? 'overview' : 'grid';

  const ordered = useMemo(() => (searching || cat === 'walkthrough' || cat === 'all' ? list : sortEntries(list, sort, done)), [list, searching, cat, sort, done]);
  const blocks = useMemo(() => (view === 'story' ? chapterBlocks(DATA.missionIndex, DATA.entries, narrowing ? new Set(list.map((e) => e.id)) : null) : []), [view, narrowing, list]);

  const tagPool = useMemo(() => applyFilters(DATA.entries, { ...filters, tag: null }), [filters]);
  const tags = useMemo(() => {
    const t = topTags(tagPool, 12, cat === 'walkthrough' ? CHAPTER_TAGS : NONE);
    if (tag && !t.some(([k]) => k === tag)) t.unshift([tag, tagPool.filter((e) => e.tags.includes(tag)).length]);
    return t;
  }, [tagPool, tag, cat]);
  const areaPool = useMemo(() => applyFilters(DATA.entries, { ...filters, area: null }), [filters]);
  const areas = useMemo(() => {
    const a = areaOptions(areaPool, 2);
    if (area && !a.some(([k]) => k === area)) a.unshift([area, areaPool.filter((e) => e.area === area).length]);
    return a;
  }, [areaPool, area]);

  const groups = useMemo(() => (view === 'overview'
    ? CATEGORIES.map((c) => ({ c, items: list.filter((e) => e.category === c) })).filter((g) => g.items.length)
    : []), [view, list]);

  const overall = useMemo(() => progress(DATA.entries, done), [done]);
  const tabProgress = useMemo(() => (cat !== 'all' && isTrackable(cat) ? progress(DATA.entries, done, cat) : null), [cat, done]);
  const nextMission = useMemo(() => STORY.find((e) => !done.has(e.id)) || null, [done]);

  const openEntry = openId ? BY_ID.get(openId) || null : null;
  const modalList = useMemo(() => {
    if (!openEntry) return [];
    return ordered.some((e) => e.id === openEntry.id) ? ordered : DATA.entries.filter((e) => e.category === openEntry.category);
  }, [openEntry, ordered]);

  const randomEgg = () => {
    const eggs = DATA.entries.filter((e) => e.category === 'easter-egg' && e.id !== openId);
    const fresh = eggs.filter((e) => !done.has(e.id));
    const e = pickRandom(fresh.length ? fresh : eggs);
    if (!e) return;
    setCat('easter-egg'); setOpenId(e.id); writeHash('#' + e.id);
  };
  const resumeStory = () => {
    if (!nextMission) return;
    setCat('walkthrough'); setOpenId(nextMission.id); writeHash('#' + nextMission.id);
  };

  const onTabKey = (ev: ReactKeyboardEvent, i: number) => {
    const d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    ev.preventDefault();
    const t = TABS[(i + d + TABS.length) % TABS.length];
    choose(t.key);
    document.getElementById(`tab-${t.key}`)?.focus();
  };

  const card = (e: GuideEntry) => (
    <GuideCard
      key={e.id} entry={e} done={done.has(e.id)} shielded={isShielded(e, shield, revealed)}
      onOpen={() => open(e)} onToggleDone={() => toggleDone(e.id)} onReveal={() => reveal(e.id)} onPickTag={pickTag} onPickArea={pickArea}
    />
  );
  const grid = 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3';
  const meta = cat === 'all' ? null : CATEGORY_META[cat];
  const total = DATA.entries.length;
  const gap = STATS.missionsTotal - STATS.missionsCovered;

  return (
    <div className="min-h-screen" style={{ background: 'linear-gradient(180deg, #05050a 0%, #0a0a18 100%)' }}>
      {openEntry && (
        <GuideModal
          entry={openEntry} list={modalList} index={DATA.missionIndex} done={done.has(openEntry.id)} shielded={isShielded(openEntry, shield, revealed)}
          onClose={close} onOpen={open} onToggleDone={() => toggleDone(openEntry.id)} onReveal={() => reveal(openEntry.id)} onPickTag={pickTag} onPickArea={pickArea}
        />
      )}

      {/* HERO */}
      <header className="relative overflow-hidden border-b border-white/[0.07]" style={{ background: 'linear-gradient(135deg, rgba(255,45,120,0.09) 0%, rgba(0,255,255,0.05) 55%, rgba(180,79,255,0.07) 100%)' }}>
        <div className="mx-auto max-w-7xl px-4 py-8 sm:py-10">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <span className="rounded border border-neonCyan/30 bg-neonCyan/10 px-3 py-1 font-orbitron text-micro font-black tracking-widest text-neonCyan">GTA VI</span>
            <span className="rounded border border-neonPink/30 bg-neonPink/10 px-3 py-1 font-orbitron text-micro font-black tracking-widest text-neonPink">LEONIDA STATE</span>
            <span className="text-micro font-bold uppercase text-white/40">Updated: {fmtDate(DATA.updated)}</span>
          </div>
          <h1 className="mb-3 w-fit max-w-full font-orbitron text-3xl font-black tracking-wider sm:text-4xl" style={{ background: 'linear-gradient(90deg,#FF2D78,#00FFFF)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            GUIDES &amp; EASTER EGGS
          </h1>
          <p className="mb-5 max-w-3xl text-sm leading-relaxed text-white/60">
            Rockstar hid it, the internet found it, we wrote it down. Story missions, side quests, Easter eggs, collectibles, tips, cheats, safe codes and glitches for GTA VI,
            in our own words, behind a spoiler shield, and{' '}
            {gap > 0
              ? <span className="font-bold text-neonCyan">honest about the {gap} missions we haven't covered yet</span>
              : <span className="font-bold text-neonCyan">with every story mission written up</span>}.
          </p>
          <div className="mb-5 flex flex-wrap gap-3">
            <button type="button" onClick={randomEgg} className="btn-neon btn-neon-sm max-sm:min-h-10" style={{ borderColor: '#FFE135', color: '#FFE135' }}>{'✶'} RANDOM EASTER EGG</button>
            {nextMission && (
              <button type="button" onClick={resumeStory} className="btn-neon btn-neon-sm btn-neon-cyan max-sm:min-h-10">
                {overall.done > 0 ? 'RESUME THE STORY' : 'START THE STORY'} &rsaquo;
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { val: `${STATS.total}`, label: 'Guides', color: '#FF2D78' },
              { val: `${STATS.missionsCovered}/${STATS.missionsTotal}`, label: 'Missions covered', color: '#00FFFF' },
              { val: `${STATS.byCategory['easter-egg']}`, label: 'Easter eggs', color: '#FFE135' },
              { val: `${overall.done}/${overall.total}`, label: 'Ticked off by you', color: '#44ff88' },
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
              value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search guides"
              onKeyDown={(e) => { if (e.key === 'Escape') { if (query) setQuery(''); else (e.target as HTMLInputElement).blur(); } }}
              placeholder={`SEARCH ${total} GUIDES: "ALIEN", "SAFE", "GLITCH"`}
              className="w-full min-w-0 truncate bg-transparent text-xs font-bold tracking-wider text-white outline-none placeholder:text-white/25 sm:text-sm"
            />
            {query ? (
              <button type="button" onClick={() => { setQuery(''); searchRef.current?.focus(); }} aria-label="Clear search" className="flex-shrink-0 text-lg font-black leading-none text-white/40 hover:text-white">&times;</button>
            ) : (
              <kbd className="hidden flex-shrink-0 rounded border border-white/15 px-1.5 py-0.5 font-mono text-micro text-white/30 sm:block" aria-hidden="true">/</kbd>
            )}
          </div>

          <div role="tablist" aria-label="Guide categories" className="custom-scrollbar -mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1.5">
            {TABS.map((t, i) => {
              const active = cat === t.key;
              const n = counts[t.key];
              return (
                <button
                  key={t.key} type="button" role="tab" id={`tab-${t.key}`} aria-selected={active} aria-controls="guides-panel" tabIndex={active ? 0 : -1}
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
            <button
              type="button" aria-pressed={confirmedOnly} onClick={() => setConfirmedOnly((v) => !v)}
              title="Only entries that more than one outlet agrees on"
              className={`rounded border px-3 py-1.5 max-sm:py-2.5 font-orbitron text-micro font-black tracking-wider transition-colors ${confirmedOnly ? 'border-neonCyan/60 bg-neonCyan/15 text-neonCyan' : 'border-white/15 text-white/35 hover:text-white/70'}`}
            >
              {confirmedOnly ? '✓ ' : ''}CROSS-CHECKED ONLY
            </button>
            {areas.length > 0 && (
              <select value={area || ''} onChange={(e) => setArea(e.target.value || null)} aria-label="Filter by area" className="rounded border border-white/20 bg-black/50 px-3 py-1.5 max-sm:py-2.5 text-xs font-bold text-white/70 outline-none">
                <option value="">All areas</option>
                {areas.map(([a, n]) => <option key={a} value={a}>{a} ({n})</option>)}
              </select>
            )}
            {view === 'grid' && cat !== 'all' && !searching && (
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort order" className="rounded border border-white/20 bg-black/50 px-3 py-1.5 max-sm:py-2.5 text-xs font-bold text-white/70 outline-none">
                <option value="az">A to Z</option>
                {isTrackable(cat) && <option value="todo">{meta?.tracks === 'found' ? 'Not found yet first' : 'Not done yet first'}</option>}
              </select>
            )}
            {narrowing && <button type="button" onClick={clearFilters} className="font-orbitron text-micro font-black tracking-wider text-neonPink/70 transition-colors hover:text-neonPink max-sm:py-2">CLEAR FILTERS</button>}
          </div>

          {tags.length > 0 && (
            <div className="custom-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-1" aria-label="Quick tags">
              {tags.map(([t, n]) => (
                <span key={t} className="flex-shrink-0">
                  <Chip color={tag === t ? '#FF00FF' : '#9ca3af'} active={tag === t} onClick={() => setTag(tag === t ? null : t)} title={`Only ${t.replace(/-/g, ' ')}`}>#{t.replace(/-/g, ' ')} {n}</Chip>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* RESULTS */}
        <div id="guides-panel" role="tabpanel" aria-labelledby={`tab-${cat}`}>
          <h2 className="sr-only">{meta ? meta.label : 'All guides'}</h2>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <p className="max-w-2xl text-xs leading-relaxed text-white/45">
              {meta ? meta.blurb : 'The whole library. Pick a tab to dig in, or just start typing.'}
            </p>
            <p className="text-micro font-bold tracking-wide text-white/35" aria-live="polite">
              {view === 'story' && !narrowing ? `${STATS.missionsCovered} of ${STATS.missionsTotal} missions written up` : `${list.length} of ${total} guides`}
            </p>
          </div>

          {tabProgress && tabProgress.total > 0 && (
            <div className="mb-5 max-w-md">
              <div className="mb-1 flex justify-between text-micro font-bold tracking-wider text-white/45">
                <span>{meta?.tracks === 'found' ? 'FOUND' : 'DONE'}</span><span>{tabProgress.done} / {tabProgress.total}</span>
              </div>
              <ProgressBar value={tabProgress.done} total={tabProgress.total} color={meta?.color || '#FF2D78'} />
            </div>
          )}

          {view === 'story' && (blocks.length > 0 ? (
            <MissionList
              blocks={blocks} open={openChapters} forceOpen={narrowing} done={done} isShielded={(e) => isShielded(e, shield, revealed)}
              onToggleChapter={toggleChapter} onOpen={open} onToggleDone={toggleDone} onReveal={reveal}
            />
          ) : null)}

          {view === 'overview' && groups.map((g) => {
            const m = CATEGORY_META[g.c];
            const preview = isTrackable(g.c) ? teaser(g.items, done, PREVIEW) : g.items.slice(0, PREVIEW);
            return (
              <section key={g.c} className="mb-10" aria-label={m.label}>
                <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                  <div>
                    <h2 className="font-orbitron text-sm font-black tracking-widest" style={{ color: m.color }}>{m.icon} {m.label.toUpperCase()}</h2>
                    <p className="text-xs text-white/45">{m.blurb}</p>
                  </div>
                  <button type="button" onClick={() => choose(g.c)} className="font-orbitron text-micro font-black tracking-widest text-neonCyan transition-colors hover:text-white">SHOW ALL {g.items.length} &rsaquo;</button>
                </div>
                <div className={grid}>{preview.map(card)}</div>
              </section>
            );
          })}

          {view === 'grid' && list.length > 0 && <div className={grid}>{ordered.map(card)}</div>}

          {list.length === 0 && (
            <div className="py-16 text-center">
              <div className="mb-3 font-orbitron text-sm tracking-widest text-white/30">NOTHING MATCHES. EVEN LEONIDA HAS LIMITS.</div>
              {cat !== 'all' && counts.all > 0 && (
                <p className="mb-3 text-xs text-white/45">
                  {counts.all} {counts.all === 1 ? 'match' : 'matches'} in other tabs.{' '}
                  <button type="button" onClick={() => choose('all')} className="font-bold text-neonCyan hover:text-white">SEARCH EVERYTHING</button>
                </p>
              )}
              {narrowing && <button type="button" onClick={clearFilters} className="text-micro font-bold text-neonPink/70 transition-colors hover:text-neonPink">CLEAR ALL FILTERS</button>}
            </div>
          )}
        </div>

        {/* PLAIN INDEX: every title as a link, for scanning with Ctrl+F and for crawlers that never click a tab */}
        <details className="glass-card-static mt-8 rounded-xl border border-white/[0.05] p-5">
          <summary className="cursor-pointer font-orbitron text-micro font-black tracking-widest text-neonCyan">FULL INDEX: ALL {total} GUIDES AT A GLANCE</summary>
          <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {CATEGORIES.map((c) => {
              const m = CATEGORY_META[c];
              const items = DATA.entries.filter((e) => e.category === c);
              return (
                <div key={c}>
                  <h3 className="mb-2 font-orbitron text-mini font-black tracking-widest" style={{ color: m.color }}>{m.icon} {m.label.toUpperCase()} ({items.length})</h3>
                  <ul className="space-y-1 text-xs">
                    {items.map((e) => (
                      <li key={e.id}><a href={`#${e.id}`} className="text-white/55 transition-colors hover:text-neonPink">{e.title}</a></li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </details>

        {/* ABOUT */}
        <div className="glass-card-static mt-12 rounded-xl border border-white/[0.05] p-5">
          <div className="mb-3 font-orbitron text-micro font-black tracking-widest text-neonCyan">ABOUT THESE GUIDES</div>
          <p className="mb-3 text-xs leading-relaxed text-white/50">
            Every entry is compiled by hand from public reporting, fan wikis and community finds, then rewritten in our own words, so nothing here is a copy of anybody's page.
            An entry that is not cross-checked yet says so in its window, and <span className="text-white/75">CROSS-CHECKED ONLY</span> hides those. GTA VI is out and the internet is still digging:
            new codes, glitch statuses after every patch and more collectible locations land as they are checked. Last update: {fmtDate(DATA.updated)}.
          </p>
          <p className="mb-3 text-xs leading-relaxed text-white/50">
            What you tick off is stored in this browser only: no account, no cookies, no tracking. Spoiler shield: <span className="text-white/75">HIDE MAJOR</span> blurs the text of
            plot-defining entries, <span className="text-white/75">HIDE ALL</span> blurs everything that touches the story.
          </p>
          <p className="mb-4 text-mini leading-relaxed text-white/35">
            Grand Theft Auto, GTA VI and related names are trademarks of Take-Two Interactive and Rockstar Games. Vice City Hub is an unofficial fan project and is not affiliated with or endorsed by them.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-micro font-bold tracking-wider">
            <a href={`mailto:${CONTACT}?subject=${encodeURIComponent('Guides: tip or correction')}`} className="text-neonPink/80 underline decoration-neonPink/30 underline-offset-4 transition-colors hover:text-neonPink">SPOTTED A MISTAKE? TELL US</a>
            {overall.done > 0 && <button type="button" onClick={resetProgress} className="text-white/35 transition-colors hover:text-white/70">RESET MY PROGRESS</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
