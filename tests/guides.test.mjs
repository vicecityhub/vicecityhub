import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CATEGORIES, CATEGORY_META, DEFAULT_CATEGORY, DEFAULT_SHIELD, DONE_KEY, SHIELD_KEY, NO_FILTERS,
  norm, queryTokens, missionKey, tagLabel, fmtDate, score, applyFilters, categoryCounts, hasNarrowing, sortEntries, topTags, areaOptions,
  chapterBlocks, progress, getStore, loadDone, saveDone, loadShield, saveShield, isShielded, spoilerLabel, parseHash, hashFor, neighbors, pickRandom,
  summarize, correctionHref, isCategory, isTrackable,
} from '../src/lib/guides.ts';

const DATA = JSON.parse(readFileSync(new URL('../src/data/guides.json', import.meta.url), 'utf8'));
const E = (over = {}) => ({
  id: 'egg-x', category: 'easter-egg', title: 'X', summary: 'A summary that is long enough.', details: [], spoiler: 'none', tags: [], area: null,
  confidence: 'medium', checked: '2026-11-28', ...over,
});
const F = (over = {}) => ({ ...NO_FILTERS, category: 'all', ...over });

// ---------------------------------------------------------------------------------------------------------------------------------
// text and search

test('norm and queryTokens: case, accents and punctuation do not matter, at most 8 words', () => {
  assert.equal(norm('Café DEL Mar'), 'cafe del mar');
  assert.deepEqual(queryTokens('  Ocean   Beach! '), ['ocean', 'beach']);
  assert.deepEqual(queryTokens('$250,000'), ['250', '000']);
  assert.deepEqual(queryTokens(''), []);
  assert.deepEqual(queryTokens('???'), []);
  assert.equal(queryTokens('a b c d e f g h i j').length, 8);
  assert.equal(missionKey("Girls' Trip"), 'girlstrip');
  assert.equal(tagLabel('key-lento'), 'key lento');
});

test('fmtDate is time-zone proof and forgiving', () => {
  assert.equal(fmtDate('2026-11-28'), 'Nov 28, 2026');
  assert.equal(fmtDate('2026-01-05'), 'Jan 5, 2026');
  assert.equal(fmtDate('nope'), 'nope');
  assert.equal(fmtDate(''), '');
});

test('score: every word has to match somewhere; the title counts more than the summary, the summary more than the details', () => {
  const inTitle = E({ title: 'Alien Dreams' });
  const inSummary = E({ id: 'b', title: 'Other', summary: 'Something about an alien in the desert.' });
  const inDetails = E({ id: 'c', title: 'Third', details: ['An alien is mentioned late.'] });
  assert.ok(score(inTitle, ['alien']) > score(inSummary, ['alien']));
  assert.ok(score(inSummary, ['alien']) > score(inDetails, ['alien']));
  assert.equal(score(inTitle, ['alien', 'banana']), 0, 'one missing word excludes the entry');
  assert.equal(score(inTitle, []), 1, 'no words: everything passes');
  assert.ok(score(E({ tags: ['key-lento'] }), ['lento']) > 0, 'tags are searched');
  assert.ok(score(E({ area: 'Port Gellhorn' }), ['gellhorn']) > 0, 'areas are searched');
  assert.ok(score(E({ title: 'Ocean Beach' }), ['ocea']) > 0, 'partial words match');
  assert.ok(score(E({ title: 'The Alien' }), ['alien']) > score(E({ title: 'Malienated' }), ['alien']), 'a word start beats the middle of a word');
});

