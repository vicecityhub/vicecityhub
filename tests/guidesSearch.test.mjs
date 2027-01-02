// The assistant ("Ask Hub AI") answers questions about cheats, safe codes, glitches, tips, Easter eggs and walkthroughs from the Hub's own
// guides. Covered here: the compact index the build publishes (data/guides-search.json), the search itself (English and Russian
// questions against the real guides), how guide hits are merged into the Hub search, and that the Edge Function and both widgets are wired.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bundleTs } from './helpers/bundleTs.mjs';

const read = (p) => readFileSync(p, 'utf8');
const mod = await bundleTs(`
export * from './supabase/functions/ai-support/guides-search.ts';
export { buildGuidesSearchIndex } from './vite-plugins/guides-search-index.ts';
export { default as agentSurface } from './vite-plugins/agent-surface.ts';
`);
const { searchGuides, detectGuideIntent, guideTopicCluster, guideMatches, guideMeta, mergeGuideMatches, isGuideQuestion, buildGuidesSearchIndex, agentSurface, GUIDE_STRONG_SCORE, GUIDE_WEAK_SCORE } = mod;

const data = JSON.parse(read('src/data/guides.json'));
const index = buildGuidesSearchIndex(data);
const items = index.items;
const top = (q, n = 5) => searchGuides(items, q, n);
const titles = (hits) => hits.map((h) => h.item.title);

// ---------------------------------------------------------------------------------------------------------------------------------
test('index: every published guide, only the fields search needs, no sources and no links', () => {
  assert.equal(index.count, data.entries.length);
  assert.equal(items.length, data.entries.length);
  assert.equal(new Set(items.map((i) => i.id)).size, items.length, 'ids are unique');
  const allowed = new Set(['id', 'category', 'title', 'summary', 'details', 'tags', 'area', 'spoiler', 'confidence', 'checked', 'order']);
  for (const i of items) {
    for (const k of Object.keys(i)) assert.ok(allowed.has(k), `${i.id}: unexpected field ${k}`);
    assert.ok(i.summary && i.checked && i.details.length > 0, `${i.id}: has text, a check date and details`);
  }
  const json = JSON.stringify(index);
  assert.ok(!/https?:\/\//i.test(json), 'the index carries no address at all');
  assert.ok(!/"sources"|"evidence"/.test(json));
  assert.equal(index.updated, data.updated);
});

test('index: tolerant of junk, strict about what it publishes', () => {
  assert.deepEqual(buildGuidesSearchIndex(null).items, []);
  assert.deepEqual(buildGuidesSearchIndex({ entries: 'nope' }).items, []);
  const built = buildGuidesSearchIndex({
    updated: '2026-01-01',
    entries: [
      { id: 'a', title: 'A', category: 'cheat', summary: 's', details: ['d', 5], tags: ['t'], sources: [{ url: 'https://example.com' }], evidence: ['x'] },
      { id: 'b', title: 'B', category: 'not-a-category' },
      { title: 'no id', category: 'tip' },
      null,
    ],
  });
  assert.equal(built.count, 1);
  assert.deepEqual(built.items[0], { id: 'a', category: 'cheat', title: 'A', summary: 's', details: ['d'], tags: ['t'], area: null, spoiler: 'none', confidence: 'medium', checked: '' });
});

test('the build emits data/guides-search.json from src/data/guides.json (agent-surface plugin)', () => {
  const plugin = agentSurface();
  assert.equal(typeof plugin.generateBundle, 'function');
  const emitted = [];
  plugin.generateBundle.call({ emitFile: (f) => emitted.push(f) });
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].type, 'asset');
  assert.equal(emitted[0].fileName, 'data/guides-search.json');
  assert.deepEqual(JSON.parse(emitted[0].source), index);
});

