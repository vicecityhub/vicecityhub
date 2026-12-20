/**
 * Investigations: the rules behind investigations.html, with no React and no Supabase, so tests/investigations*.test.mjs can load it as is.
 * Page: src/pages/Investigations.tsx. Network: src/lib/investigationsApi.ts. Schema: supabase/17_investigations.sql. Docs: docs/INVESTIGATIONS.md
 */

export type Region = 'Vice City' | 'Leonida Keys' | 'Grassrivers' | 'Port Gellhorn' | 'Ambrosia' | 'Mount Kalaga' | 'Statewide';
export type CaseStatus = 'open' | 'in_progress' | 'confirmed' | 'debunked';
export type SpoilerLevel = 'none' | 'ending';
export type VerificationTag = 'CONFIRMED IN-GAME' | 'DEV WORD' | 'THEORY';
export type ItemType = 'screenshot' | 'blueprint' | 'note' | 'location';
export type SourceType = 'agent' | 'user';
export type VoteType = 'confirm' | 'dispute';

export interface Investigation {
  id: string; slug: string; title: string; region: Region; status: CaseStatus; spoiler_level: SpoilerLevel;
  summary: string; agent_verdict: string; created_at: string; updated_at: string;
}
export interface EvidenceItem {
  id: string; investigation_id: string; author_id: string | null; author_name: string; source_type: SourceType;
  verification_tag: VerificationTag; item_type: ItemType; title: string; description: string; media_url: string | null;
  source_url: string | null; drawing_json: unknown; coords_x: number; coords_y: number; map_coords: string | null;
  upvotes_count: number; disputes_count: number; created_at: string; updated_at: string;
}
export interface BoardLink {
  id: string; investigation_id: string; from_item_id: string; to_item_id: string; label: string; author_id: string | null; created_at: string;
}
export interface CaseComment {
  id: string; investigation_id: string; evidence_item_id: string | null; parent_id: string | null; author_id: string;
  author_name: string; body: string; created_at: string; updated_at: string;
}
export interface Detective {
  user_id: string; display_name: string; avatar_url: string | null; points: number; clues: number; confirmed_clues: number;
  blueprints: number; net_votes: number; comments: number; rank_position: number;
}

export const REGIONS: Region[] = ['Vice City', 'Leonida Keys', 'Grassrivers', 'Port Gellhorn', 'Ambrosia', 'Mount Kalaga', 'Statewide'];
export const STATUSES: CaseStatus[] = ['open', 'in_progress', 'confirmed', 'debunked'];
export const TAGS: VerificationTag[] = ['CONFIRMED IN-GAME', 'DEV WORD', 'THEORY'];
export const ITEM_TYPES: ItemType[] = ['screenshot', 'blueprint', 'note', 'location'];

export const STATUS_META: Record<CaseStatus, { label: string; color: string; hint: string }> = {
  open: { label: 'Open', color: '#FFE135', hint: 'Nobody has cracked it yet' },
  in_progress: { label: 'In progress', color: '#00FFFF', hint: 'Leads are being worked' },
  confirmed: { label: 'Confirmed', color: '#44ff88', hint: 'Settled by what the game shows' },
  debunked: { label: 'Debunked', color: '#ff5470', hint: 'It was a rumor. Sorry.' },
};
export const TAG_META: Record<VerificationTag, { color: string; short: string; hint: string }> = {
  'CONFIRMED IN-GAME': { color: '#44ff88', short: 'IN-GAME', hint: 'Reported by people who played it. Not a Rockstar statement.' },
  'DEV WORD': { color: '#00FFFF', short: 'DEV WORD', hint: 'Said by Rockstar staff' },
  THEORY: { color: '#FFE135', short: 'THEORY', hint: 'Speculation or unresolved. Handle with tongs.' },
};
export const TYPE_META: Record<ItemType, { label: string; icon: string }> = {
  screenshot: { label: 'Screenshot', icon: '▣' },
  blueprint: { label: 'Blueprint', icon: '▦' },
  note: { label: 'Note', icon: '✎' },
  location: { label: 'Location', icon: '⌖' },
};