test('applyFilters: tab, tag, area and cross-checked narrow the list; relevance only when searching', () => {
  const a = E({ id: 'a', title: 'Alpha', tags: ['x'], area: 'Vice City', confidence: 'high' });
  const b = E({ id: 'b', title: 'Beta', tags: ['x', 'y'], area: 'Vice City' });
  const c = E({ id: 'c', category: 'tip', title: 'Gamma', tags: ['y'], area: null });
  const all = [a, b, c];
  assert.deepEqual(applyFilters(all, F()).map((e) => e.id), ['a', 'b', 'c'], 'data order kept');
  assert.deepEqual(applyFilters(all, F({ category: 'tip' })).map((e) => e.id), ['c']);
  assert.deepEqual(applyFilters(all, F({ tag: 'y' })).map((e) => e.id), ['b', 'c']);
  assert.deepEqual(applyFilters(all, F({ area: 'Vice City' })).map((e) => e.id), ['a', 'b']);
  assert.deepEqual(applyFilters(all, F({ confirmedOnly: true })).map((e) => e.id), ['a']);
  assert.deepEqual(applyFilters(all, F({ tag: 'x', area: 'Vice City', confirmedOnly: true })).map((e) => e.id), ['a'], 'filters combine');
  const ranked = applyFilters([E({ id: 'p', title: 'Other', summary: 'mentions beta somewhere in here' }), E({ id: 'q', title: 'Beta' })], F({ query: 'beta' }));
  assert.deepEqual(ranked.map((e) => e.id), ['q', 'p'], 'the title match comes first');
  assert.deepEqual(applyFilters(all, F({ query: 'zzz' })), []);
});

test('categoryCounts follow the other filters, not the tab', () => {
  const all = [E({ id: 'a', title: 'Alien' }), E({ id: 'b', title: 'Alien two', category: 'tip' }), E({ id: 'c', title: 'Cat', category: 'cheat' })];
  const c = categoryCounts(all, F({ query: 'alien' }));
  assert.equal(c['easter-egg'], 1); assert.equal(c.tip, 1); assert.equal(c.cheat, 0); assert.equal(c.all, 2);
  assert.equal(categoryCounts(all, F({ category: 'tip' })).all, 3, 'the tab itself does not change the counts');
});

test('hasNarrowing: a tab alone is not a filter, a search with only punctuation is not either', () => {
  assert.equal(hasNarrowing(F()), false);
  assert.equal(hasNarrowing(F({ category: 'tip' })), false);
  assert.equal(hasNarrowing(F({ query: '  ?! ' })), false);
  assert.equal(hasNarrowing(F({ query: 'x' })), true);
  assert.equal(hasNarrowing(F({ tag: 't' })), true);
  assert.equal(hasNarrowing(F({ area: 'a' })), true);
  assert.equal(hasNarrowing(F({ confirmedOnly: true })), true);
});

test('sortEntries: A-Z, or what is not ticked off yet first', () => {
  const l = [E({ id: 'b', title: 'Bravo' }), E({ id: 'a', title: 'alpha' }), E({ id: 'c', title: 'Charlie' })];
  assert.deepEqual(sortEntries(l, 'az', new Set()).map((e) => e.id), ['a', 'b', 'c']);
  assert.deepEqual(sortEntries(l, 'todo', new Set(['a'])).map((e) => e.id), ['b', 'c', 'a']);
  assert.deepEqual(l.map((e) => e.id), ['b', 'a', 'c'], 'the input is not mutated');
});

test('topTags and areaOptions: only what is used at least twice, most used first, exclusions respected', () => {
  const l = [E({ tags: ['a', 'b', 'chapter-1'], area: 'X' }), E({ id: '2', tags: ['a', 'b', 'chapter-1'], area: 'X' }), E({ id: '3', tags: ['a', 'c'], area: 'Y' })];
  assert.deepEqual(topTags(l), [['a', 3], ['b', 2], ['chapter-1', 2]]);
  assert.deepEqual(topTags(l, 12, new Set(['chapter-1'])), [['a', 3], ['b', 2]]);
  assert.deepEqual(topTags(l, 1), [['a', 3]]);
  assert.deepEqual(areaOptions(l), [['X', 2]]);
  assert.deepEqual(areaOptions(l, 1), [['X', 2], ['Y', 1]]);
});

// ---------------------------------------------------------------------------------------------------------------------------------
// walkthrough

const INDEX = [{ chapter: 1, missions: ['Prologue', 'Gone Fishing', 'Gear Up'] }, { chapter: 2, missions: ["What's in the Bag?", 'Ambulance Chaser'] }];
const W = (title, chapter, order) => E({ id: 'mission-' + missionKey(title), category: 'walkthrough', title, chapter, order });

