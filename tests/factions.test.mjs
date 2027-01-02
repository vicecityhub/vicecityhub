import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  KINDS, KIND_META, SECRET_META, SHIELD_KEY, DEFAULT_SHIELD, NO_FILTERS, isKind, score, applyFilters, hasNarrowing, kindCounts, loadShield, saveShield,
  secretKey, isSecretShielded, spoilerCounts, spoilerLabel, theoryCount, parseHash, hashFor, neighbors, pickRandom, imageUrl, summarize, correctionHref, queryTokens,
} from '../src/lib/factions.ts';

const DATA = JSON.parse(readFileSync(new URL('../src/data/factions.json', import.meta.url), 'utf8'));
const E = DATA.entries;
const BY_ID = new Map(E.map((e) => [e.id, e]));
const ids = (list) => list.map((e) => e.id);
const fake = (over = {}) => ({
  id: 'x', name: 'Nobody', aka: null, kind: 'gang', color: '#ffffff', monogram: 'N', tagline: 'Tag', summary: 'Sum', home: 'Home', trade: 'Trade',
  history: ['History'], secrets: [], hideouts: [], image: null, confidence: 'high', checked: '2026-12-30', ...over,
});

// ---------------------------------------------------------------------------------------------------------------------------------
// kinds and labels

test('kinds: three, with a label, a singular, a color, an icon and a blurb each', () => {
  assert.deepEqual(KINDS, ['gang', 'crew', 'other']);
  for (const k of KINDS) {
    const m = KIND_META[k];
    assert.ok(m.label && m.singular && /^#[0-9A-Fa-f]{6}$/.test(m.color) && m.icon && m.blurb.length > 30, k);
  }
  assert.ok(isKind('crew') && !isKind('all') && !isKind(undefined) && !isKind(3));
  assert.deepEqual(Object.keys(SECRET_META).sort(), ['detail', 'loot', 'story', 'theory']);
});

// ---------------------------------------------------------------------------------------------------------------------------------
// search

test('search: no words means everything in data order; a kind narrows it', () => {
  assert.deepEqual(ids(applyFilters(E, NO_FILTERS)), ids(E));
  assert.deepEqual(ids(applyFilters(E, { kind: 'other', query: '' })), E.filter((e) => e.kind === 'other').map((e) => e.id));
  assert.equal(applyFilters(E, { kind: 'gang', query: '' }).length, E.filter((e) => e.kind === 'gang').length);
  assert.ok(!hasNarrowing(NO_FILTERS) && hasNarrowing({ kind: 'gang', query: '' }) && hasNarrowing({ kind: 'all', query: 'moth' }));
  assert.ok(!hasNarrowing({ kind: 'all', query: '   ?!  ' }), 'punctuation alone is not a search');
});

test('search: a name finds its faction first, case and accents do not matter', () => {
  assert.equal(applyFilters(E, { kind: 'all', query: 'kingfishers' })[0].id, 'kingfishers');
  assert.equal(applyFilters(E, { kind: 'all', query: 'KINGFISHERS' })[0].id, 'kingfishers');
  assert.equal(applyFilters(E, { kind: 'all', query: 'Polilla' })[0].id, 'la-polilla-negra');
  assert.equal(applyFilters(E, { kind: 'all', query: 'black moth' })[0].id, 'la-polilla-negra', 'the aka counts as a name');
  assert.equal(applyFilters(E, { kind: 'all', query: 'pol\u00edlla' })[0].id, 'la-polilla-negra', 'accents are ignored');
  assert.equal(applyFilters(E, { kind: 'all', query: 'kolt & associates' })[0].id, 'kolt-and-associates');
});

test('search: places and hideouts are searchable, every word has to match, nonsense finds nothing', () => {
  assert.ok(ids(applyFilters(E, { kind: 'all', query: 'watson bay' })).includes('la-polilla-negra'));
  assert.ok(ids(applyFilters(E, { kind: 'all', query: 'tiger' })).includes('kingfishers'), 'the Manatee Motel tiger lives in a secret');
  const both = applyFilters(E, { kind: 'all', query: 'watson tiger' });
  assert.ok(both.every((e) => score(e, queryTokens('watson tiger')) > 0));
  assert.deepEqual(applyFilters(E, { kind: 'all', query: 'zzzzqx' }), []);
  // a faction that matches one word but not the other is out
  assert.ok(!ids(applyFilters(E, { kind: 'all', query: 'kingfishers zzzzqx' })).length);
});

test('search: relevance decides the order while searching, and a kind still filters', () => {
  const list = applyFilters(E, { kind: 'all', query: 'moth' });
  assert.equal(list[0].id, 'la-polilla-negra');
  assert.ok(list.length >= 1);
  assert.deepEqual(applyFilters(E, { kind: 'crew', query: 'moth' }).filter((e) => e.kind !== 'crew'), []);
  const a = fake({ id: 'a', name: 'Alpha', summary: 'mentions harbor once' });
  const b = fake({ id: 'b', name: 'Harbor Kings' });
  const c = fake({ id: 'c', name: 'Gamma', home: 'Harbor district' });
  assert.deepEqual(ids(applyFilters([a, b, c], { kind: 'all', query: 'harbor' })), ['b', 'c', 'a'], 'name beats place beats summary');
  // equal scores keep the data order
  const d = fake({ id: 'd', name: 'Delta harbor' });
  const e = fake({ id: 'e', name: 'Echo harbor' });
  assert.deepEqual(ids(applyFilters([e, d], { kind: 'all', query: 'harbor' })), ['e', 'd']);
});

test('score: a name hit at the start of a word outweighs a hit in the middle; 0 means no match', () => {
  const f = fake({ name: 'Crown Harbor' });
  assert.ok(score(f, ['crown']) > score(f, ['own']));
  assert.equal(score(f, ['zzz']), 0);
  assert.equal(score(f, []), 1, 'no words: everything passes');
  assert.equal(score(f, ['crown', 'zzz']), 0, 'every word must hit');
});

test('kindCounts: each tab shows how many it would list under the current search', () => {
  const all = kindCounts(E, '');
  assert.equal(all.all, E.length);
  assert.equal(all.gang + all.crew + all.other, all.all);
  assert.equal(all.gang, E.filter((e) => e.kind === 'gang').length);
  const q = kindCounts(E, 'watson bay');
  assert.equal(q.all, q.gang + q.crew + q.other);
  assert.ok(q.all < all.all && q.gang >= 1);
});

// ---------------------------------------------------------------------------------------------------------------------------------
// the spoiler shield

test('shield: off shows everything, major hides only major, all hides everything that carries a spoiler tag', () => {
  const none = { kind: 'detail', spoiler: 'none', text: 't' };
  const mild = { kind: 'story', spoiler: 'mild', text: 't' };
  const major = { kind: 'story', spoiler: 'major', text: 't' };
  const open = new Set();
  const table = [
    ['off', none, false], ['off', mild, false], ['off', major, false],
    ['major', none, false], ['major', mild, false], ['major', major, true],
    ['all', none, false], ['all', mild, true], ['all', major, true],
  ];
  for (const [level, s, want] of table) assert.equal(isSecretShielded(s, level, open, 'k'), want, `${level} / ${s.spoiler}`);
  // a secret the visitor opened stays open for the visit
  assert.equal(isSecretShielded(major, 'all', new Set(['k']), 'k'), false);
  assert.equal(isSecretShielded(major, 'all', new Set(['other']), 'k'), true);
});

test('shield: secrets are keyed by faction and position, so opening one does not open its neighbours', () => {
  const f = BY_ID.get('la-polilla-negra');
  assert.equal(secretKey(f, 3), 'la-polilla-negra:3');
  assert.notEqual(secretKey(f, 0), secretKey(f, 1));
  assert.notEqual(secretKey(f, 0), secretKey(BY_ID.get('kingfishers'), 0));
});

test('shield: the choice is saved, survives garbage and a broken store, and defaults to HIDE MAJOR', () => {
  const mem = new Map();
  const store = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => void mem.set(k, v) };
  assert.equal(DEFAULT_SHIELD, 'major');
  assert.equal(loadShield(store), DEFAULT_SHIELD);
  saveShield(store, 'all');
  assert.equal(mem.get(SHIELD_KEY), 'all');
  assert.equal(loadShield(store), 'all');
  mem.set(SHIELD_KEY, 'everything');
  assert.equal(loadShield(store), DEFAULT_SHIELD, 'an unknown value falls back');
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
  assert.equal(loadShield(broken), DEFAULT_SHIELD);
  assert.doesNotThrow(() => saveShield(broken, 'off'));
  assert.equal(loadShield(null), DEFAULT_SHIELD);
  assert.doesNotThrow(() => saveShield(null, 'off'));
});