// ───────────────────────── numbers shared with the database ─────────────────────────

export const BUCKET = 'investigation-evidence';
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const OK_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const BOARD_LIMIT = 5000;           // the database clamps coordinates to +-5000
export const NODE_W = 260;
export const NODE_H = 190;
export const COMMENT_MAX = 2000;
export const TITLE_MIN = 3;
export const TITLE_MAX = 120;
export const LABEL_MAX = 60;
export const DESC_MAX = 4000;
export const COORDS_MAX = 160;

// ───────────────────────── small helpers ─────────────────────────

export const statusMeta = (s: string) => STATUS_META[s as CaseStatus] || STATUS_META.open;
export const tagMeta = (t: string) => TAG_META[t as VerificationTag] || TAG_META.THEORY;
export const typeMeta = (t: string) => TYPE_META[t as ItemType] || TYPE_META.note;

export const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
export const clampBoard = (n: number): number => clamp(Number.isFinite(n) ? n : 0, -BOARD_LIMIT, BOARD_LIMIT);

/** net = confirms - disputes. Used for the little score on a card. */
export const netVotes = (e: Pick<EvidenceItem, 'upvotes_count' | 'disputes_count'>): number => e.upvotes_count - e.disputes_count;

export const isHttps = (u: string | null | undefined): u is string => typeof u === 'string' && /^https:\/\//i.test(u);
export const isHttp = (u: string | null | undefined): u is string => typeof u === 'string' && /^https?:\/\//i.test(u);

/** Where a source link points, for the small caption under it ("gamerant.com"). */
export function hostOf(u: string): string {
  try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u.slice(0, 40); }
}

/** Only pictures that live in our own evidence bucket are ever drawn, so a clue can never make a viewer's browser call a stranger's server. */
/** Evidence pictures live in the Supabase bucket, or (editor-curated frames) in this site's own /evidence/ folder. */
export const isEvidenceUrl = (u: unknown): u is string => typeof u === 'string' && (/^https:\/\/[^/]+\/storage\/v1\/object\/public\/investigation-evidence\/[\w./-]+$/.test(u) || /^https:\/\/vicecityhub\.github\.io\/vicecityhub\/evidence\/[\w-]+\.(webp|jpg|png)$/.test(u));

// ───────────────────────── spoiler shield ─────────────────────────

export type SpoilerPref = 'hide' | 'show';
export const SPOILER_KEY = 'vch_inv_spoilers';
interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }

/** Safe wrapper: private windows and blocked storage throw, so every access is wrapped. */
export function getStore(): Store | null {
  try { return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null; } catch { return null; }
}
export function loadSpoilerPref(store: Store | null): SpoilerPref {
  try { return store?.getItem(SPOILER_KEY) === 'show' ? 'show' : 'hide'; } catch { return 'hide'; }
}
export function saveSpoilerPref(store: Store | null, pref: SpoilerPref): void {
  try { store?.setItem(SPOILER_KEY, pref); } catch { /* storage blocked: the choice just lasts until the page closes */ }
}
/** A case or clue is blurred when it is an ending spoiler, the shield is up, and the visitor has not clicked it open yet. */
export const isShielded = (level: SpoilerLevel, pref: SpoilerPref, revealed: boolean): boolean => level === 'ending' && pref === 'hide' && !revealed;

// ───────────────────────── case directory ─────────────────────────

export interface CaseFilters { status: CaseStatus | 'all'; region: Region | 'all'; query: string }
export const NO_FILTERS: CaseFilters = { status: 'all', region: 'all', query: '' };

