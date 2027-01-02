/**
 * Vice City Hub - factions data model (ASCII-only on purpose, like scripts/lib/guides-schema.mjs and scripts/lib/seo.mjs).
 *
 * Two files, one job each:
 *  - src/data/factions.json  { updated, entries }  what the page shows and nothing else. No source addresses: the page carries
 *    no outbound links (same rule as the guides).
 *  - docs/factions-provenance.json  { updated, entries: { <id>: { name, checked, confidence, sources, photo } } }  the audit trail:
 *    which pages a faction was compiled from, and which picture it still wants. It is never deployed (scripts/verify-dist.mjs fails
 *    if one of its addresses shows up in dist/).
 * Read by the React page (src/pages/Factions.tsx via src/lib/factions.ts), by vite-plugins/agent-surface.ts, by scripts/verify-dist.mjs
 * and by tests/factionsData.test.mjs.
 *
 * Rules that matter more than the shape:
 *  - text is written in our own words: facts are gathered, sentences are never copied from the pages they came from;
 *  - nothing is invented. Where the sources are silent the entry says so (a "no source names a leader" line is data too);
 *  - a claim that rests on one outlet says "one guide" or "one wiki"; a guess is a `theory` secret and starts with "Unconfirmed" or "Rumor";
 *  - `spoiler` is about the STORY (plot events, who lives, endings): a `story` secret is never "none";
 *  - a picture that is not an in-game screenshot carries a caption that says so.
 */

export const KINDS = ['gang', 'crew', 'other'];
export const SPOILERS = ['none', 'mild', 'major'];
export const SECRET_KINDS = ['loot', 'detail', 'story', 'theory'];
export const CONFIDENCE = ['high', 'medium'];
/** words that must not be a faction id: they are the kind tabs and the "everything" tab in the page address (factions.html#all) */
export const RESERVED_IDS = ['all', 'gang', 'crew', 'other', 'gangs', 'crews'];

export const LIMITS = {
  id: 40, name: 60, aka: 40, tagline: 120, summary: 460, summaryMin: 40, home: 80, trade: 80,
  history: 3, historyLen: 560, secrets: 10, secretLen: 620, hideouts: 8, hideoutName: 60, area: 80, note: 170,
  alt: 420, altMin: 20, caption: 120, source: 40, sources: 12, photoWanted: 240, imageSide: 4096, imageSideMin: 320,
};

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MONOGRAM_RE = /^[A-Z0-9&$]{1,4}$/;
const IMG_RE = /^factions\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:webp|avif)$/;
// anything that could turn a text field into markup, a link or an instruction channel
const BAD_TEXT = /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]|https?:\/\/|javascript:|data:text/i;
// the site copy has no long dashes (house style): a comma, a colon or a plain hyphen does the job
const LONG_DASH = /[\u2013\u2014]/;

const isStr = (v) => typeof v === 'string';
const text = (v, max, min = 1) => isStr(v) && v === v.trim() && v.length >= min && v.length <= max && !BAD_TEXT.test(v) && !/\s{2,}|\n/.test(v);

/** Keys a published entry may have. */
export const PUBLISHED_KEYS = ['id', 'name', 'aka', 'kind', 'color', 'monogram', 'tagline', 'summary', 'home', 'trade', 'history', 'secrets', 'hideouts', 'image', 'confidence', 'checked'];
const SECRET_KEYS = ['kind', 'spoiler', 'text'];
const HIDEOUT_KEYS = ['name', 'area', 'note'];
const IMAGE_KEYS = ['src', 'width', 'height', 'alt', 'caption'];

/** The outlet behind an address: its host without "www.". */
export const outletOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };

/** A source address must be plain https to a real host, without credentials or tracking noise. */
export function validSourceUrl(u) {
  if (!isStr(u) || u.length > 300) return false;
  let x;
  try { x = new URL(u); } catch { return false; }
  if (x.protocol !== 'https:' || x.username || x.password) return false;
  if (!x.hostname.includes('.') || /^(localhost|127\.|10\.|192\.168\.)/.test(x.hostname)) return false;
  if (/(^|[?&])(utm_[a-z]+|fbclid|gclid|si|ref|token|key|apikey|access_token)=/i.test(x.search)) return false;
  return true;
}

