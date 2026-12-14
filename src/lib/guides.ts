/**
 * Guides & Easter Eggs - the logic behind guides.html, with no React and no JSON import (so tests/guides.test.mjs can load it as is).
 * src/pages/Guides.tsx owns state and markup; everything that decides WHAT is shown and in which order lives here.
 *
 * Data shape: src/data/guides.json (validated by scripts/lib/guides-schema.mjs). It carries no source addresses on purpose:
 * the page has no outbound links, the audit trail is docs/guides-provenance.json.
 */

export type Category = 'walkthrough' | 'side-quest' | 'easter-egg' | 'collectible' | 'tip' | 'cheat' | 'code' | 'glitch';
export type Spoiler = 'none' | 'mild' | 'major';
/** How much the spoiler shield hides: nothing, only major plot spoilers, or everything that touches the story. */
export type ShieldLevel = 'off' | 'major' | 'all';
export type SortKey = 'az' | 'todo';

export interface GuideEntry {
  id: string;
  category: Category;
  title: string;
  summary: string;
  details: string[];
  spoiler: Spoiler;
  tags: string[];
  area: string | null;
  chapter?: number;
  order?: number;
  /** high = compiled from 2+ different outlets that agree; medium = one outlet so far, or the outlets differ on a detail */
  confidence: 'high' | 'medium';
  checked: string;
}
export interface MissionChapter { chapter: number; missions: string[] }
export interface GuidesData { updated: string; missionIndex: MissionChapter[]; entries: GuideEntry[] }

export const CATEGORIES: Category[] = ['walkthrough', 'side-quest', 'easter-egg', 'collectible', 'tip', 'cheat', 'code', 'glitch'];
export const DEFAULT_CATEGORY: Category = 'walkthrough';

export interface CategoryMeta {
  label: string;
  singular: string;
  color: string;
  icon: string;
  blurb: string;
  /** what "ticking it off" is called; undefined = nothing to tick (tips and cheats are read, not completed) */
  tracks?: 'done' | 'found';
}

export const CATEGORY_META: Record<Category, CategoryMeta> = {
  walkthrough: { label: 'Walkthroughs', singular: 'Mission', color: '#FF2D78', icon: '►', tracks: 'done',
    blurb: 'Every story mission in order, plus the tips the tutorial was too proud to give you.' },
  'side-quest': { label: 'Side Quests', singular: 'Side quest', color: '#00FFFF', icon: '✦', tracks: 'done',
    blurb: "Strangers, freaks and other people's problems. Sold separately from your dignity." },
  'easter-egg': { label: 'Easter Eggs', singular: 'Easter egg', color: '#FFE135', icon: '✶', tracks: 'found',
    blurb: "Hidden jokes, cursed corners and references Rockstar buried so you'd stay off the main road." },
  collectible: { label: 'Collectibles', singular: 'Collectible', color: '#44ff88', icon: '◆', tracks: 'found',
    blurb: 'Hoops, flamingos, pawn-shop trinkets and other things 100% completionists will cry about.' },
  tip: { label: 'Tips', singular: 'Tip', color: '#b44fff', icon: '◈',
    blurb: 'Money, driving, survival. Advice with a 0% chance of fixing your aim.' },
  cheat: { label: 'Cheats', singular: 'Cheat', color: '#FF6B35', icon: '⌘',
    blurb: "Codes, unlock conditions and what they cost you. Yes, there's a catch. There's always a catch." },
  code: { label: 'Codes', singular: 'Code', color: '#4da3ff', icon: '▣',
    blurb: "Safe combos, garage keypads and how to crack the random ones. Four digits stand between you and a stranger's savings." },
  glitch: { label: 'Glitches', singular: 'Glitch', color: '#ff3b3b', icon: '⌁',
    blurb: 'Exploits, bugs and the patch that killed each one. We track what still works. Spoiler: less than you hoped.' },
};