export function filterCases(cases: Investigation[], f: CaseFilters): Investigation[] {
  const q = f.query.trim().toLowerCase();
  return cases.filter((c) =>
    (f.status === 'all' || c.status === f.status) &&
    (f.region === 'all' || c.region === f.region) &&
    (!q || (c.title + ' ' + c.summary).toLowerCase().includes(q)));
}
export const sortCases = (cases: Investigation[]): Investigation[] => [...cases].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
export function statusCounts(cases: Investigation[]): Record<CaseStatus | 'all', number> {
  const out: Record<CaseStatus | 'all', number> = { all: cases.length, open: 0, in_progress: 0, confirmed: 0, debunked: 0 };
  for (const c of cases) out[c.status] += 1;
  return out;
}

// ───────────────────────── address (#slug and #slug/clue-id) ─────────────────────────

export interface HashTarget { slug: string | null; itemId: string | null }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parseHash(hash: string): HashTarget {
  const raw = (hash || '').replace(/^#/, '');
  if (!raw) return { slug: null, itemId: null };
  const [slug, item] = raw.split('/');
  return { slug: /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) ? slug : null, itemId: item && UUID.test(item) ? item : null };
}
export const hashFor = (slug: string | null, itemId?: string | null): string => (slug ? '#' + slug + (itemId ? '/' + itemId : '') : '');

// ───────────────────────── detective ranks ─────────────────────────

export interface Badge { name: string; color: string; min: number; next: number | null }
export const BADGES: Badge[] = [
  { name: 'Rookie', color: '#9ca3af', min: 0, next: 25 },
  { name: 'Gumshoe', color: '#00FFFF', min: 25, next: 75 },
  { name: 'Detective', color: '#44ff88', min: 75, next: 200 },
  { name: 'Lead Detective', color: '#FFE135', min: 200, next: 500 },
  { name: 'Chief Inspector', color: '#FF00FF', min: 500, next: null },
];
export function badgeFor(points: number): Badge {
  let out = BADGES[0];
  for (const b of BADGES) if (points >= b.min) out = b;
  return out;
}
/** 0..1 progress to the next rank (1 at the top). */
export function badgeProgress(points: number): number {
  const b = badgeFor(points);
  if (b.next === null) return 1;
  return clamp((points - b.min) / (b.next - b.min), 0, 1);
}
export const pointsLine = 'Points: 3 per clue, 10 per confirmed clue, 15 per blueprint, 2 per net upvote, 1 per comment.';

// ───────────────────────── placing a new pin ─────────────────────────

export interface Pos { x: number; y: number }
const CELL_X = NODE_W + 60;
const CELL_Y = NODE_H + 50;

const overlaps = (a: Pos, b: Pos, pad: number): boolean => Math.abs(a.x - b.x) < NODE_W + pad && Math.abs(a.y - b.y) < NODE_H + pad;

/**
 * The first free spot on a grid, searched in rings around `around` (default: the middle of the existing pins),
 * so a new card never lands on top of an old one. Used by the evidence studio and by the daily agent.
 */
export function nextFreePosition(existing: Pos[], around?: Pos): Pos {
  const pts = existing.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const center = around || (pts.length
    ? { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length }
    : { x: 0, y: 0 });
  const cx = Math.round(center.x / CELL_X);
  const cy = Math.round(center.y / CELL_Y);
  for (let ring = 0; ring < 40; ring++) {
    const cands: Pos[] = [];
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dy = -ring; dy <= ring; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        cands.push({ x: (cx + dx) * CELL_X, y: (cy + dy) * CELL_Y });
      }
    }
    cands.sort((a, b) => Math.hypot(a.x - center.x, a.y - center.y) - Math.hypot(b.x - center.x, b.y - center.y));
    for (const c of cands) {
      if (Math.abs(c.x) > BOARD_LIMIT - NODE_W || Math.abs(c.y) > BOARD_LIMIT - NODE_H) continue;
      if (!pts.some((p) => overlaps(c, p, 20))) return c;
    }
  }
  return { x: 0, y: 0 };
}