// ---------------------------------------------------------------------------------------------------------------------------------
test('search: cheats, in English and Russian', () => {
  assert.match(top('cheat codes')[0].item.title, /known cheat codes/i, 'the D-pad inputs come first for "cheat codes"');
  for (const q of ['читы', 'чит коды', 'cheats', 'какие есть читы']) {
    const hits = top(q, 3);
    assert.ok(hits.length === 3 && hits.every((h) => h.item.category === 'cheat'), `${q}: ${titles(hits)}`);
  }
  assert.match(top('how to unlock the parachute cheat')[0].item.title, /player cheats/i);
  assert.ok(top('parachute').some((h) => h.item.category === 'cheat'), 'a rare word that sits in one detail line is still found');
});

test('search: safe codes and keypads, by topic, place and number', () => {
  for (const q of ['код сейфа', 'safe code', 'коды от сейфов', 'keypad codes']) {
    const hits = top(q, 3);
    assert.ok(hits.every((h) => h.item.category === 'code'), `${q}: ${titles(hits)}`);
  }
  assert.match(top('safe code for Port Gellhorn')[0].item.title, /Port Gellhorn safes/);
  assert.match(top('Raul garage code')[0].item.title, /Garage keypads/);
  assert.match(top('6823')[0].item.title, /Port Gellhorn safes/, 'a code typed alone finds the entry that lists it');
  assert.match(top('0521')[0].item.title, /Late-story safes/);
  assert.match(top('4231')[0].item.title, /Alien Dreams/);
  assert.match(top('250,000 cash cheat')[0].item.title, /250,000/, 'numbers match however they are typed');
  assert.match(top('250000')[0].item.title, /250,000/);
});

test('search: glitches and what the patches did', () => {
  assert.match(top('stash bag glitch patched')[0].item.title, /Stash-bag duplication/);
  assert.match(top('дюп сумки')[0].item.title, /Stash-bag duplication/);
  assert.match(top('is the apollo loop still working')[0].item.title, /Apollo Aggregates/);
  assert.ok(titles(top('глитч на деньги', 3)).some((t) => /Money glitch myths/.test(t)));
  assert.ok(top('глитчи', 5).every((h) => h.item.category === 'glitch'));
  assert.ok(titles(top('что исправили в патче 8 декабря', 4)).some((t) => /Update of December 8/.test(t)));
  assert.match(top('вид от первого лица')[0].item.title, /first-person/i);
  assert.match(top('first person view')[0].item.title, /first-person/i);
});

test('search: tips, Easter eggs, collectibles and walkthroughs', () => {
  assert.ok(top('советы', 5).filter((h) => h.item.category === 'tip').length >= 4);
  assert.ok(top('пасхалки', 5).every((h) => h.item.category === 'easter-egg'));
  assert.ok(top('easter eggs', 5).every((h) => h.item.category === 'easter-egg'));
  assert.match(top('basketball hoops')[0].item.title, /Basketball hoops/);
  assert.equal(top('Prologue walkthrough')[0].item.title, 'Prologue');
  assert.equal(top('как пройти пролог')[0].item.title, 'Prologue');
  assert.ok(top('alien', 5).some((h) => h.item.category === 'side-quest' || h.item.category === 'easter-egg'));
});

test('search: nothing invented, nothing loud for questions that are not about guides', () => {
  assert.deepEqual(searchGuides(items, ''), []);
  assert.deepEqual(searchGuides(items, '???'), []);
  assert.deepEqual(searchGuides(items, 'зачем нужен этот сайт'), [], 'unknown Russian words match nothing instead of everything');
  assert.deepEqual(searchGuides([], 'cheats'), []);
  for (const q of ['FiveM roleplay servers', 'how do I buy merch with USDC', 'GTA 6 release date', 'GTA 6 news', 'Agent API MCP key']) {
    const hits = top(q);
    const best = hits[0]?.score ?? 0;
    assert.ok(best < GUIDE_STRONG_SCORE, `${q}: best guide hit scores ${best}`);
    assert.equal(detectGuideIntent(q).strong, false, q);
    assert.equal(isGuideQuestion(q, guideMatches(items, q, 'https://x')), false, q);
  }
});