test('chapterBlocks: without a filter every mission is listed, those without a write-up as pending rows', () => {
  const blocks = chapterBlocks(INDEX, [W('Gone Fishing', 1, 102), W('Ambulance Chaser', 2, 202)], null);
  assert.equal(blocks.length, 2);
  assert.deepEqual(blocks[0].rows.map((r) => [r.name, r.position, r.order, !!r.entry]), [['Prologue', 1, 101, false], ['Gone Fishing', 2, 102, true], ['Gear Up', 3, 103, false]]);
  assert.deepEqual([blocks[0].total, blocks[0].covered, blocks[1].total, blocks[1].covered], [3, 1, 2, 1]);
});

test('chapterBlocks: the same mission in another spelling still finds its write-up', () => {
  const blocks = chapterBlocks(INDEX, [W("Whats In The Bag", 2, 201)], null);
  assert.ok(blocks[1].rows[0].entry, 'matched by missionKey');
});

test('chapterBlocks: with a filter only the matching write-ups stay and empty chapters vanish; coverage is not affected', () => {
  const entries = [W('Gone Fishing', 1, 102), W('Gear Up', 1, 103), W('Ambulance Chaser', 2, 202)];
  const blocks = chapterBlocks(INDEX, entries, new Set([entries[2].id]));
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].chapter, 2);
  assert.deepEqual(blocks[0].rows.map((r) => r.name), ['Ambulance Chaser']);
  assert.equal(blocks[0].covered, 1);
  assert.deepEqual(chapterBlocks(INDEX, entries, new Set()), []);
  const all = chapterBlocks(INDEX, entries, new Set(entries.map((e) => e.id)));
  assert.equal(all[0].covered, 2, 'covered stays the chapter total, whatever is shown');
  assert.equal(all[0].rows.length, 2, 'pending rows are hidden while filtering');
});

// ---------------------------------------------------------------------------------------------------------------------------------
// progress and storage

test('progress counts only what can be ticked off', () => {
  const l = [E({ id: 'a' }), E({ id: 'b' }), E({ id: 't', category: 'tip' }), E({ id: 'c', category: 'cheat' }), E({ id: 'w', category: 'walkthrough', chapter: 1, order: 101 })];
  assert.deepEqual(progress(l, new Set(['a', 't'])), { done: 1, total: 3 });
  assert.deepEqual(progress(l, new Set(['a', 'b']), 'easter-egg'), { done: 2, total: 2 });
  assert.deepEqual(progress(l, new Set(), 'tip'), { done: 0, total: 0 });
  assert.equal(isTrackable('tip'), false); assert.equal(isTrackable('easter-egg'), true);
});

const fakeStore = (init = {}) => { const m = { ...init }; return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; };
const brokenStore = () => ({ getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } });

test('loadDone/saveDone round-trip, drop ids that no longer exist, and survive garbage and a blocked store', () => {
  const valid = new Set(['a', 'b', 'c']);
  const s = fakeStore();
  saveDone(s, new Set(['c', 'a']));
  assert.equal(s.m[DONE_KEY], '["a","c"]', 'stored sorted');
  assert.deepEqual([...loadDone(s, valid)].sort(), ['a', 'c']);
  assert.deepEqual([...loadDone(fakeStore({ [DONE_KEY]: '["a","gone",5,null]' }), valid)], ['a']);
  assert.equal(loadDone(fakeStore({ [DONE_KEY]: '{not json' }), valid).size, 0);
  assert.equal(loadDone(fakeStore({ [DONE_KEY]: '{"a":1}' }), valid).size, 0);
  assert.equal(loadDone(null, valid).size, 0);
  assert.equal(loadDone(brokenStore(), valid).size, 0);
  assert.doesNotThrow(() => saveDone(brokenStore(), new Set(['a'])));
  assert.doesNotThrow(() => saveDone(null, new Set(['a'])));
});