// ───────────────────────── red strings ─────────────────────────

export const pairKey = (a: string, b: string): string => (a < b ? a + '|' + b : b + '|' + a);
export const hasLink = (links: BoardLink[], a: string, b: string): boolean => {
  const k = pairKey(a, b);
  return links.some((l) => pairKey(l.from_item_id, l.to_item_id) === k);
};
export function cleanLabel(raw: string): string { return raw.replace(/\s+/g, ' ').trim().slice(0, LABEL_MAX); }

// ───────────────────────── comments ─────────────────────────

export interface CommentNode extends CaseComment { children: CommentNode[] }
/** Oldest first inside every level; replies whose parent was deleted are dropped with it (the database cascades the same way). */
export function buildCommentTree(rows: CaseComment[]): CommentNode[] {
  const byId = new Map<string, CommentNode>();
  for (const r of rows) byId.set(r.id, { ...r, children: [] });
  const roots: CommentNode[] = [];
  for (const n of byId.values()) {
    if (n.parent_id === null) roots.push(n);
    else byId.get(n.parent_id)?.children.push(n);
  }
  const sort = (xs: CommentNode[]) => { xs.sort((a, b) => a.created_at.localeCompare(b.created_at)); xs.forEach((x) => sort(x.children)); };
  sort(roots);
  return roots;
}
export const MAX_REPLY_DEPTH = 3; // the database allows four levels (0..3)
export const commentError = (body: string): string | null => {
  const t = body.trim();
  if (!t) return 'Say something first. Silence does not make a case.';
  if (t.length > COMMENT_MAX) return `That is ${t.length} characters. The limit is ${COMMENT_MAX}. Detectives are concise.`;
  return null;
};

// ───────────────────────── forms ─────────────────────────

export interface ClueDraft { title: string; description: string; item_type: ItemType; verification_tag: VerificationTag; map_coords: string; source_url: string }
export function clueError(d: ClueDraft): string | null {
  const t = d.title.trim();
  if (t.length < TITLE_MIN) return 'Give the clue a title (at least 3 characters). "Thing" does not count.';
  if (t.length > TITLE_MAX) return `Title is too long (${t.length}/${TITLE_MAX}).`;
  if (d.description.length > DESC_MAX) return `Description is too long (${d.description.length}/${DESC_MAX}).`;
  if (d.map_coords.length > COORDS_MAX) return `Map location is too long (${d.map_coords.length}/${COORDS_MAX}).`;
  if (d.source_url.trim() && !isHttp(d.source_url.trim())) return 'The source link has to start with http:// or https://.';
  return null;
}
export function imageFileError(f: { type: string; size: number }): string | null {
  if (!OK_IMAGE_TYPES.includes(f.type)) return `That file type (${f.type || 'unknown'}) is not supported. Use PNG, JPG or WebP.`;
  if (f.size > MAX_IMAGE_BYTES) return `That image is ${(f.size / 1048576).toFixed(1)} MB. The limit is 10 MB.`;
  return null;
}
export const extForMime = (mime: string): string => (mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : 'webp');