export const isCategory = (v: unknown): v is Category => typeof v === 'string' && (CATEGORIES as string[]).includes(v);
export const isTrackable = (c: Category): boolean => !!CATEGORY_META[c].tracks;

export const SHIELD_LEVELS: ShieldLevel[] = ['off', 'major', 'all'];
export const DEFAULT_SHIELD: ShieldLevel = 'major';

// ---------------------------------------------------------------------------------------------------------------------------------
// text, search

export const norm = (s: unknown): string => String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Words of a search box ("ocean  beach!" -> ["ocean","beach"]). At most 8, every one of them has to match. */
export const queryTokens = (q: string): string[] => norm(q).split(/[^a-z0-9]+/).filter(Boolean).slice(0, 8);

/** Same recipe as missionKey() in scripts/lib/guides-schema.mjs (a test keeps them in step). */
export const missionKey = (t: string): string => norm(t).replace(/[^a-z0-9]+/g, '');

export const tagLabel = (t: string): string => t.replace(/-/g, ' ');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** '2026-11-28' -> 'Nov 28, 2026' (no Date object: no time-zone surprises). */
export function fmtDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  if (!m) return String(iso || '');
  return `${MONTHS[Number(m[2]) - 1] || m[2]} ${Number(m[3])}, ${m[1]}`;
}

interface Hay { title: string; place: string; summary: string; details: string }
const HAY = new WeakMap<GuideEntry, Hay>();
function hay(e: GuideEntry): Hay {
  let h = HAY.get(e);
  if (!h) {
    h = {
      title: norm(e.title),
      place: norm(`${e.area || ''} ${e.tags.map(tagLabel).join(' ')} ${CATEGORY_META[e.category].label}`),
      summary: norm(e.summary),
      details: norm(e.details.join(' ')),
    };
    HAY.set(e, h);
  }
  return h;
}

/** 0 = does not match. Every token must hit somewhere; hits in the title count most, then area/tags, summary, details. */
export function score(e: GuideEntry, toks: string[]): number {
  if (!toks.length) return 1;
  const h = hay(e);
  let total = 0;
  for (const t of toks) {
    let w = 0;
    if (h.title.includes(t)) w += h.title.startsWith(t) || h.title.includes(' ' + t) ? 12 : 8;
    if (h.place.includes(t)) w += 5;
    if (h.summary.includes(t)) w += 3;
    if (h.details.includes(t)) w += 1;
    if (!w) return 0;
    total += w;
  }
  return total;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// filters

export interface Filters { category: Category | 'all'; query: string; tag: string | null; area: string | null; confirmedOnly: boolean }
export const NO_FILTERS: Filters = { category: DEFAULT_CATEGORY, query: '', tag: null, area: null, confirmedOnly: false };

/** True when something other than the tab narrows the list (so "write-up pending" rows and the tab hint stay out of the way). */
export const hasNarrowing = (f: Filters): boolean => !!(queryTokens(f.query).length || f.tag || f.area || f.confirmedOnly);

/** The entries that pass the filters. With a search the order is relevance (ties keep the data order); without one it is the data order. */
export function applyFilters(entries: GuideEntry[], f: Filters): GuideEntry[] {
  const toks = queryTokens(f.query);
  const hits: { e: GuideEntry; s: number; i: number }[] = [];
  entries.forEach((e, i) => {
    if (f.category !== 'all' && e.category !== f.category) return;
    if (f.tag && !e.tags.includes(f.tag)) return;
    if (f.area && e.area !== f.area) return;
    if (f.confirmedOnly && e.confidence !== 'high') return;
    const s = score(e, toks);
    if (s) hits.push({ e, s, i });
  });
  if (toks.length) hits.sort((a, b) => b.s - a.s || a.i - b.i);
  return hits.map((h) => h.e);
}

/** How many entries each tab would show under the other filters (the tab bar updates while you type). */
export function categoryCounts(entries: GuideEntry[], f: Filters): Record<Category | 'all', number> {
  const out = { all: 0 } as Record<Category | 'all', number>;
  for (const c of CATEGORIES) { out[c] = applyFilters(entries, { ...f, category: c }).length; out.all += out[c]; }
  return out;
}

const byTitle = (a: GuideEntry, b: GuideEntry) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });
/** Order of a card grid: A-Z, or "not ticked off yet" first (then A-Z). Walkthroughs have their own story order. */
export function sortEntries(list: GuideEntry[], sort: SortKey, done: ReadonlySet<string>): GuideEntry[] {
  const out = [...list];
  if (sort === 'todo') return out.sort((a, b) => Number(done.has(a.id)) - Number(done.has(b.id)) || byTitle(a, b));
  return out.sort(byTitle);
}

