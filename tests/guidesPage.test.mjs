import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderTsx } from './helpers/renderTsx.mjs';
import { chapterBlocks, fmtDate, CATEGORIES } from '../src/lib/guides.ts';

const DATA = JSON.parse(readFileSync(new URL('../src/data/guides.json', import.meta.url), 'utf8'));
const byId = (id) => DATA.entries.find((e) => e.id === id);
const count = (html, re) => (html.match(re) || []).length;
const noop = () => {};

// ---------------------------------------------------------------------------------------------------------------------------------
// the whole page, as a first-time visitor on a device that has not run any script yet sees it

test('page: one h1, a tab per category plus All, Walkthroughs selected, search box labelled', async () => {
  const html = await renderTsx('src/pages/Guides.tsx');
  assert.equal(count(html, /<h1[ >]/g), 1);
  assert.match(html, /<h1[^>]*>GUIDES &amp; EASTER EGGS<\/h1>/);
  assert.equal(count(html, /role="tab"/g), CATEGORIES.length + 1);
  assert.match(html, /role="tablist"/);
  assert.equal(count(html, /aria-selected="true"/g), 1, 'exactly one tab is selected');
  assert.match(html, /id="tab-walkthrough"[^>]*aria-selected="true"/);
  assert.match(html, /aria-label="Search guides"/);
  assert.match(html, /role="tabpanel"[^>]*aria-labelledby="tab-walkthrough"/);
  for (const label of ['ALL', 'WALKTHROUGHS', 'SIDE QUESTS', 'EASTER EGGS', 'COLLECTIBLES', 'TIPS', 'CHEATS']) assert.ok(html.includes(label), label);
});

test('page: the tab counts and the hero numbers come from the data', async () => {
  const html = await renderTsx('src/pages/Guides.tsx');
  const total = DATA.entries.length;
  const walk = DATA.entries.filter((e) => e.category === 'walkthrough').length;
  const missions = DATA.missionIndex.reduce((n, c) => n + c.missions.length, 0);
  assert.ok(html.includes(`${walk}/${missions}`), 'missions covered tile');
  assert.ok(html.includes(`ALL <span class="ml-1 opacity-70">${total}</span>`), 'All tab count');
  assert.ok(html.includes(`${walk} of ${missions} missions written up`));
  if (missions > walk) assert.ok(html.includes(`honest about the ${missions - walk} missions we haven&#x27;t covered yet`) || html.includes(`honest about the ${missions - walk} missions we haven't covered yet`));
  else assert.ok(html.includes('with every story mission written up'), 'every mission is covered: the hero says so');
});

