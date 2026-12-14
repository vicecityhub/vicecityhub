/**
 * Vice City Hub - guides data model (ASCII-only on purpose, like scripts/lib/seo.mjs).
 *
 * Two shapes, one file that says what is valid:
 *  - RAW research files  { updated?, entries: [...] }  every entry carries `sources` (1-6 pages it was compiled from) and optional
 *    `evidence` notes. They live outside the repo while the research is being done and are merged by scripts/merge-guides.mjs.
 *  - PUBLISHED data      src/data/guides.json = { updated, missionIndex, entries }  the fields the page shows, nothing else. No
 *    `sources`, no `evidence`: the page carries no outbound links. The audit trail (which pages an entry was compiled from, when it
 *    was checked) is kept in docs/guides-provenance.json, written by the same merge script.
 * Read by the React page (src/pages/Guides.tsx via src/lib/guides.ts) and by tests/guidesData.test.mjs.
 *
 * Rules that matter more than the shape:
 *  - text is written in our own words: facts are gathered, sentences are never copied from the pages they came from;
 *  - nothing is invented: no source, no entry (checked at merge time, enforced here for raw files);
 *  - `confidence: high` is PUBLISHED only when the entry was compiled from at least two different outlets (distinctOutlets) and the
 *    researcher found them in agreement; anything else is published as `medium` (the merge script downgrades a high claim that rests on
 *    one outlet). The page says so in the entry's window and offers a "cross-checked only" filter;
 *  - `spoiler` is about the STORY (plot events, who lives, endings), not about secrets in general.
 */

export const CATEGORIES = ['walkthrough', 'side-quest', 'easter-egg', 'collectible', 'tip', 'cheat', 'code', 'glitch'];
export const SPOILERS = ['none', 'mild', 'major'];
export const CONFIDENCE = ['high', 'medium'];
/** id prefix per category: keeps ids (= deep-link addresses) unique and readable */
export const ID_PREFIX = { walkthrough: 'mission', 'side-quest': 'side', 'easter-egg': 'egg', collectible: 'collect', tip: 'tip', cheat: 'cheat', code: 'code', glitch: 'glitch' };

export const LIMITS = { title: 90, summary: 280, summaryMin: 20, detail: 260, details: 10, tags: 8, tag: 32, sources: 6, sourceName: 40, area: 80, evidence: 3, evidenceLen: 220, id: 80, mission: 60, chapters: 9 };

const TAG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
// anything that could turn a text field into markup, a link or an instruction channel
const BAD_TEXT = /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]|https?:\/\/|javascript:|data:text/i;

