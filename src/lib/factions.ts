/**
 * Factions - the logic behind factions.html, with no React and no JSON import (so tests/factions.test.mjs can load it as is).
 * src/pages/Factions.tsx owns state and markup; everything that decides WHAT is shown and in which order lives here.
 *
 * Data shape: src/data/factions.json (validated by scripts/lib/factions-schema.mjs). It carries no source addresses on purpose:
 * the page has no outbound links, the audit trail is docs/factions-provenance.json.
 */
import { fmtDate, getStore, norm, queryTokens, DEFAULT_SHIELD, SHIELD_LEVELS } from './guides.ts';
import type { ShieldLevel, Spoiler } from './guides.ts';

export { fmtDate, getStore, norm, queryTokens, DEFAULT_SHIELD, SHIELD_LEVELS };
export type { ShieldLevel, Spoiler };

export type FactionKind = 'gang' | 'crew' | 'other';
export type SecretKind = 'loot' | 'detail' | 'story' | 'theory';

export interface Secret { kind: SecretKind; spoiler: Spoiler; text: string }
export interface Hideout { name: string; area: string | null; note: string }
export interface FactionImage { src: string; width: number; height: number; alt: string; caption: string }
export interface Faction {
  id: string;
  name: string;
  aka: string | null;
  kind: FactionKind;
  color: string;
  /** the letters of the emblem that stands in for a picture */
  monogram: string;
  tagline: string;
  summary: string;
  home: string;
  trade: string;
  history: string[];
  secrets: Secret[];
  hideouts: Hideout[];
  image: FactionImage | null;
  /** high = several outlets agree on the core facts; medium = thinner coverage or the outlets differ */
  confidence: 'high' | 'medium';
  checked: string;
}
export interface FactionsData { updated: string; entries: Faction[] }

export const KINDS: FactionKind[] = ['gang', 'crew', 'other'];

export interface KindMeta { label: string; singular: string; color: string; icon: string; blurb: string }
export const KIND_META: Record<FactionKind, KindMeta> = {
  gang: {
    label: 'Street Gangs', singular: 'Street gang', color: '#FF2D78', icon: '◆',
    blurb: 'The eight gangs of the in-game Gangs menu. Each has hideouts you can rob and no sense of humor about it.',
  },
  crew: {
    label: 'Story Crews', singular: 'Story crew', color: '#00FFFF', icon: '✦',
    blurb: 'Bosses and crews from the story, not from the Gangs menu: smugglers, bank robbers and a man with a strip club, a record label and a business plan.',
  },
  other: {
    label: 'Independents', singular: 'Independents', color: '#9AA4B2', icon: '◈',
    blurb: 'The ninth entry of the Gangs menu: small crews that answer to nobody. Weed farms, meth fronts and one mansion.',
  },
};
export const isKind = (v: unknown): v is FactionKind => typeof v === 'string' && (KINDS as string[]).includes(v);

export interface SecretMeta { label: string; icon: string; color: string }
export const SECRET_META: Record<SecretKind, SecretMeta> = {
  loot: { label: 'LOOT', icon: '▣', color: '#FFE135' },
  detail: { label: 'DETAIL', icon: '◈', color: '#00FFFF' },
  story: { label: 'STORY', icon: '►', color: '#FF2D78' },
  theory: { label: 'THEORY', icon: '?', color: '#b44fff' },
};

// ---------------------------------------------------------------------------------------------------------------------------------
// search and filters

interface Hay { title: string; place: string; summary: string; rest: string }
const HAY = new WeakMap<Faction, Hay>();
function hay(f: Faction): Hay {
  let h = HAY.get(f);
  if (!h) {
    h = {
      title: norm(`${f.name} ${f.aka || ''}`),
      place: norm(`${f.home} ${f.trade} ${KIND_META[f.kind].label} ${f.hideouts.map((x) => `${x.name} ${x.area || ''}`).join(' ')}`),
      summary: norm(`${f.tagline} ${f.summary}`),
      rest: norm(`${f.history.join(' ')} ${f.secrets.map((s) => s.text).join(' ')} ${f.hideouts.map((x) => x.note).join(' ')}`),
    };
    HAY.set(f, h);
  }
  return h;
}

/** 0 = does not match. Every word has to hit somewhere; the name counts most, then places and hideouts, the summary, the rest. */
export function score(f: Faction, toks: string[]): number {
  if (!toks.length) return 1;
  const h = hay(f);
  let total = 0;
  for (const t of toks) {
    let w = 0;
    if (h.title.includes(t)) w += h.title.startsWith(t) || h.title.includes(' ' + t) ? 12 : 8;
    if (h.place.includes(t)) w += 5;
    if (h.summary.includes(t)) w += 3;
    if (h.rest.includes(t)) w += 1;
    if (!w) return 0;
    total += w;
  }
  return total;
}

export interface Filters { kind: FactionKind | 'all'; query: string }
export const NO_FILTERS: Filters = { kind: 'all', query: '' };
export const hasNarrowing = (f: Filters): boolean => !!(queryTokens(f.query).length || f.kind !== 'all');

/** The factions that pass the filters. With a search the order is relevance (ties keep the data order); without one it is the data order. */
export function applyFilters(entries: Faction[], f: Filters): Faction[] {
  const toks = queryTokens(f.query);
  const hits: { e: Faction; s: number; i: number }[] = [];
  entries.forEach((e, i) => {
    if (f.kind !== 'all' && e.kind !== f.kind) return;
    const s = score(e, toks);
    if (s) hits.push({ e, s, i });
  });
  if (toks.length) hits.sort((a, b) => b.s - a.s || a.i - b.i);
  return hits.map((h) => h.e);
}