/** Returns a list of problems for one published entry (empty = valid). */
export function validateEntry(e) {
  const bad = [];
  const add = (m) => bad.push(m);
  if (!e || typeof e !== 'object' || Array.isArray(e)) return ['not an object'];

  const extra = Object.keys(e).filter((k) => !PUBLISHED_KEYS.includes(k));
  if (extra.length) add('unknown field(s): ' + extra.join(', ') + ' (sources and research notes belong in docs/factions-provenance.json)');

  if (!isStr(e.id) || !ID_RE.test(e.id) || e.id.length > LIMITS.id) add('id: lowercase kebab-case, <= ' + LIMITS.id);
  else if (RESERVED_IDS.includes(e.id)) add('id: "' + e.id + '" is reserved for the page address');
  if (!text(e.name, LIMITS.name)) add('name: 1-' + LIMITS.name + ' chars, one line, no markup or links');
  if (!(e.aka === null || text(e.aka, LIMITS.aka))) add('aka: string (<= ' + LIMITS.aka + ') or null');
  if (!KINDS.includes(e.kind)) add('kind: one of ' + KINDS.join(', '));
  if (!isStr(e.color) || !COLOR_RE.test(e.color)) add('color: #RRGGBB');
  if (!isStr(e.monogram) || !MONOGRAM_RE.test(e.monogram)) add('monogram: 1-4 characters, A-Z, 0-9, & or $ (the emblem shown when there is no picture)');
  if (!text(e.tagline, LIMITS.tagline)) add('tagline: 1-' + LIMITS.tagline + ' chars, one line');
  if (!text(e.summary, LIMITS.summary, LIMITS.summaryMin)) add('summary: ' + LIMITS.summaryMin + '-' + LIMITS.summary + ' chars, one line');
  if (!text(e.home, LIMITS.home)) add('home: 1-' + LIMITS.home + ' chars');
  if (!text(e.trade, LIMITS.trade)) add('trade: 1-' + LIMITS.trade + ' chars');

  if (!Array.isArray(e.history) || e.history.length < 1 || e.history.length > LIMITS.history) add('history: 1-' + LIMITS.history + ' paragraphs');
  else e.history.forEach((h, i) => { if (!text(h, LIMITS.historyLen)) add('history[' + i + ']: 1-' + LIMITS.historyLen + ' chars, one line, no markup or links'); });

  if (!Array.isArray(e.secrets) || e.secrets.length > LIMITS.secrets) add('secrets: array of at most ' + LIMITS.secrets);
  else {
    e.secrets.forEach((s, i) => {
      const w = 'secrets[' + i + ']';
      if (!s || typeof s !== 'object' || Array.isArray(s)) return add(w + ': not an object');
      const x = Object.keys(s).filter((k) => !SECRET_KEYS.includes(k));
      if (x.length) add(w + ': unknown field(s): ' + x.join(', '));
      if (!SECRET_KINDS.includes(s.kind)) add(w + '.kind: one of ' + SECRET_KINDS.join(', '));
      if (!SPOILERS.includes(s.spoiler)) add(w + '.spoiler: one of ' + SPOILERS.join(', '));
      if (!text(s.text, LIMITS.secretLen)) add(w + '.text: 1-' + LIMITS.secretLen + ' chars, one line, no markup or links');
      if (s.kind === 'story' && s.spoiler === 'none') add(w + ': a story secret is a story spoiler (mild or major), never none');
      if (s.kind === 'theory' && isStr(s.text) && !/^(Unconfirmed|Rumor)\b/.test(s.text)) add(w + ': a theory must start with "Unconfirmed" or "Rumor"');
    });
  }

  if (!Array.isArray(e.hideouts) || e.hideouts.length > LIMITS.hideouts) add('hideouts: array of at most ' + LIMITS.hideouts);
  else {
    e.hideouts.forEach((h, i) => {
      const w = 'hideouts[' + i + ']';
      if (!h || typeof h !== 'object' || Array.isArray(h)) return add(w + ': not an object');
      const x = Object.keys(h).filter((k) => !HIDEOUT_KEYS.includes(k));
      if (x.length) add(w + ': unknown field(s): ' + x.join(', '));
      if (!text(h.name, LIMITS.hideoutName)) add(w + '.name: 1-' + LIMITS.hideoutName + ' chars');
      if (!(h.area === null || text(h.area, LIMITS.area))) add(w + '.area: string or null');
      if (!text(h.note, LIMITS.note)) add(w + '.note: 1-' + LIMITS.note + ' chars');
    });
    const names = e.hideouts.map((h) => h && String(h.name).toLowerCase());
    if (new Set(names).size !== names.length) add('hideouts: the same name twice');
  }

  if (e.image !== null) {
    const im = e.image;
    if (!im || typeof im !== 'object' || Array.isArray(im)) add('image: object or null');
    else {
      const x = Object.keys(im).filter((k) => !IMAGE_KEYS.includes(k));
      if (x.length) add('image: unknown field(s): ' + x.join(', '));
      if (!isStr(im.src) || !IMG_RE.test(im.src)) add('image.src: factions/<name>.webp (or .avif), relative to public/');
      for (const k of ['width', 'height']) {
        if (!Number.isInteger(im[k]) || im[k] < LIMITS.imageSideMin || im[k] > LIMITS.imageSide) add('image.' + k + ': integer ' + LIMITS.imageSideMin + '-' + LIMITS.imageSide);
      }
      if (!text(im.alt, LIMITS.alt, LIMITS.altMin)) add('image.alt: ' + LIMITS.altMin + '-' + LIMITS.alt + ' chars, describes what is visible');
      if (!text(im.caption, LIMITS.caption)) add('image.caption: 1-' + LIMITS.caption + ' chars (say what the picture is: in-game screenshot or concept image)');
    }
  }

  if (!CONFIDENCE.includes(e.confidence)) add('confidence: one of ' + CONFIDENCE.join(', ') + ' (low-confidence entries are not published)');
  if (!isStr(e.checked) || !DAY_RE.test(e.checked)) add('checked: YYYY-MM-DD');

  // house style: no long dashes anywhere in the copy
  const flat = JSON.stringify(e);
  if (LONG_DASH.test(flat)) add('text: contains an en or em dash (use a comma, a colon or a hyphen)');
  return bad;
}