test('page: the story opens at the first chapter, the others are folded, nothing is ticked off, no dialog yet', async () => {
  const html = await renderTsx('src/pages/Guides.tsx');
  for (const c of DATA.missionIndex) assert.ok(html.includes(`CHAPTER ${c.chapter}`), `chapter ${c.chapter}`);
  assert.equal(count(html, /aria-expanded="true"/g), 1);
  assert.equal(count(html, /aria-expanded="false"/g), DATA.missionIndex.length - 1);
  assert.match(html, /id="chapter-1-missions"/);
  assert.ok(!html.includes('id="chapter-2-missions"'), 'folded chapters are not rendered');
  assert.ok(!/role="dialog"/.test(html));
  assert.equal(count(html, /aria-checked="true"/g), 0);
  const ch1 = DATA.entries.filter((e) => e.category === 'walkthrough' && e.chapter === 1);
  assert.equal(count(html, /data-guide="mission-/g), ch1.length, 'every chapter 1 mission has a row');
});

test('page: the spoiler shield is on for major spoilers by default and covers exactly those rows', async () => {
  const html = await renderTsx('src/pages/Guides.tsx');
  const major = DATA.entries.filter((e) => e.category === 'walkthrough' && e.chapter === 1 && e.spoiler === 'major').length;
  assert.ok(major > 0, 'chapter 1 has a major spoiler to test with');
  assert.equal(count(html, /filter:blur\(6px\)/g), major);
  assert.equal(count(html, /SPOILER · TAP TO REVEAL/g), major);
  // a blurred block is hidden from screen readers too
  assert.equal(count(html, /aria-hidden="true"[^>]*style="filter:blur/g), major);
});

test('page: no outbound links anywhere - only same-page anchors and our own mailto', async () => {
  const html = await renderTsx('src/pages/Guides.tsx');
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(hrefs.length > 0);
  for (const h of hrefs) assert.ok(h.startsWith('#') || h.startsWith('mailto:vicecityhub@proton.me'), `unexpected link: ${h}`);
  assert.ok(!/\bsrc="http/i.test(html), 'no remote images either');
  assert.ok(!/<iframe|<script/i.test(html));
});

test('page: the plain index lists every guide once as a #id link, grouped per tab', async () => {
  const html = await renderTsx('src/pages/Guides.tsx');
  assert.equal(count(html, /<details/g), 1);
  const anchors = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...anchors].sort(), DATA.entries.map((e) => e.id).sort());
  assert.match(html, /FULL INDEX: ALL \d+ GUIDES AT A GLANCE/);
});

test('page: the about block says what the data is and what is stored', async () => {
  const html = await renderTsx('src/pages/Guides.tsx');
  assert.ok(/rewritten in our own words/.test(html));
  assert.ok(/stored in this browser only/.test(html));
  assert.ok(/not affiliated with or endorsed by/.test(html));
  assert.ok(/CROSS-CHECKED ONLY/.test(html));
  assert.ok(!/RESET MY PROGRESS/.test(html), 'nothing to reset before anything is ticked off');
});

// ---------------------------------------------------------------------------------------------------------------------------------
// the pieces

test('MissionList: pending rows are muted and not clickable; write-ups are; folded chapters hide their rows', async () => {
  const blocks = chapterBlocks(DATA.missionIndex, DATA.entries, null);
  const props = {
    blocks, open: new Set([2]), forceOpen: false, done: new Set(), isShielded: () => false,
    onToggleChapter: noop, onOpen: noop, onToggleDone: noop, onReveal: noop,
  };
  const html = await renderTsx('src/components/guides/MissionList.tsx', props, '', 'MissionList');
  const ch2 = DATA.missionIndex.find((c) => c.chapter === 2);
  const covered = DATA.entries.filter((e) => e.category === 'walkthrough' && e.chapter === 2).length;
  assert.equal(count(html, /Write-up pending/g), ch2.missions.length - covered);
  assert.equal(count(html, /data-guide="mission-/g), covered);
  assert.ok(!html.includes('id="chapter-1-missions"'), 'chapter 1 is folded');
  assert.ok(html.includes('id="chapter-2-missions"'));
  // forceOpen (a search is on) opens everything
  const all = await renderTsx('src/components/guides/MissionList.tsx', { ...props, forceOpen: true }, '', 'MissionList');
  assert.equal(count(all, /<ol /g), DATA.missionIndex.length);
});

test('MissionList: ticked missions show as checked and count in the chapter header', async () => {
  const blocks = chapterBlocks(DATA.missionIndex, DATA.entries, null);
  const first = blocks[0].rows[0].entry;
  const html = await renderTsx('src/components/guides/MissionList.tsx', {
    blocks, open: new Set([1]), forceOpen: false, done: new Set([first.id]), isShielded: () => false,
    onToggleChapter: noop, onOpen: noop, onToggleDone: noop, onReveal: noop,
  }, '', 'MissionList');
  assert.equal(count(html, /aria-checked="true"/g), 1);
  assert.ok(html.includes(`1/${blocks[0].covered} done`));
  assert.ok(html.includes(`Unmark ${first.title}`));
});

const cardProps = (e, over = {}) => ({ entry: e, done: false, shielded: false, onOpen: noop, onToggleDone: noop, onReveal: noop, onPickTag: noop, onPickArea: noop, ...over });

test('GuideCard: eggs can be ticked as found, tips cannot; the title button carries the whole card; tags and area are filters', async () => {
  const egg = DATA.entries.find((e) => e.category === 'easter-egg' && e.area && e.tags.length);
  const html = await renderTsx('src/components/guides/GuideCard.tsx', cardProps(egg), '', 'GuideCard');
  assert.match(html, /role="checkbox"/);
  assert.ok(html.includes(`Mark ${egg.title} as found`));
  assert.ok(html.includes('after:absolute after:inset-0'), 'stretched link');
  assert.ok(html.includes(egg.area));
  assert.ok(html.includes(egg.summary));

  const tip = DATA.entries.find((e) => e.category === 'tip');
  assert.ok(!/role="checkbox"/.test(await renderTsx('src/components/guides/GuideCard.tsx', cardProps(tip), '', 'GuideCard')), 'a tip is read, not completed');

  const done = await renderTsx('src/components/guides/GuideCard.tsx', cardProps(egg, { done: true }), '', 'GuideCard');
  assert.match(done, /aria-checked="true"/);
  assert.ok(done.includes(`Unmark ${egg.title}`));
});

test('GuideCard: a shielded card blurs its text, hides it from assistive tech and offers one reveal button', async () => {
  const e = DATA.entries.find((x) => x.spoiler === 'major');
  const html = await renderTsx('src/components/guides/GuideCard.tsx', cardProps(e, { shielded: true }), '', 'GuideCard');
  assert.match(html, /filter:blur\(6px\)/);
  assert.match(html, /aria-hidden="true"/);
  assert.equal(count(html, /TAP TO REVEAL/g), 1);
  assert.ok(html.includes('MAJOR SPOILER'));
  const open = await renderTsx('src/components/guides/GuideCard.tsx', cardProps(e, { shielded: false }), '', 'GuideCard');
  assert.ok(!/blur\(6px\)/.test(open) && !/TAP TO REVEAL/.test(open));
});

const modalProps = (e, over = {}) => ({
  entry: e, list: DATA.entries.filter((x) => x.category === e.category), index: DATA.missionIndex, done: false, shielded: false,
  onClose: noop, onOpen: noop, onToggleDone: noop, onReveal: noop, onPickTag: noop, onPickArea: noop, ...over,
});

test('GuideModal: a real dialog with the whole entry, a mission position, a correction link and previous/next', async () => {
  const m = byId('mission-gone-fishing');
  assert.ok(m, 'fixture entry exists');
  const html = await renderTsx('src/components/guides/GuideModal.tsx', modalProps(m), '', 'GuideModal');
  assert.match(html, /role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="guide-modal-title"/);
  assert.match(html, /<h2 id="guide-modal-title"[^>]*>Gone Fishing<\/h2>/);
  assert.ok(html.includes('CHAPTER 1 · MISSION 2 OF 22'));
  assert.ok(html.includes('WHAT TO KNOW'));
  for (const d of m.details) assert.ok(html.includes(d.replace(/'/g, '&#x27;').replace(/"/g, '&quot;')) || html.includes(d), d);
  assert.ok(html.includes('MARK AS DONE'));
  assert.ok(html.includes('COPY LINK'));
  assert.match(html, /href="mailto:vicecityhub@proton\.me\?subject=[^"]*gone-fishing/);
  assert.ok(html.includes('PREV') && html.includes('NEXT'));
  assert.ok(html.includes(`Checked ${fmtDate(m.checked)}.`));
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((x) => x[1]);
  for (const h of hrefs) assert.ok(h.startsWith('mailto:'), `unexpected link in the dialog: ${h}`);
});

test('GuideModal: confidence is described honestly', async () => {
  const checked = DATA.entries.find((e) => e.confidence === 'high');
  const single = DATA.entries.find((e) => e.confidence === 'medium');
  const a = await renderTsx('src/components/guides/GuideModal.tsx', modalProps(checked), '', 'GuideModal');
  const b = await renderTsx('src/components/guides/GuideModal.tsx', modalProps(single), '', 'GuideModal');
  assert.ok(a.includes('Cross-checked: more than one outlet agrees'));
  assert.ok(!a.includes('Not cross-checked yet'));
  assert.ok(b.includes('Not cross-checked yet'));
  assert.ok(!b.includes('Cross-checked: more than one outlet agrees'));
});

test('GuideModal: tips have no done button, found/done wording follows the category, a shielded entry is blurred', async () => {
  const tip = DATA.entries.find((e) => e.category === 'tip');
  const egg = DATA.entries.find((e) => e.category === 'easter-egg');
  const quest = DATA.entries.find((e) => e.category === 'side-quest');
  const t = await renderTsx('src/components/guides/GuideModal.tsx', modalProps(tip), '', 'GuideModal');
  assert.ok(!/MARK AS (DONE|FOUND)/.test(t));
  assert.ok((await renderTsx('src/components/guides/GuideModal.tsx', modalProps(egg), '', 'GuideModal')).includes('MARK AS FOUND'));
  assert.ok((await renderTsx('src/components/guides/GuideModal.tsx', modalProps(quest), '', 'GuideModal')).includes('MARK AS DONE'));
  assert.ok((await renderTsx('src/components/guides/GuideModal.tsx', modalProps(egg, { done: true }), '', 'GuideModal')).includes('FOUND'));
  const s = await renderTsx('src/components/guides/GuideModal.tsx', modalProps(egg, { shielded: true }), '', 'GuideModal');
  assert.match(s, /filter:blur\(6px\)/);
  assert.match(s, /TAP TO REVEAL/);
});

test('GuideModal: a lone entry has no previous/next buttons', async () => {
  const e = DATA.entries.find((x) => x.category === 'cheat');
  const html = await renderTsx('src/components/guides/GuideModal.tsx', modalProps(e, { list: [e] }), '', 'GuideModal');
  assert.ok(!html.includes('PREV') && !html.includes('NEXT'));
});
