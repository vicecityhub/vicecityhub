import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CATEGORIES, ID_PREFIX, LIMITS, validateFile, validateEntry, validateMissionIndex, validSourceUrl, distinctOutlets, outletOf,
  publishable, provenance, missionKey as schemaKey, missionOrder, makeId,
} from '../scripts/lib/guides-schema.mjs';
import { missionKey as appKey } from '../src/lib/guides.ts';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const DATA = read('../src/data/guides.json');
const PROV = read('../docs/guides-provenance.json');
const RAW = { ...DATA, entries: DATA.entries };

// ---------------------------------------------------------------------------------------------------------------------------------
// the published file

test('src/data/guides.json passes the schema: ids, mission index, walkthrough positions, no sources', () => {
  const problems = validateFile(DATA, { needId: true, published: true });
  assert.deepEqual(problems, []);
  assert.ok(DATA.entries.length >= 150, 'the library has real content');
});

test('every category has entries and the file lists them grouped, in the schema order', () => {
  const seen = [];
  for (const e of DATA.entries) if (seen[seen.length - 1] !== e.category) seen.push(e.category);
  assert.deepEqual(seen, CATEGORIES.filter((c) => DATA.entries.some((e) => e.category === c)), 'each category is one contiguous block');
  for (const c of CATEGORIES) assert.ok(DATA.entries.some((e) => e.category === c), `no entries in ${c}`);
});

test('walkthrough is in story order, every other category is A-Z by title', () => {
  const walk = DATA.entries.filter((e) => e.category === 'walkthrough');
  assert.deepEqual(walk.map((e) => e.order), [...walk.map((e) => e.order)].sort((a, b) => a - b));
  for (const c of CATEGORIES.filter((x) => x !== 'walkthrough')) {
    const titles = DATA.entries.filter((e) => e.category === c).map((e) => e.title);
    const sorted = [...titles].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
    assert.deepEqual(titles, sorted, `${c} is not sorted`);
  }
});