test('loadShield/saveShield: default is "major", junk falls back, a blocked store does not throw', () => {
  assert.equal(DEFAULT_SHIELD, 'major');
  assert.equal(loadShield(fakeStore()), 'major');
  const s = fakeStore();
  saveShield(s, 'all');
  assert.equal(s.m[SHIELD_KEY], 'all');
  assert.equal(loadShield(s), 'all');
  assert.equal(loadShield(fakeStore({ [SHIELD_KEY]: 'nuclear' })), 'major');
  assert.equal(loadShield(brokenStore()), 'major');
  assert.equal(loadShield(null), 'major');
  assert.doesNotThrow(() => saveShield(brokenStore(), 'off'));
});

test('getStore is null where there is no window (server rendering, tests)', () => {
  assert.equal(getStore(), null);
});

// ---------------------------------------------------------------------------------------------------------------------------------
// spoiler shield

test('isShielded: off hides nothing, major hides major only, all hides every story spoiler, revealed entries stay open', () => {
  const none = E({ spoiler: 'none' }); const mild = E({ spoiler: 'mild' }); const major = E({ spoiler: 'major' });
  const open = new Set();
  assert.deepEqual([none, mild, major].map((e) => isShielded(e, 'off', open)), [false, false, false]);
  assert.deepEqual([none, mild, major].map((e) => isShielded(e, 'major', open)), [false, false, true]);
  assert.deepEqual([none, mild, major].map((e) => isShielded(e, 'all', open)), [false, true, true]);
  assert.equal(isShielded(major, 'all', new Set([major.id])), false);
  assert.equal(spoilerLabel('major'), 'Major spoiler'); assert.equal(spoilerLabel('mild'), 'Story spoiler'); assert.equal(spoilerLabel('none'), '');
});

// ---------------------------------------------------------------------------------------------------------------------------------
// addresses

test('parseHash: entry ids, tab names and "all" are understood, anything else is ignored', () => {
  const byId = new Map([['egg-x', E()], ['tip-y', E({ id: 'tip-y', category: 'tip' })]]);
  assert.deepEqual(parseHash('#egg-x', byId), { id: 'egg-x', category: 'easter-egg' });
  assert.deepEqual(parseHash('#EGG-X', byId), { id: 'egg-x', category: 'easter-egg' }, 'case does not matter');
  assert.deepEqual(parseHash('#tip', byId), { id: null, category: 'tip' });
  assert.deepEqual(parseHash('#all', byId), { id: null, category: 'all' });
  assert.deepEqual(parseHash('#nope', byId), { id: null, category: null });
  assert.deepEqual(parseHash('', byId), { id: null, category: null });
  assert.deepEqual(parseHash('#%E0%A4%A', byId), { id: null, category: null }, 'a broken escape does not throw');
  assert.equal(isCategory('tip'), true); assert.equal(isCategory('all'), false);
});

test('hashFor: an open entry wins, the default tab needs no hash', () => {
  assert.equal(hashFor('walkthrough', null), '');
  assert.equal(DEFAULT_CATEGORY, 'walkthrough');
  assert.equal(hashFor('easter-egg', null), '#easter-egg');
  assert.equal(hashFor('all', null), '#all');
  assert.equal(hashFor('easter-egg', 'egg-x'), '#egg-x');
  assert.equal(hashFor('walkthrough', 'mission-y'), '#mission-y');
});

test('real data: every id and every tab name round-trips through the address', () => {
  const byId = new Map(DATA.entries.map((e) => [e.id, e]));
  for (const e of DATA.entries) assert.deepEqual(parseHash(hashFor(e.category, e.id), byId), { id: e.id, category: e.category });
  for (const c of CATEGORIES) assert.equal(parseHash(hashFor(c, null) || '#' + c, byId).category, c);
});

// ---------------------------------------------------------------------------------------------------------------------------------
// small helpers