/** Database and storage errors in plain Hub language. The database raises `code: message`; anything unknown falls through unchanged. */
export function friendlyError(message: string): string {
  const m = message || '';
  const rules: [RegExp, string][] = [
    [/daily_limit: at most 30 clues/, 'Daily limit reached: 30 clues per 24 hours. The corkboard needs a rest.'],
    [/daily_limit: at most 100 strings/, 'Daily limit reached: 100 red strings per 24 hours. That is a lot of yarn.'],
    [/daily_limit: at most 80 comments/, 'Daily limit reached: 80 comments per 24 hours. Go outside, detective.'],
    [/rate_limited/, 'Easy on the corkboard, detective. Wait a few seconds and try again.'],
    [/own_clue/, 'You cannot vote on your own clue. Nice try.'],
    [/auth_required/, 'Sign in first. The Hub needs a name for the file.'],
    [/link_scope/, 'Both cards have to be on the same case board.'],
    [/thread_depth/, 'That thread is nested deep enough. Start a new comment instead.'],
    [/comment_scope/, 'That reply does not belong to this thread anymore.'],
    [/media_not_yours/, 'That image is not in your evidence folder. Upload it through the studio again.'],
    [/not_found/, 'That card is gone. Someone got there first.'],
    [/duplicate key|board_links_pair_uidx/, 'Those two cards already have a string between them.'],
    [/Bucket not found/i, 'The evidence bucket is not set up yet. Run supabase/17_investigations.sql first.'],
    [/row-level security|permission denied/i, 'The database said no. You can only change your own clues, strings and comments.'],
    [/exceeded the maximum allowed size|Payload too large/i, 'That image is over the 10 MB limit.'],
    [/mime type/i, 'Only PNG, JPG and WebP images are allowed.'],
    [/Failed to fetch|NetworkError|Load failed/i, 'Cannot reach the Hub database. Check your connection and try again.'],
  ];
  for (const [re, text] of rules) if (re.test(m)) return text;
  return m.replace(/^[a-z_]+:\s*/, '') || 'Something broke. Try again in a moment.';
}

// ───────────────────────── drawing (the vector layer of a screenshot or blueprint) ─────────────────────────

export const CANVAS_W = 1600;
export const CANVAS_H = 1000;
export const PALETTE = [
  { id: 'red', hex: '#ef4444', label: 'Red' },
  { id: 'amber', hex: '#f59e0b', label: 'Amber' },
  { id: 'cyan', hex: '#22d3ee', label: 'Cyan' },
  { id: 'white', hex: '#ffffff', label: 'White' },
] as const;
export const COLORS: string[] = PALETTE.map((p) => p.hex);
export const STROKES = [3, 6, 12] as const;
export const MAX_SHAPES = 400;
export const MAX_PEN_POINTS = 1500;
export const TEXT_MAX = 80;

export type Tool = 'pen' | 'arrow' | 'circle' | 'rect' | 'text';
export type Shape =
  | { t: 'pen'; c: string; w: number; pts: [number, number][] }
  | { t: 'arrow'; c: string; w: number; x1: number; y1: number; x2: number; y2: number }
  | { t: 'circle'; c: string; w: number; cx: number; cy: number; rx: number; ry: number }
  | { t: 'rect'; c: string; w: number; x: number; y: number; w2: number; h2: number }
  | { t: 'text'; c: string; w: number; x: number; y: number; text: string };

export interface DrawingDoc { v: 1; w: number; h: number; bg: 'image' | 'grid'; base_url?: string; shapes: Shape[] }

const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v * 10) / 10 : null);

function cleanShape(raw: any, w: number, h: number): Shape | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = typeof raw.c === 'string' && COLORS.includes(raw.c) ? raw.c : null;
  const sw = num(raw.w, 1, 40);
  if (!c || sw === null) return null;
  const X = (v: unknown) => num(v, -w, w * 2);
  const Y = (v: unknown) => num(v, -h, h * 2);
  switch (raw.t) {
    case 'pen': {
      if (!Array.isArray(raw.pts) || raw.pts.length < 1 || raw.pts.length > MAX_PEN_POINTS) return null;
      const pts: [number, number][] = [];
      for (const p of raw.pts) {
        const x = Array.isArray(p) ? X(p[0]) : null, y = Array.isArray(p) ? Y(p[1]) : null;
        if (x === null || y === null) return null;
        pts.push([x, y]);
      }
      return { t: 'pen', c, w: sw, pts };
    }
    case 'arrow': {
      const x1 = X(raw.x1), y1 = Y(raw.y1), x2 = X(raw.x2), y2 = Y(raw.y2);
      return x1 === null || y1 === null || x2 === null || y2 === null ? null : { t: 'arrow', c, w: sw, x1, y1, x2, y2 };
    }
    case 'circle': {
      const cx = X(raw.cx), cy = Y(raw.cy), rx = num(raw.rx, 0, w * 2), ry = num(raw.ry, 0, h * 2);
      return cx === null || cy === null || rx === null || ry === null ? null : { t: 'circle', c, w: sw, cx, cy, rx, ry };
    }
    case 'rect': {
      const x = X(raw.x), y = Y(raw.y), w2 = num(raw.w2, 0, w * 2), h2 = num(raw.h2, 0, h * 2);
      return x === null || y === null || w2 === null || h2 === null ? null : { t: 'rect', c, w: sw, x, y, w2, h2 };
    }
    case 'text': {
      const x = X(raw.x), y = Y(raw.y);
      const text = typeof raw.text === 'string' ? raw.text.replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX) : '';
      return x === null || y === null || !text ? null : { t: 'text', c, w: sw, x, y, text };
    }
    default: return null;
  }
}