test('spoiler counts and labels come from the secrets', () => {
  const lpn = BY_ID.get('la-polilla-negra');
  const c = spoilerCounts(lpn);
  assert.equal(c.mild, lpn.secrets.filter((s) => s.spoiler === 'mild').length);
  assert.equal(c.major, lpn.secrets.filter((s) => s.spoiler === 'major').length);
  assert.ok(c.major >= 1, 'the Cartel Heist is a major spoiler');
  assert.deepEqual(spoilerCounts(fake()), { mild: 0, major: 0 });
  assert.equal(spoilerLabel('major'), 'Major spoiler');
  assert.equal(spoilerLabel('mild'), 'Story spoiler');
  assert.equal(spoilerLabel('none'), '');
  assert.equal(theoryCount(lpn), lpn.secrets.filter((s) => s.kind === 'theory').length);
  assert.ok(theoryCount(lpn) >= 1);
});

// ---------------------------------------------------------------------------------------------------------------------------------
// addresses

test('parseHash: a faction id opens its dossier, a kind opens a tab, #all means everything, junk means nothing', () => {
  assert.deepEqual(parseHash('#kingfishers', BY_ID), { id: 'kingfishers', kind: 'gang' });
  assert.deepEqual(parseHash('#heder-smuggling-crew', BY_ID), { id: 'heder-smuggling-crew', kind: 'crew' });
  assert.deepEqual(parseHash('#KINGFISHERS', BY_ID), { id: 'kingfishers', kind: 'gang' });
  assert.deepEqual(parseHash('#crew', BY_ID), { id: null, kind: 'crew' });
  assert.deepEqual(parseHash('#other', BY_ID), { id: null, kind: 'other' });
  assert.deepEqual(parseHash('#all', BY_ID), { id: null, kind: 'all' });
  assert.deepEqual(parseHash('', BY_ID), { id: null, kind: null });
  assert.deepEqual(parseHash('#nope', BY_ID), { id: null, kind: null });
  assert.deepEqual(parseHash('#%E0%A4%A', BY_ID), { id: null, kind: null }, 'a broken escape does not throw');
});