test('the page ships no outbound addresses and no research notes', () => {
  const text = JSON.stringify(DATA);
  assert.ok(!/https?:\/\//i.test(text), 'a link got into the published data');
  assert.ok(!/"sources"|"evidence"|"url"/.test(text), 'sources/evidence/url keys must stay out of the published file');
  for (const e of DATA.entries) {
    for (const k of Object.keys(e)) assert.ok(['id', 'category', 'title', 'summary', 'details', 'spoiler', 'tags', 'area', 'chapter', 'order', 'confidence', 'checked'].includes(k), `${e.id}: unexpected field ${k}`);
  }
});

test('ids: unique, prefixed by category, and equal to makeId(category, title)', () => {
  const seen = new Set();
  for (const e of DATA.entries) {
    assert.ok(!seen.has(e.id), `duplicate id ${e.id}`);
    seen.add(e.id);
    assert.ok(e.id.startsWith(ID_PREFIX[e.category] + '-'), `${e.id} has the wrong prefix for ${e.category}`);
    assert.ok(e.id.length <= LIMITS.id);
  }
  // ids are addresses (guides.html#id): they must not drift away from the title unless a collision forced a suffix
  for (const e of DATA.entries) assert.ok(e.id === makeId(e.category, e.title) || e.id.startsWith(makeId(e.category, e.title).slice(0, LIMITS.id - 3)), `${e.id} does not follow its title`);
});

test('an id can never be mistaken for a tab address (#all, #easter-egg, ...)', () => {
  for (const e of DATA.entries) assert.ok(e.id !== 'all' && !CATEGORIES.includes(e.id), e.id);
});

test('nobody is shown the same text twice: summaries are unique and are not repeated as a detail', () => {
  const summaries = new Map();
  for (const e of DATA.entries) {
    assert.ok(!summaries.has(e.summary), `${e.id} repeats the summary of ${summaries.get(e.summary)}`);
    summaries.set(e.summary, e.id);
    assert.ok(!e.details.includes(e.summary), `${e.id}: a detail repeats the summary`);
    assert.equal(new Set(e.details).size, e.details.length, `${e.id}: duplicate details`);
  }
});

test('checked dates are real days and not after the file date', () => {
  for (const e of DATA.entries) {
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(e.checked) && !Number.isNaN(Date.parse(e.checked)), `${e.id}: ${e.checked}`);
    assert.ok(e.checked <= DATA.updated, `${e.id} was checked after the file was updated`);
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------
// mission index

test('mission index: chapters ascend, every mission is unique, and the walkthrough follows it', () => {
  assert.deepEqual(validateMissionIndex(DATA.missionIndex), []);
  const total = DATA.missionIndex.reduce((n, c) => n + c.missions.length, 0);
  const walk = DATA.entries.filter((e) => e.category === 'walkthrough');
  assert.ok(total >= 90 && walk.length <= total, `${walk.length} write-ups for ${total} missions`);
  for (const e of walk) {
    const ch = DATA.missionIndex.find((c) => c.chapter === e.chapter);
    assert.ok(ch, `${e.id}: chapter ${e.chapter} is not in the index`);
    const pos = ch.missions.findIndex((m) => schemaKey(m) === schemaKey(e.title)) + 1;
    assert.ok(pos > 0, `${e.id}: not in chapter ${e.chapter}`);
    assert.equal(e.order, missionOrder(e.chapter, pos), `${e.id}: order`);
    assert.ok(ch.missions.includes(e.title), `${e.id}: title must use the index spelling`);
  }
});

test('the app and the schema match missions by the same key', () => {
  for (const e of DATA.entries) assert.equal(appKey(e.title), schemaKey(e.title), e.title);
  for (const c of DATA.missionIndex) for (const m of c.missions) assert.equal(appKey(m), schemaKey(m), m);
  assert.equal(appKey('Just A Scratch'), appKey('Just a Scratch'));
  assert.equal(appKey("Girls' Trip"), appKey('Girls Trip'));
});

// ---------------------------------------------------------------------------------------------------------------------------------
// provenance (the audit trail that stays out of the page)

test('every published entry has a provenance record with real source addresses, and nothing else is in there', () => {
  assert.deepEqual(Object.keys(PROV.entries).sort(), DATA.entries.map((e) => e.id).sort());
  for (const e of DATA.entries) {
    const p = PROV.entries[e.id];
    assert.equal(p.title, e.title, e.id);
    assert.equal(p.category, e.category, e.id);
    assert.equal(p.confidence, e.confidence, e.id);
    assert.equal(p.checked, e.checked, e.id);
    assert.ok(p.sources.length >= 1 && p.sources.length <= LIMITS.sources, `${e.id}: ${p.sources.length} sources`);
    for (const s of p.sources) assert.ok(validSourceUrl(s.url) && s.name, `${e.id}: ${s.url}`);
    assert.equal(new Set(p.sources.map((s) => s.url)).size, p.sources.length, `${e.id}: same address twice`);
  }
});

test('"high" confidence is honest: it needs two different outlets behind it', () => {
  for (const e of DATA.entries) {
    const n = distinctOutlets(PROV.entries[e.id].sources);
    assert.ok(n >= 1, e.id);
    if (e.confidence === 'high') assert.ok(n >= 2, `${e.id} is marked cross-checked but rests on ${n} outlet`);
  }
  assert.ok(DATA.entries.some((e) => e.confidence === 'high'), 'nothing is cross-checked at all?');
});

// ---------------------------------------------------------------------------------------------------------------------------------
// the schema is the gate: what it must refuse

const good = () => ({
  id: 'egg-test', category: 'easter-egg', title: 'A test egg', summary: 'A summary that is long enough to be a summary.', details: ['One detail.'],
  spoiler: 'none', tags: ['test'], area: null, confidence: 'medium', checked: '2026-11-28',
});

test('schema: a clean published entry passes; the same entry with sources does not', () => {
  assert.deepEqual(validateEntry(good(), { published: true }), []);
  assert.ok(validateEntry({ ...good(), sources: [{ name: 'X', url: 'https://example.com/a' }] }, { published: true }).some((m) => m.startsWith('sources')));
  assert.ok(validateEntry({ ...good(), evidence: ['x'] }, { published: true }).some((m) => m.startsWith('evidence')));
  assert.ok(validateEntry({ ...good(), note: 'x' }, { published: true }).some((m) => m.startsWith('unknown field')));
});

test('schema: links, markup and control characters in text are refused', () => {
  const bad = (over) => validateEntry({ ...good(), ...over }, { published: true });
  assert.ok(bad({ summary: 'Read more at https://example.com/page please, it is long.' }).length);
  assert.ok(bad({ summary: 'A summary with <b>markup</b> that is long enough.' }).length);
  assert.ok(bad({ details: ['two\nlines'] }).length);
  assert.ok(bad({ title: ' padded' }).length);
  assert.ok(bad({ title: 'x'.repeat(LIMITS.title + 1) }).length);
  assert.ok(bad({ summary: 'short' }).length);
  assert.ok(bad({ details: new Array(LIMITS.details + 1).fill('x') }).length);
  assert.ok(bad({ tags: ['Not Kebab'] }).length);
  assert.ok(bad({ tags: ['a', 'a'] }).length);
  assert.ok(bad({ spoiler: 'huge' }).length);
  assert.ok(bad({ confidence: 'low' }).length, 'low-confidence entries are never published');
  assert.ok(bad({ checked: '28/11/2026' }).length);
  assert.ok(bad({ category: 'secret' }).length);
  assert.ok(bad({ id: 'Bad Id' }).length);
});

test('schema: a walkthrough entry needs its chapter and order', () => {
  const w = { ...good(), category: 'walkthrough', id: 'mission-x' };
  assert.ok(validateEntry(w, { published: true }).some((m) => m.includes('chapter')));
  assert.deepEqual(validateEntry({ ...w, chapter: 1, order: 101 }, { published: true }), []);
  assert.ok(validateEntry({ ...w, chapter: 12, order: 101 }, { published: true }).length);
});

test('schema: raw research entries need 1-6 clean source addresses', () => {
  const raw = (sources) => validateEntry({ ...good(), sources }, { needId: false });
  assert.deepEqual(raw([{ name: 'Outlet', url: 'https://example.com/a' }]), []);
  assert.ok(raw([]).length);
  assert.ok(raw([{ name: 'Outlet', url: 'http://example.com/a' }]).length, 'plain http is refused');
  assert.ok(raw([{ name: 'Outlet', url: 'https://example.com/a?utm_source=x' }]).length, 'tracking parameters are refused');
  assert.ok(raw([{ name: 'Outlet', url: 'https://user:pw@example.com/a' }]).length, 'credentials in an address are refused');
  assert.ok(raw([{ name: 'Outlet', url: 'https://localhost/a' }]).length);
  assert.ok(raw([{ name: 'A', url: 'https://example.com/a' }, { name: 'B', url: 'https://example.com/a' }]).length, 'the same address twice');
  assert.ok(raw(new Array(7).fill(0).map((_, i) => ({ name: 'S', url: `https://example.com/${i}` }))).length);
});

test('schema: file checks catch duplicates and a walkthrough that is not where the index says', () => {
  const idx = [{ chapter: 1, missions: ['Alpha', 'Beta'] }];
  const w = (title, order, id) => ({ ...good(), category: 'walkthrough', id, title, chapter: 1, order });
  const ok = { updated: '2026-11-28', missionIndex: idx, entries: [w('Alpha', 101, 'mission-alpha'), w('Beta', 102, 'mission-beta')] };
  assert.deepEqual(validateFile(ok, { published: true }), []);
  assert.ok(validateFile({ ...ok, entries: [w('Alpha', 102, 'mission-alpha')] }, { published: true }).some((m) => m.includes('should be 1/101')));
  assert.ok(validateFile({ ...ok, entries: [w('Gamma', 103, 'mission-gamma')] }, { published: true }).some((m) => m.includes('not in the mission index')));
  assert.ok(validateFile({ ...ok, entries: [w('Alpha', 101, 'mission-alpha'), w('Alpha', 101, 'mission-alpha')] }, { published: true }).some((m) => m.includes('duplicate')));
  assert.ok(validateMissionIndex([{ chapter: 1, missions: ['A', 'a!'] }]).some((m) => m.includes('duplicate')));
  assert.ok(validateMissionIndex([{ chapter: 2, missions: ['A'] }, { chapter: 1, missions: ['B'] }]).some((m) => m.includes('ascending')));
});

test('schema helpers: publishable drops research fields, provenance keeps the audit trail, outlets ignore www and paths', () => {
  const e = { ...good(), sources: [{ name: 'A', url: 'https://www.example.com/x' }, { name: 'B', url: 'https://example.com/y' }], evidence: ['note'], extra: 1 };
  const pub = publishable(e);
  assert.ok(!('sources' in pub) && !('evidence' in pub) && !('extra' in pub));
  assert.deepEqual(validateEntry(pub, { published: true }), []);
  assert.equal(provenance(e).sources.length, 2);
  assert.equal(outletOf('https://www.Example.com/x?y=1'), 'example.com');
  assert.equal(distinctOutlets(e.sources), 1, 'two pages of one site are one outlet');
  assert.equal(distinctOutlets([{ url: 'https://a.com/1' }, { url: 'https://b.com/1' }]), 2);
  assert.equal(distinctOutlets([]), 0);
});