/** Whatever is stored in `drawing_json`, turned into a document that is safe to draw, or null when it is not one. Never throws. */
export function parseDrawing(raw: unknown): DrawingDoc | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as any;
  const w = num(r.w, 100, 4000), h = num(r.h, 100, 4000);
  if (r.v !== 1 || w === null || h === null || (r.bg !== 'image' && r.bg !== 'grid') || !Array.isArray(r.shapes) || r.shapes.length > MAX_SHAPES) return null;
  const shapes: Shape[] = [];
  for (const s of r.shapes) {
    const ok = cleanShape(s, w, h);
    if (!ok) return null;
    shapes.push(ok);
  }
  const doc: DrawingDoc = { v: 1, w, h, bg: r.bg, shapes };
  if (r.bg === 'image') {
    if (!isEvidenceUrl(r.base_url)) return null;
    doc.base_url = r.base_url;
  }
  return doc;
}

export const emptyDrawing = (bg: 'image' | 'grid', w: number = CANVAS_W, h: number = CANVAS_H): DrawingDoc => ({ v: 1, w, h, bg, shapes: [] });

/** Fit a picture into the canvas limits without distorting it. */
export function fitSize(w: number, h: number, maxSide: number = CANVAS_W): { w: number; h: number } {
  if (!(w > 0) || !(h > 0)) return { w: CANVAS_W, h: CANVAS_H };
  const k = Math.min(1, maxSide / Math.max(w, h));
  return { w: Math.max(100, Math.round(w * k)), h: Math.max(100, Math.round(h * k)) };
}

/** Build a shape from the two corners of a drag. Returns null for a drag too small to mean anything. */
export function shapeFromDrag(tool: Exclude<Tool, 'pen' | 'text'>, c: string, w: number, x1: number, y1: number, x2: number, y2: number): Shape | null {
  const dx = x2 - x1, dy = y2 - y1;
  if (Math.hypot(dx, dy) < 6) return null;
  if (tool === 'arrow') return { t: 'arrow', c, w, x1, y1, x2, y2 };
  if (tool === 'circle') return { t: 'circle', c, w, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, rx: Math.abs(dx) / 2, ry: Math.abs(dy) / 2 };
  return { t: 'rect', c, w, x: Math.min(x1, x2), y: Math.min(y1, y2), w2: Math.abs(dx), h2: Math.abs(dy) };
}

/** Thin out a freehand stroke so a long scribble stays small in the database. Keeps the first and last point. */
export function simplifyPoints(pts: [number, number][], minDist: number = 2.5): [number, number][] {
  if (pts.length <= 2) return pts;
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const last = out[out.length - 1];
    if (Math.hypot(pts[i][0] - last[0], pts[i][1] - last[1]) >= minDist) out.push(pts[i]);
  }
  out.push(pts[pts.length - 1]);
  return out.slice(0, MAX_PEN_POINTS);
}