/** Tags worth a quick-filter chip: used at least twice, most used first. */
export function topTags(entries: GuideEntry[], limit = 12, exclude: ReadonlySet<string> = new Set()): [string, number][] {
  const n = new Map<string, number>();
  for (const e of entries) for (const t of e.tags) if (!exclude.has(t)) n.set(t, (n.get(t) || 0) + 1);
  return [...n].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit);
}

/** Areas for the "where" select: at least `min` entries, most used first. */
export function areaOptions(entries: GuideEntry[], min = 2): [string, number][] {
  const n = new Map<string, number>();
  for (const e of entries) if (e.area) n.set(e.area, (n.get(e.area) || 0) + 1);
  return [...n].filter(([, c]) => c >= min).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// ---------------------------------------------------------------------------------------------------------------------------------
// walkthrough: chapters and mission rows

export interface MissionRow { name: string; position: number; order: number; entry: GuideEntry | null }
export interface ChapterBlock { chapter: number; total: number; covered: number; rows: MissionRow[] }

/**
 * The story in order. `visible` = ids that passed the filters, or null for "no filter": then every mission of the index is listed,
 * those without a write-up as pending rows (honest about coverage). With a filter only matching write-ups are listed and empty chapters vanish.
 */
export function chapterBlocks(index: MissionChapter[], entries: GuideEntry[], visible: ReadonlySet<string> | null): ChapterBlock[] {
  const byKey = new Map<string, GuideEntry>();
  for (const e of entries) if (e.category === 'walkthrough') byKey.set(missionKey(e.title), e);
  const blocks: ChapterBlock[] = [];
  for (const c of index) {
    const rows: MissionRow[] = c.missions.map((name, j) => ({ name, position: j + 1, order: c.chapter * 100 + j + 1, entry: byKey.get(missionKey(name)) || null }));
    const covered = rows.filter((r) => r.entry).length;
    const shown = visible ? rows.filter((r) => r.entry && visible.has(r.entry.id)) : rows;
    if (visible && !shown.length) continue;
    blocks.push({ chapter: c.chapter, total: rows.length, covered, rows: shown });
  }
  return blocks;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// progress (what the visitor has ticked off; kept in the browser only)

export function progress(entries: GuideEntry[], done: ReadonlySet<string>, category?: Category): { done: number; total: number } {
  let d = 0; let t = 0;
  for (const e of entries) {
    if (category ? e.category !== category : false) continue;
    if (!isTrackable(e.category)) continue;
    t++;
    if (done.has(e.id)) d++;
  }
  return { done: d, total: t };
}

export const DONE_KEY = 'vch-guides-done-v1';
export const SHIELD_KEY = 'vch-guides-shield-v1';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** localStorage, or null where it is missing or throws (private windows, blocked site data, server rendering). */
export function getStore(): Store | null {
  try { return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null; } catch { return null; }
}

export function loadDone(store: Store | null, valid: ReadonlySet<string>): Set<string> {
  try {
    const arr = JSON.parse(store?.getItem(DONE_KEY) || '[]');
    return new Set((Array.isArray(arr) ? arr : []).filter((x) => typeof x === 'string' && valid.has(x)));
  } catch { return new Set(); }
}
export function saveDone(store: Store | null, done: ReadonlySet<string>): void {
  try { store?.setItem(DONE_KEY, JSON.stringify([...done].sort())); } catch { /* full or blocked: the ticks last for this visit only */ }
}
export function loadShield(store: Store | null): ShieldLevel {
  try { const v = store?.getItem(SHIELD_KEY); return (SHIELD_LEVELS as string[]).includes(v as string) ? (v as ShieldLevel) : DEFAULT_SHIELD; } catch { return DEFAULT_SHIELD; }
}
export function saveShield(store: Store | null, level: ShieldLevel): void {
  try { store?.setItem(SHIELD_KEY, level); } catch { /* same */ }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// spoiler shield

/** Does the shield cover this entry's text right now? `revealed` = ids the visitor already opened this visit. */
export function isShielded(e: GuideEntry, level: ShieldLevel, revealed: ReadonlySet<string>): boolean {
  if (level === 'off' || e.spoiler === 'none' || revealed.has(e.id)) return false;
  return level === 'all' ? true : e.spoiler === 'major';
}
export const spoilerLabel = (s: Spoiler): string => (s === 'major' ? 'Major spoiler' : s === 'mild' ? 'Story spoiler' : '');

// ---------------------------------------------------------------------------------------------------------------------------------
// addresses: guides.html#<entry id> opens an entry, guides.html#<category> opens a tab, guides.html#all the whole library

export interface HashTarget { id: string | null; category: Category | 'all' | null }
export function parseHash(hash: string, byId: ReadonlyMap<string, GuideEntry>): HashTarget {
  let s = String(hash || '').replace(/^#/, '');
  try { s = decodeURIComponent(s); } catch { return { id: null, category: null }; }
  s = s.trim().toLowerCase();
  const e = byId.get(s);
  if (e) return { id: e.id, category: e.category };
  if (s === 'all') return { id: null, category: 'all' };
  if (isCategory(s)) return { id: null, category: s };
  return { id: null, category: null };
}
/** The hash that goes with a state: an open entry wins, the default tab needs none. */
export function hashFor(category: Category | 'all', openId: string | null): string {
  if (openId) return '#' + openId;
  if (category === DEFAULT_CATEGORY) return '';
  return '#' + category;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// small helpers

export function neighbors(list: GuideEntry[], id: string): { prev: GuideEntry | null; next: GuideEntry | null } {
  const i = list.findIndex((e) => e.id === id);
  if (i < 0 || list.length < 2) return { prev: null, next: null };
  return { prev: list[(i - 1 + list.length) % list.length], next: list[(i + 1) % list.length] };
}

export function pickRandom<T>(list: T[], rng: () => number = Math.random): T | null {
  return list.length ? list[Math.min(list.length - 1, Math.floor(rng() * list.length))] : null;
}

export function summarize(data: GuidesData): { total: number; byCategory: Record<Category, number>; missionsCovered: number; missionsTotal: number; confirmed: number } {
  const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
  let confirmed = 0;
  for (const e of data.entries) { byCategory[e.category]++; if (e.confidence === 'high') confirmed++; }
  return {
    total: data.entries.length,
    byCategory,
    missionsCovered: byCategory.walkthrough,
    missionsTotal: data.missionIndex.reduce((n, c) => n + c.missions.length, 0),
    confirmed,
  };
}

/** mailto: for the "report a correction" link (the only outward-pointing control on the page, and it points at us). */
export function correctionHref(e: GuideEntry, contact = 'vicecityhub@proton.me'): string {
  const subject = encodeURIComponent(`Guides correction: ${e.title} (${e.id})`);
  const body = encodeURIComponent(`Entry: ${e.id}\nWhat is wrong or missing:\n`);
  return `mailto:${contact}?subject=${subject}&body=${body}`;
}