test('hashFor: an open dossier wins, the default tab needs no hash', () => {
  assert.equal(hashFor('all', null), '');
  assert.equal(hashFor('gang', null), '#gang');
  assert.equal(hashFor('all', 'm7'), '#m7');
  assert.equal(hashFor('crew', 'm7'), '#m7');
  // every id round-trips through the address
  for (const e of E) assert.equal(parseHash(hashFor('all', e.id), BY_ID).id, e.id);
});

// ---------------------------------------------------------------------------------------------------------------------------------
// small helpers

test('neighbors: wraps around at both ends, nothing for a lone entry or an unknown id', () => {
  const list = E.slice(0, 4);
  assert.equal(neighbors(list, list[1].id).prev.id, list[0].id);
  assert.equal(neighbors(list, list[1].id).next.id, list[2].id);
  assert.equal(neighbors(list, list[0].id).prev.id, list[3].id);
  assert.equal(neighbors(list, list[3].id).next.id, list[0].id);
  assert.deepEqual(neighbors([list[0]], list[0].id), { prev: null, next: null });
  assert.deepEqual(neighbors(list, 'ghost'), { prev: null, next: null });
});

test('pickRandom: stays inside the list for any random number, nothing for an empty list', () => {
  assert.equal(pickRandom([], () => 0.5), null);
  assert.equal(pickRandom(['a', 'b', 'c'], () => 0), 'a');
  assert.equal(pickRandom(['a', 'b', 'c'], () => 0.5), 'b');
  assert.equal(pickRandom(['a', 'b', 'c'], () => 0.999999), 'c');
  assert.equal(pickRandom(['a', 'b', 'c'], () => 1), 'c', 'a generator that returns 1 must not run off the end');
  assert.ok(['a', 'b'].includes(pickRandom(['a', 'b'])));
});

test('imageUrl: joins the site base and the picture path whichever way the slashes fall', () => {
  assert.equal(imageUrl('/vicecityhub/', 'factions/a.webp'), '/vicecityhub/factions/a.webp');
  assert.equal(imageUrl('/vicecityhub', 'factions/a.webp'), '/vicecityhub/factions/a.webp');
  assert.equal(imageUrl('/', '/factions/a.webp'), '/factions/a.webp');
});

test('summarize: the hero numbers add up', () => {
  const s = summarize(DATA);
  assert.equal(s.total, E.length);
  assert.equal(s.byKind.gang + s.byKind.crew + s.byKind.other, s.total);
  assert.equal(s.secrets, E.reduce((n, e) => n + e.secrets.length, 0));
  assert.equal(s.hideouts, E.reduce((n, e) => n + e.hideouts.length, 0));
  assert.equal(s.pictures, E.filter((e) => e.image).length);
  assert.equal(s.theories, E.reduce((n, e) => n + theoryCount(e), 0));
});

test('correctionHref: a mailto to us that names the faction, and nothing else', () => {
  const href = correctionHref({ id: 'kolt-and-associates', name: 'Kolt & Associates' });
  assert.match(href, /^mailto:vicecityhub@proton\.me\?subject=/);
  assert.ok(decodeURIComponent(href).includes('Factions correction: Kolt & Associates (kolt-and-associates)'));
  assert.ok(!/[ &]body=.*https?:/.test(href));
  assert.ok(correctionHref({ id: 'a', name: 'A' }, 'me@example.com').startsWith('mailto:me@example.com?'));
});