/** The minimal CanvasRenderingContext2D surface the renderer touches (lets tests pass a recorder). */
export interface Ctx2D {
  save(): void; restore(): void; beginPath(): void; moveTo(x: number, y: number): void; lineTo(x: number, y: number): void;
  stroke(): void; fill(): void; closePath(): void; fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void; ellipse(x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number): void;
  fillText(t: string, x: number, y: number): void; strokeText(t: string, x: number, y: number): void;
  drawImage(img: any, x: number, y: number, w: number, h: number): void;
  lineWidth: number; strokeStyle: any; fillStyle: any; lineCap: any; lineJoin: any; font: string; textBaseline: any; globalAlpha: number;
}

export function drawGrid(ctx: Ctx2D, w: number, h: number): void {
  ctx.save();
  ctx.fillStyle = '#0b1b3a';
  ctx.fillRect(0, 0, w, h);
  ctx.lineWidth = 1;
  for (let x = 0; x <= w; x += 20) {
    ctx.strokeStyle = x % 100 === 0 ? 'rgba(80,160,255,0.55)' : 'rgba(80,160,255,0.22)';
    ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke();
  }
  for (let y = 0; y <= h; y += 20) {
    ctx.strokeStyle = y % 100 === 0 ? 'rgba(80,160,255,0.55)' : 'rgba(80,160,255,0.22)';
    ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
  }
  ctx.restore();
}

export function drawShape(ctx: Ctx2D, s: Shape): void {
  ctx.save();
  ctx.strokeStyle = s.c; ctx.fillStyle = s.c; ctx.lineWidth = s.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (s.t === 'pen') {
    ctx.beginPath();
    s.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] + 0.01, s.pts[0][1]);
    ctx.stroke();
  } else if (s.t === 'arrow') {
    const ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
    const head = Math.max(16, s.w * 4);
    ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s.x2, s.y2);
    ctx.lineTo(s.x2 - head * Math.cos(ang - Math.PI / 7), s.y2 - head * Math.sin(ang - Math.PI / 7));
    ctx.lineTo(s.x2 - head * Math.cos(ang + Math.PI / 7), s.y2 - head * Math.sin(ang + Math.PI / 7));
    ctx.closePath(); ctx.fill();
  } else if (s.t === 'circle') {
    ctx.beginPath(); ctx.ellipse(s.cx, s.cy, Math.max(1, s.rx), Math.max(1, s.ry), 0, 0, Math.PI * 2); ctx.stroke();
  } else if (s.t === 'rect') {
    ctx.strokeRect(s.x, s.y, s.w2, s.h2);
  } else {
    const size = Math.max(22, s.w * 6);
    ctx.font = `700 ${size}px Rajdhani, Arial, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = Math.max(4, size / 5);
    ctx.strokeText(s.text, s.x, s.y);
    ctx.fillText(s.text, s.x, s.y);
  }
  ctx.restore();
}

/** Draw a whole document: the background (grid, or the base picture when one is given) and then every shape in order. */
export function renderDrawing(ctx: Ctx2D, doc: DrawingDoc, base: any | null, opts: { annotations?: boolean } = {}): void {
  if (doc.bg === 'grid') drawGrid(ctx, doc.w, doc.h);
  else if (base) ctx.drawImage(base, 0, 0, doc.w, doc.h);
  else { ctx.save(); ctx.fillStyle = '#0a0a0f'; ctx.fillRect(0, 0, doc.w, doc.h); ctx.restore(); }
  if (opts.annotations === false) return;
  for (const s of doc.shapes) drawShape(ctx, s);
}

// ───────────────────────── JSON-LD for a case ─────────────────────────

export function caseSummaryLine(c: Pick<Investigation, 'title' | 'status' | 'region'>, clueCount: number): string {
  return `${c.title}: ${statusMeta(c.status).label.toLowerCase()}, ${c.region}, ${clueCount} clue${clueCount === 1 ? '' : 's'} on the board`;
}