test('neighbors wrap around; a single entry or an unknown id has none', () => {
  const l = [E({ id: 'a' }), E({ id: 'b' }), E({ id: 'c' })];
  assert.deepEqual([neighbors(l, 'a').prev.id, neighbors(l, 'a').next.id], ['c', 'b']);
  assert.deepEqual([neighbors(l, 'c').prev.id, neighbors(l, 'c').next.id], ['b', 'a']);
  assert.deepEqual(neighbors(l, 'zzz'), { prev: null, next: null });
  assert.deepEqual(neighbors([l[0]], 'a'), { prev: null, next: null });
});

test('pickRandom stays inside the list', () => {
  const l = ['a', 'b', 'c'];
  assert.equal(pickRandom(l, () => 0), 'a');
  assert.equal(pickRandom(l, () => 0.5), 'b');
  assert.equal(pickRandom(l, () => 0.999999), 'c');
  assert.equal(pickRandom(l, () => 1), 'c', 'even a rogue 1.0 does not run off the end');
  assert.equal(pickRandom([], () => 0.3), null);
});

test('correctionHref is a mailto to us with the entry id, safely encoded', () => {
  const href = correctionHref(E({ id: 'egg-x', title: 'Cats & "dogs"?' }));
  assert.ok(href.startsWith('mailto:vicecityhub@proton.me?subject='));
  assert.ok(href.includes(encodeURIComponent('Cats & "dogs"?')));
  assert.ok(href.includes('egg-x'));
  assert.ok(!/[\n\s<>]/.test(href), 'no raw whitespace or markup');
});

test('summarize counts per category, covered missions and cross-checked entries', () => {
  const data = { updated: '2026-11-28', missionIndex: INDEX, entries: [W('Gone Fishing', 1, 102), E({ confidence: 'high' }), E({ id: 'y', category: 'tip' })] };
  const s = summarize(data);
  assert.equal(s.total, 3); assert.equal(s.missionsTotal, 5); assert.equal(s.missionsCovered, 1); assert.equal(s.confirmed, 1);
  assert.equal(s.byCategory.walkthrough, 1); assert.equal(s.byCategory.tip, 1); assert.equal(s.byCategory.cheat, 0);
});

// ---------------------------------------------------------------------------------------------------------------------------------
// against the real library

test('real data: the example searches in the search box all find something', () => {
  for (const q of ['alien', 'money', 'raul']) assert.ok(applyFilters(DATA.entries, F({ query: q })).length > 0, `"${q}" finds nothing`);
});

test('real data: a search never returns an entry twice and the tab counts add up', () => {
  for (const q of ['', 'car', 'lucia', 'hat', 'chapter', 'beach']) {
    const hits = applyFilters(DATA.entries, F({ query: q }));
    assert.equal(new Set(hits.map((e) => e.id)).size, hits.length);
    const c = categoryCounts(DATA.entries, F({ query: q }));
    assert.equal(CATEGORIES.reduce((n, k) => n + c[k], 0), c.all);
    assert.equal(c.all, hits.length);
  }
});

test('real data: the story view lists every mission of the index in order and finds every write-up', () => {
  const blocks = chapterBlocks(DATA.missionIndex, DATA.entries, null);
  const total = DATA.missionIndex.reduce((n, c) => n + c.missions.length, 0);
  assert.equal(blocks.reduce((n, b) => n + b.rows.length, 0), total);
  const walk = DATA.entries.filter((e) => e.category === 'walkthrough');
  assert.equal(blocks.reduce((n, b) => n + b.rows.filter((r) => r.entry).length, 0), walk.length, 'no write-up is orphaned');
  const orders = blocks.flatMap((b) => b.rows.map((r) => r.order));
  assert.deepEqual(orders, [...orders].sort((a, b) => a - b));
});

test('real data: every category has a label, colour, icon and blurb for the interface', () => {
  for (const c of CATEGORIES) {
    const m = CATEGORY_META[c];
    assert.ok(m && m.label && m.singular && m.icon && m.blurb && /^#[0-9a-fA-F]{6}$/.test(m.color), c);
  }
  assert.equal(new Set(CATEGORIES.map((c) => CATEGORY_META[c].color)).size, CATEGORIES.length, 'each tab has its own colour');
});