test('intent: what a question is about', () => {
  assert.equal(detectGuideIntent('читы').strong, true);
  assert.equal(detectGuideIntent('safe codes').strong, true);
  assert.equal(detectGuideIntent('any glitch for money?').strong, true);
  assert.equal(detectGuideIntent('tips').strong, false, 'a lone "tips" is too loose to take the question away from the web');
  assert.equal(guideTopicCluster('читы'), 'Cheats & Codes');
  assert.equal(guideTopicCluster('safe code'), 'Safe Codes');
  assert.equal(guideTopicCluster('money glitch'), 'Glitches & Patches');
  assert.equal(guideTopicCluster('GTA 6 release date'), null);
  assert.deepEqual(detectGuideIntent('cheat codes').categories[0], 'cheat');
});

// ---------------------------------------------------------------------------------------------------------------------------------
test('matches: card fields for the browser, detail lines for the model, spoilers and dates stated', () => {
  const base = 'https://vicecityhub.github.io/vicecityhub';
  const ms = guideMatches(items, 'stash bag glitch patched', base, 5);
  assert.ok(ms.length >= 3);
  const m = ms[0];
  assert.equal(m.type, 'guide');
  assert.equal(m.url, `${base}/guides.html#${items.find((i) => i.title === m.title).id}`);
  assert.match(m.id, /^guide:glitch-/);
  assert.match(m.meta, /^Glitch · checked \d{4}-\d{2}-\d{2} · confidence: (high|medium)/);
  assert.equal(m.subtitle, items.find((i) => i.title === m.title).summary);
  assert.ok(m.context.includes('\n   - '), 'the best match brings its detail lines');
  assert.ok(ms.slice(3).every((x) => !x.context.includes('\n   - ')), 'weaker matches stay one line');
  for (const x of ms) assert.ok(!/https?:\/\//i.test(x.context + x.subtitle + x.title), 'guides carry no outbound links');
  const late = items.find((i) => i.spoiler === 'major');
  assert.ok(late, 'the data has a major-spoiler entry');
  assert.match(guideMeta(late), /spoilers: major/);
  assert.ok(!/spoilers/.test(guideMeta(items.find((i) => i.spoiler === 'none'))));
});

test('merge: guide questions keep their entries, other questions are not crowded by loose guide hits', () => {
  const base = 'https://x';
  const feed = (n, score) => Array.from({ length: n }, (_, i) => ({ type: 'news', id: `news:${i}`, title: `n${i}`, subtitle: '', url: '', meta: '', score }));
  const strong = mergeGuideMatches(feed(8, 30), items, 'stash bag glitch patched', base, 8);
  assert.equal(strong.length, 8);
  assert.ok(strong.filter((m) => m.type === 'guide').length >= 3, 'a guide question keeps at least three entries even beside strong feed hits');
  assert.equal(strong[0].type, 'guide');
  const loose = mergeGuideMatches(feed(8, 30), items, 'GTA 6 release date', base, 8);
  assert.equal(loose.filter((m) => m.type === 'guide').length, 0, 'a word that only happens to appear in a guide does not push feed results out');
  // the live feed scores for "GTA 6 release date" were 19, 10.6, 8.8, 7.8, 7.6 ...: low enough that a mission called "Day Release" (9.4) slipped in
  const liveLike = [19, 10.6, 8.8, 7.8, 7.6, 7.6, 7.2, 6].map((score, i) => ({ type: 'news', id: `news:${i}`, title: `n${i}`, subtitle: '', url: '', meta: '', score }));
  const releaseHit = guideMatches(items, 'GTA 6 release date', base)[0];
  assert.ok(releaseHit && releaseHit.score < GUIDE_WEAK_SCORE, 'the loose hit stays below the weak-hit line');
  const noisy = mergeGuideMatches(liveLike, items, 'GTA 6 release date', base, 8);
  assert.equal(noisy.filter((m) => m.type === 'guide').length, 0, 'a loose guide hit does not take a slot beside a solid news hit');
  assert.deepEqual(noisy.map((m) => m.id), liveLike.map((m) => m.id), 'the feed results stay exactly as they were');
  const thin = mergeGuideMatches(feed(3, 5), items, 'GTA 6 release date', base, 8);
  assert.ok(thin.some((m) => m.type === 'guide'), 'when the feeds found nothing solid, the loose guide hit fills in');
  const quiet = mergeGuideMatches([], items, 'parachute', base, 8);
  assert.ok(quiet.some((m) => m.type === 'guide'), 'with nothing else to show, a loose guide hit is shown');
  assert.deepEqual(mergeGuideMatches(feed(3, 5), [], 'cheats', base, 8).map((m) => m.id), ['news:0', 'news:1', 'news:2']);
  assert.ok(isGuideQuestion('cheats', guideMatches(items, 'cheats', base)));
});

test('search is fast enough to run on every question', () => {
  const qs = ['cheats', 'читы', 'safe code', 'как заработать деньги быстро', 'glitch', 'what changed in the december 8 update', 'alien'];
  const t0 = performance.now();
  for (let i = 0; i < 20; i++) for (const q of qs) searchGuides(items, q, 6);
  const per = (performance.now() - t0) / (20 * qs.length);
  assert.ok(per < 40, `${per.toFixed(1)} ms per question`);
});

// ---------------------------------------------------------------------------------------------------------------------------------
test('wiring: Edge Function, client types and both widgets know about guides', () => {
  const fn = read('supabase/functions/ai-support/index.ts');
  assert.match(fn, /from "\.\/guides-search\.ts"/);
  assert.match(fn, /fetchJsonSafe\(GUIDES_INDEX_PATH\)/);
  assert.match(fn, /category === "guides"/);
  assert.match(fn, /mergeGuideMatches\(matches, cache\.guides/);
  assert.match(fn, /shouldUseWebSearch\(query, matches\.length, webMode, guideFirst\)/);
  assert.match(fn, /"Pages: [^"]*guides\.html|guides\.html\)[.,]/, 'the model is told the Guides page exists');
  assert.match(fn, /GUIDES_PROMPT \+\s*languageHint\(query\);/, 'the system prompt carries the guide rules and the answer language');
  assert.match(fn, /function languageHint\(query: string\)[\s\S]*?\\p\{Script=Cyrillic\}[\s\S]*?Russian/, 'a Cyrillic question gets a Russian answer, not English or Spanish');
  assert.match(fn, /analysis && guideFirst[\s\S]*?guideTopicCluster\(query\) \?\? "Game Guides"/, 'guide questions are filed under one canonical topic name');
  assert.match(fn, /context: _context/, 'the model-only lines are stripped from the response');
  assert.match(fn, /guides\.html \(game guides/, 'the classifier may file a question under the Guides page');
  const prompt = fn.match(/const GUIDES_PROMPT =([\s\S]*?);\n\ninterface WebSource/)[1];
  for (const rule of [/never invent a code/, /patch status first/, /'checked' date/, /spoilers: mild/, /No|no third-party links/, /random per player/]) assert.match(prompt, rule);

  const members = (src) => new Set([...src.matchAll(/["'](news|catalog|server|faction|job|mod|page|guide)["']/g)].map((m) => m[1]));
  const serverType = fn.match(/interface HubMatch \{\s*type: ([^;]+);/)[1];
  const clientType = read('src/lib/aiSupport.ts').match(/interface HubSearchMatch \{\s*type: ([^;]+);/)[1];
  assert.deepEqual([...members(serverType)].sort(), [...members(clientType)].sort(), 'server and browser agree on the match types');
  assert.ok(members(clientType).has('guide'));

  assert.match(read('src/components/HubAIWidget.tsx'), /\{ id: 'guides', label: 'Guides' \}/);
  assert.match(read('public/ai-widget.js'), /\['guides', 'Guides'\]/);
  assert.match(read('src/components/HubAIWidget.tsx'), /cheats, safe codes and glitches/);
  assert.match(read('public/ai-widget.js'), /cheats, safe codes and glitches/);
});