/** How many factions each tab would show under the search (the tab bar updates while you type). */
export function kindCounts(entries: Faction[], query: string): Record<FactionKind | 'all', number> {
  const out = { all: 0, gang: 0, crew: 0, other: 0 } as Record<FactionKind | 'all', number>;
  for (const k of KINDS) { out[k] = applyFilters(entries, { kind: k, query }).length; out.all += out[k]; }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// spoiler shield (per secret: the page text around it is never a spoiler, only the secrets can be)

export const SHIELD_KEY = 'vch-factions-shield-v1';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadShield(store: Store | null): ShieldLevel {
  try { const v = store?.getItem(SHIELD_KEY); return (SHIELD_LEVELS as string[]).includes(v as string) ? (v as ShieldLevel) : DEFAULT_SHIELD; } catch { return DEFAULT_SHIELD; }
}
export function saveShield(store: Store | null, level: ShieldLevel): void {
  try { store?.setItem(SHIELD_KEY, level); } catch { /* full or blocked: the choice lasts for this visit only */ }
}

/** The key under which the visitor's "I want to read this one" is remembered for the visit. */
export const secretKey = (f: Pick<Faction, 'id'>, index: number): string => `${f.id}:${index}`;

/** Does the shield cover this secret right now? `revealed` = secret keys the visitor already opened this visit. */
export function isSecretShielded(s: Secret, level: ShieldLevel, revealed: ReadonlySet<string>, key: string): boolean {
  if (level === 'off' || s.spoiler === 'none' || revealed.has(key)) return false;
  return level === 'all' ? true : s.spoiler === 'major';
}

/** How many secrets of a faction carry a story spoiler: [mild, major]. */
export function spoilerCounts(f: Faction): { mild: number; major: number } {
  let mild = 0; let major = 0;
  for (const s of f.secrets) { if (s.spoiler === 'major') major++; else if (s.spoiler === 'mild') mild++; }
  return { mild, major };
}
export const spoilerLabel = (s: Spoiler): string => (s === 'major' ? 'Major spoiler' : s === 'mild' ? 'Story spoiler' : '');

export const theoryCount = (f: Faction): number => f.secrets.filter((s) => s.kind === 'theory').length;

// ---------------------------------------------------------------------------------------------------------------------------------
// addresses: factions.html#<faction id> opens a dossier, factions.html#<gang|crew|other> opens a tab, #all the whole list

export interface HashTarget { id: string | null; kind: FactionKind | 'all' | null }
export function parseHash(hash: string, byId: ReadonlyMap<string, Faction>): HashTarget {
  let s = String(hash || '').replace(/^#/, '');
  try { s = decodeURIComponent(s); } catch { return { id: null, kind: null }; }
  s = s.trim().toLowerCase();
  const e = byId.get(s);
  if (e) return { id: e.id, kind: e.kind };
  if (s === 'all') return { id: null, kind: 'all' };
  if (isKind(s)) return { id: null, kind: s };
  return { id: null, kind: null };
}
/** The hash that goes with a state: an open dossier wins, the default tab (All) needs none. */
export function hashFor(kind: FactionKind | 'all', openId: string | null): string {
  if (openId) return '#' + openId;
  return kind === 'all' ? '' : '#' + kind;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// small helpers

export function neighbors(list: Faction[], id: string): { prev: Faction | null; next: Faction | null } {
  const i = list.findIndex((e) => e.id === id);
  if (i < 0 || list.length < 2) return { prev: null, next: null };
  return { prev: list[(i - 1 + list.length) % list.length], next: list[(i + 1) % list.length] };
}

export function pickRandom<T>(list: T[], rng: () => number = Math.random): T | null {
  return list.length ? list[Math.min(list.length - 1, Math.floor(rng() * list.length))] : null;
}

/** Address of a picture from public/: the site lives under a base path on GitHub Pages ("/vicecityhub/"). */
export function imageUrl(base: string, src: string): string {
  const b = base.endsWith('/') ? base : base + '/';
  return b + src.replace(/^\/+/, '');
}

export function summarize(data: FactionsData): { total: number; byKind: Record<FactionKind, number>; hideouts: number; secrets: number; theories: number; pictures: number } {
  const byKind = { gang: 0, crew: 0, other: 0 } as Record<FactionKind, number>;
  let hideouts = 0; let secrets = 0; let theories = 0; let pictures = 0;
  for (const e of data.entries) {
    byKind[e.kind]++;
    hideouts += e.hideouts.length;
    secrets += e.secrets.length;
    theories += theoryCount(e);
    if (e.image) pictures++;
  }
  return { total: data.entries.length, byKind, hideouts, secrets, theories, pictures };
}

/** mailto: for the "report a correction" link (the only outward-pointing control on the page, and it points at us). */
export function correctionHref(e: Pick<Faction, 'id' | 'name'>, contact = 'vicecityhub@proton.me'): string {
  const subject = encodeURIComponent(`Factions correction: ${e.name} (${e.id})`);
  const body = encodeURIComponent(`Faction: ${e.id}\nWhat is wrong or missing:\n`);
  return `mailto:${contact}?subject=${subject}&body=${body}`;
}