/** Whole-file checks: shape, unique ids and names. */
export function validateFile(data) {
  const problems = [];
  if (!data || typeof data !== 'object' || !Array.isArray(data.entries)) return ['file: expected { updated, entries: [] }'];
  const extra = Object.keys(data).filter((k) => !['updated', 'entries'].includes(k));
  if (extra.length) problems.push('file: unknown field(s): ' + extra.join(', '));
  if (!DAY_RE.test(String(data.updated))) problems.push('file: updated must be YYYY-MM-DD');
  if (data.entries.length < 1) problems.push('file: no entries');
  const ids = new Set();
  const names = new Set();
  data.entries.forEach((e, i) => {
    for (const m of validateEntry(e)) problems.push('#' + i + ' ' + ((e && (e.id || e.name)) || '?') + ': ' + m);
    if (e && e.id) { if (ids.has(e.id)) problems.push('#' + i + ': duplicate id ' + e.id); ids.add(e.id); }
    const key = e && String(e.name).toLowerCase();
    if (key) { if (names.has(key)) problems.push('#' + i + ': duplicate name ' + e.name); names.add(key); }
  });
  return problems;
}

/**
 * The audit trail (docs/factions-provenance.json): every published faction has an entry with 1-12 distinct source pages, and every
 * faction without a published image says which picture it still wants. `data` is the published file.
 */
export function validateProvenance(prov, data) {
  const problems = [];
  if (!prov || typeof prov !== 'object' || !prov.entries || typeof prov.entries !== 'object') return ['provenance: expected { updated, entries: { id: {...} } }'];
  if (!DAY_RE.test(String(prov.updated))) problems.push('provenance: updated must be YYYY-MM-DD');
  const published = new Map((data && data.entries ? data.entries : []).map((e) => [e.id, e]));
  for (const id of Object.keys(prov.entries)) if (!published.has(id)) problems.push('provenance: "' + id + '" is not a published faction');
  for (const [id, e] of published) {
    const p = prov.entries[id];
    if (!p || typeof p !== 'object') { problems.push('provenance: ' + id + ' has no record'); continue; }
    const w = 'provenance ' + id;
    if (p.name !== e.name) problems.push(w + ': name differs from the published one');
    if (!isStr(p.checked) || !DAY_RE.test(p.checked)) problems.push(w + ': checked must be YYYY-MM-DD');
    if (!CONFIDENCE.includes(p.confidence)) problems.push(w + ': confidence');
    if (!Array.isArray(p.sources) || p.sources.length < 1 || p.sources.length > LIMITS.sources) problems.push(w + ': sources: 1-' + LIMITS.sources + ' entries');
    else {
      p.sources.forEach((s, i) => {
        if (!s || typeof s !== 'object') return problems.push(w + ': sources[' + i + '] not an object');
        if (!text(s.name, LIMITS.source)) problems.push(w + ': sources[' + i + '].name: 1-' + LIMITS.source + ' chars');
        if (!validSourceUrl(s.url)) problems.push(w + ': sources[' + i + '].url: plain https address without tracking parameters');
      });
      const urls = p.sources.map((s) => s && s.url);
      if (new Set(urls).size !== urls.length) problems.push(w + ': the same address twice');
    }
    if (e.image) {
      if (!p.photo || p.photo.status !== 'supplied' || p.photo.file !== e.image.src) problems.push(w + ': photo should be { status: "supplied", file: "' + e.image.src + '" }');
    } else if (!p.photo || p.photo.status !== 'wanted' || !text(p.photo.wanted, LIMITS.photoWanted, 20) || !isStr(p.photo.file) || !IMG_RE.test(p.photo.file)) {
      problems.push(w + ': a faction without a picture needs photo: { status: "wanted", wanted: "<the shot we want>", file: "factions/<id>.webp" }');
    }
  }
  return problems;
}

/** Same recipe as slugify() in scripts/lib/seo.mjs (kept here so the schema has no dependencies). */
export const slugify = (t) =>
  String(t || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