/** Same recipe as slugify() in scripts/lib/seo.mjs (kept here so the schema has no dependencies). */
export const slugify = (t) =>
  String(t || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');

export const makeId = (category, title) => `${ID_PREFIX[category] || 'guide'}-${slugify(title)}`;

/** Missions are matched by name with case, punctuation and spacing ignored ("Just A Scratch" = "Just a Scratch"). */
export const missionKey = (t) => String(t || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** A walkthrough entry's position in the whole story: chapter * 100 + its place (1-based) in that chapter's mission list. */
export const missionOrder = (chapter, position) => chapter * 100 + position;

const isStr = (v) => typeof v === 'string';
const text = (v, max, min = 1) => isStr(v) && v === v.trim() && v.length >= min && v.length <= max && !BAD_TEXT.test(v) && !/\s{2,}|\n/.test(v);

/** The outlet behind an address: its host without "www." (two pages of one site are still one outlet). */
export const outletOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
export const distinctOutlets = (sources) => new Set((sources || []).map((s) => outletOf(s && s.url)).filter(Boolean)).size;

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

/**
 * Returns a list of problems (empty = valid).
 *   opts.needId     false for raw research output, where ids are assigned at merge time
 *   opts.published  true for src/data/guides.json: sources/evidence must be ABSENT (they never reach the page)
 */
export function validateEntry(e, opts = {}) {
  const { needId = true, published = false } = opts;
  const bad = [];
  const add = (m) => bad.push(m);
  if (!e || typeof e !== 'object' || Array.isArray(e)) return ['not an object'];

  if (needId) { if (!isStr(e.id) || !ID_RE.test(e.id) || e.id.length > LIMITS.id) add('id: lowercase kebab-case, <= ' + LIMITS.id); }
  if (!CATEGORIES.includes(e.category)) add('category: one of ' + CATEGORIES.join(', '));
  if (!text(e.title, LIMITS.title)) add('title: 1-' + LIMITS.title + ' chars, one line, no markup or links');
  if (!text(e.summary, LIMITS.summary, LIMITS.summaryMin)) add('summary: ' + LIMITS.summaryMin + '-' + LIMITS.summary + ' chars, one line, no markup or links');
  if (!Array.isArray(e.details) || e.details.length > LIMITS.details) add('details: array of at most ' + LIMITS.details);
  else e.details.forEach((d, i) => { if (!text(d, LIMITS.detail)) add('details[' + i + ']: 1-' + LIMITS.detail + ' chars, one line, no markup or links'); });
  if (!SPOILERS.includes(e.spoiler)) add('spoiler: one of ' + SPOILERS.join(', '));
  if (!Array.isArray(e.tags) || e.tags.length > LIMITS.tags) add('tags: array of at most ' + LIMITS.tags);
  else e.tags.forEach((t, i) => { if (!isStr(t) || !TAG_RE.test(t) || t.length > LIMITS.tag) add('tags[' + i + ']: lowercase kebab-case'); });
  if (e.tags && new Set(e.tags).size !== e.tags.length) add('tags: duplicates');
  if (!(e.area === null || e.area === undefined || text(e.area, LIMITS.area))) add('area: string or null');
  if (!(e.chapter === null || e.chapter === undefined || (Number.isInteger(e.chapter) && e.chapter >= 0 && e.chapter <= 9))) add('chapter: integer 0-9 (0 = prologue) or null');
  if (!(e.order === null || e.order === undefined || (Number.isInteger(e.order) && e.order >= 1 && e.order <= 999))) add('order: positive integer or null');
  if (e.category === 'walkthrough') {
    if (e.chapter === null || e.chapter === undefined) add('walkthrough: chapter is required');
    if (e.order === null || e.order === undefined) add('walkthrough: order is required (chapter * 100 + position in that chapter)');
  }
  if (!isStr(e.checked) || !DAY_RE.test(e.checked)) add('checked: YYYY-MM-DD');
  if (!CONFIDENCE.includes(e.confidence)) add('confidence: one of ' + CONFIDENCE.join(', ') + ' (low-confidence entries are not published)');

  if (published) {
    // the page must stay free of outbound references: the audit trail lives in docs/guides-provenance.json
    if ('sources' in e) add('sources: not allowed in published data (see docs/guides-provenance.json)');
    if ('evidence' in e) add('evidence: not allowed in published data');
    const extra = Object.keys(e).filter((k) => !PUBLISHED_KEYS.includes(k));
    if (extra.length) add('unknown field(s): ' + extra.join(', '));
  } else {
    if (!Array.isArray(e.sources) || e.sources.length < 1 || e.sources.length > LIMITS.sources) add('sources: 1-' + LIMITS.sources + ' entries');
    else {
      e.sources.forEach((s, i) => {
        if (!s || typeof s !== 'object') return add('sources[' + i + ']: not an object');
        if (!text(s.name, LIMITS.sourceName)) add('sources[' + i + '].name: 1-' + LIMITS.sourceName + ' chars');
        if (!validSourceUrl(s.url)) add('sources[' + i + '].url: plain https address without tracking parameters');
      });
      const urls = e.sources.map((s) => s && s.url);
      if (new Set(urls).size !== urls.length) add('sources: the same address twice');
    }
    if (e.evidence !== undefined) {
      if (!Array.isArray(e.evidence) || e.evidence.length > LIMITS.evidence || e.evidence.some((x) => !isStr(x) || x.length > LIMITS.evidenceLen)) add('evidence: at most ' + LIMITS.evidence + ' short strings (research notes only, stripped before publishing)');
    }
  }
  return bad;
}

/** Keys a published entry may have. */
export const PUBLISHED_KEYS = ['id', 'category', 'title', 'summary', 'details', 'spoiler', 'tags', 'area', 'chapter', 'order', 'confidence', 'checked'];

/** The fields that are published; anything else (research notes, sources) is dropped. */
export function publishable(e) {
  const out = {
    id: e.id, category: e.category, title: e.title, summary: e.summary, details: e.details || [], spoiler: e.spoiler,
    tags: e.tags || [], area: e.area ?? null, confidence: e.confidence, checked: e.checked,
  };
  if (e.chapter !== null && e.chapter !== undefined) out.chapter = e.chapter;
  if (e.order !== null && e.order !== undefined) out.order = e.order;
  return out;
}

/** The audit record kept next to the repo (not published on the site): where an entry came from. */
export function provenance(e) {
  return { title: e.title, category: e.category, confidence: e.confidence, checked: e.checked, sources: e.sources.map((s) => ({ name: s.name, url: s.url })) };
}

/** Mission list per chapter: [{ chapter: 1, missions: ['Prologue', ...] }, ...] with unique names (after missionKey) overall. */
export function validateMissionIndex(idx) {
  const problems = [];
  if (!Array.isArray(idx) || idx.length < 1 || idx.length > LIMITS.chapters) return ['missionIndex: array of 1-' + LIMITS.chapters + ' chapters'];
  const keys = new Set();
  let prev = 0;
  idx.forEach((c, i) => {
    if (!c || !Number.isInteger(c.chapter) || c.chapter < 1 || c.chapter > 9) return problems.push('missionIndex[' + i + ']: chapter 1-9');
    if (c.chapter <= prev) problems.push('missionIndex[' + i + ']: chapters must be ascending');
    prev = c.chapter;
    if (!Array.isArray(c.missions) || c.missions.length < 1 || c.missions.length > 98) return problems.push('missionIndex[' + i + ']: missions array of 1-98 names');
    c.missions.forEach((m, j) => {
      if (!text(m, LIMITS.mission)) problems.push('missionIndex[' + i + '].missions[' + j + ']: 1-' + LIMITS.mission + ' chars, one line');
      const k = missionKey(m);
      if (keys.has(k)) problems.push('missionIndex: duplicate mission ' + m);
      keys.add(k);
    });
  });
  return problems;
}

/**
 * Whole-file checks: shape, unique ids, unique titles per category, and (published files) every walkthrough entry sits exactly where
 * the mission index says it does.
 */
export function validateFile(data, opts = {}) {
  const problems = [];
  if (!data || typeof data !== 'object' || !Array.isArray(data.entries)) return ['file: expected { updated, entries: [] }'];
  if (!DAY_RE.test(String(data.updated))) problems.push('file: updated must be YYYY-MM-DD');
  const ids = new Set();
  const titles = new Set();
  data.entries.forEach((e, i) => {
    for (const m of validateEntry(e, opts)) problems.push(`#${i} ${e && (e.id || e.title) || '?'}: ${m}`);
    if (e && e.id) { if (ids.has(e.id)) problems.push(`#${i}: duplicate id ${e.id}`); ids.add(e.id); }
    const key = e && `${e.category}|${String(e.title).toLowerCase()}`;
    if (key) { if (titles.has(key)) problems.push(`#${i}: duplicate title in ${e.category}: ${e.title}`); titles.add(key); }
  });
  const orders = data.entries.filter((e) => e && e.category === 'walkthrough').map((e) => e.order);
  if (new Set(orders).size !== orders.length) problems.push('walkthrough: two missions share the same order');

  if (opts.published) {
    const idxProblems = validateMissionIndex(data.missionIndex);
    problems.push(...idxProblems);
    if (!idxProblems.length) {
      const where = new Map();
      for (const c of data.missionIndex) c.missions.forEach((m, j) => where.set(missionKey(m), { chapter: c.chapter, order: missionOrder(c.chapter, j + 1) }));
      for (const e of data.entries) {
        if (!e || e.category !== 'walkthrough') continue;
        const at = where.get(missionKey(e.title));
        if (!at) problems.push(`walkthrough ${e.id || e.title}: not in the mission index`);
        else if (at.chapter !== e.chapter || at.order !== e.order) problems.push(`walkthrough ${e.id || e.title}: chapter/order should be ${at.chapter}/${at.order}`);
      }
    }
  }
  return problems;
}
