import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderTsx } from './helpers/renderTsx.mjs';
import { fmtDate, secretKey, spoilerCounts, KINDS, KIND_META } from '../src/lib/factions.ts';

const DATA = JSON.parse(readFileSync(new URL('../src/data/factions.json', import.meta.url), 'utf8'));
const E = DATA.entries;
const byId = (id) => E.find((e) => e.id === id);
const count = (html, re) => (html.match(re) || []).length;
const noop = () => {};
/** what React writes into markup for a given text */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const has = (html, s) => html.includes(esc(s));

const PAGE = 'src/pages/Factions.tsx';
const CARD = 'src/components/factions/FactionCard.tsx';
const MODAL = 'src/components/factions/FactionModal.tsx';
const EMBLEM = 'src/components/factions/FactionEmblem.tsx';

const fake = (over = {}) => ({
  id: 'fixture', name: 'Fixture Gang', aka: null, kind: 'gang', color: '#39FF14', monogram: 'FX', tagline: 'A fixture for tests.', summary: 'A summary that is long enough to be one.',
  home: 'Nowhere', trade: 'Nothing', history: ['One paragraph of history.'], secrets: [], hideouts: [], image: null, confidence: 'high', checked: '2026-12-30', ...over,
});

// ---------------------------------------------------------------------------------------------------------------------------------
// the whole page, as a first-time visitor on a device that has not run any script yet sees it

test('page: one h1, a tab per kind plus All, All selected, search box labelled, panel tied to its tab', async () => {
  const html = await renderTsx(PAGE);
  assert.equal(count(html, /<h1[ >]/g), 1);
  assert.match(html, /<h1[^>]*>FACTIONS<\/h1>/);
  assert.equal(count(html, /role="tab"/g), KINDS.length + 1);
  assert.match(html, /role="tablist"/);
  assert.equal(count(html, /aria-selected="true"/g), 1, 'exactly one tab is selected');
  assert.match(html, /id="tab-all"[^>]*aria-selected="true"/);
  assert.match(html, /aria-label="Search factions"/);
  assert.match(html, /role="tabpanel"[^>]*aria-labelledby="tab-all"/);
  for (const label of ['ALL', 'STREET GANGS', 'STORY CREWS', 'INDEPENDENTS']) assert.ok(html.includes(label), label);
  assert.ok(html.includes(`SEARCH ${E.length} FACTIONS`), 'the placeholder counts the factions');
});

test('page: tab counts and hero numbers come from the data', async () => {
  const html = await renderTsx(PAGE);
  assert.ok(html.includes(`ALL <span class="ml-1 opacity-70">${E.length}</span>`), 'All tab count');
  for (const k of KINDS) {
    const n = E.filter((e) => e.kind === k).length;
    assert.ok(html.includes(`${KIND_META[k].label.toUpperCase()} <span class="ml-1 opacity-70">${n}</span>`), `${k} tab count`);
  }
  const secrets = E.reduce((n, e) => n + e.secrets.length, 0);
  const hideouts = E.reduce((n, e) => n + e.hideouts.length, 0);
  const theories = E.reduce((n, e) => n + e.secrets.filter((s) => s.kind === 'theory').length, 0);
  for (const [val, label] of [[E.length, 'FACTIONS'], [secrets, 'SECRETS ON FILE'], [hideouts, 'HIDEOUTS'], [theories, 'UNCONFIRMED THEORIES']]) {
    assert.ok(html.includes(`>${val}</div><div class="mt-0.5 text-micro font-bold tracking-wider text-white/40">${label}</div>`), `hero tile ${label}`);
  }
  assert.ok(html.includes(`${E.length} of ${E.length} factions`));
  assert.ok(html.includes(`Updated: ${fmtDate(DATA.updated)}`));
});

test('page: overview groups the factions by kind in schema order, every faction has one card, no dialog yet', async () => {
  const html = await renderTsx(PAGE);
  assert.equal(count(html, /data-faction="/g), E.length);
  for (const e of E) assert.equal(count(html, new RegExp(`data-faction="${e.id}"`, 'g')), 1, e.id);
  assert.equal(count(html, /<section /g), KINDS.length);
  let last = -1;
  for (const k of KINDS) {
    const n = E.filter((e) => e.kind === k).length;
    const at = html.indexOf(`${KIND_META[k].icon} ${KIND_META[k].label.toUpperCase()} (${n})`);
    assert.ok(at > last, `${k} section is missing or out of order`);
    last = at;
  }
  // the cards of a section are that kind's, in data order
  const ids = [...html.matchAll(/data-faction="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, E.map((e) => e.id));
  assert.ok(!/role="dialog"/.test(html));
  assert.equal(count(html, /<h3 /g), E.length + KINDS.length, 'a card title each, plus one heading per index column');
});

test('page: the spoiler shield control offers three levels and HIDE MAJOR is on by default', async () => {
  const html = await renderTsx(PAGE);
  assert.match(html, /role="group"[^>]*aria-label="Spoiler shield"/);
  assert.equal(count(html, /aria-pressed="true"/g), 1);
  assert.match(html, /aria-pressed="true"[^>]*>HIDE MAJOR</);
  for (const t of ['SHOW ALL', 'HIDE MAJOR', 'HIDE ALL']) assert.ok(html.includes(t), t);
  assert.ok(!/CLEAR FILTERS/.test(html), 'nothing to clear before a search');
});

test('page: no outbound links anywhere - only same-page anchors and our own mailto, pictures come from this site', async () => {
  const html = await renderTsx(PAGE);
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(hrefs.length > 0);
  for (const h of hrefs) assert.ok(h.startsWith('#') || h.startsWith('mailto:vicecityhub@proton.me'), `unexpected link: ${h}`);
  assert.ok(!/\bsrc="http/i.test(html), 'no remote images');
  assert.ok(!/<iframe|<script/i.test(html));
  const pics = E.filter((e) => e.image);
  assert.equal(count(html, /<img /g), pics.length, 'one <img> per published picture, nothing else is an image');
  for (const e of pics) {
    const tag = html.match(new RegExp(`<img [^>]*src="/vicecityhub/${e.image.src}"[^>]*>`))?.[0];
    assert.ok(tag, `${e.id}: picture tag`);
    assert.ok(tag.includes('loading="lazy"') && tag.includes('decoding="async"'), 'cards load their pictures lazily');
    assert.ok(tag.includes(`width="${e.image.width}"`) && tag.includes(`height="${e.image.height}"`), 'size attributes keep the layout from jumping');
    assert.ok(tag.includes(`alt="${esc(e.image.alt)}"`), 'alt text');
  }
});

test('page: the plain index lists every faction once as a #id link, grouped per kind', async () => {
  const html = await renderTsx(PAGE);
  assert.equal(count(html, /<details/g), 1);
  const anchors = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...anchors].sort(), E.map((e) => e.id).sort());
  assert.match(html, new RegExp(`FULL INDEX: ALL ${E.length} FACTIONS AT A GLANCE`));
  for (const e of E) assert.ok(html.includes(`>${esc(e.name)}</a>`), `index link text for ${e.id}`);
});

test('page: the about block says what the dossiers are, how solid they are and what is stored', async () => {
  const html = await renderTsx(PAGE);
  assert.ok(/rewritten in our own words/.test(html));
  assert.ok(/says so instead of inventing a leader/.test(html));
  assert.ok(/Unconfirmed or Rumor/.test(html));
  assert.ok(/stored in this browser only/.test(html));
  assert.ok(/no account, no cookies, no tracking/.test(html));
  assert.ok(/concept image/.test(html) && /not an in-game screenshot/.test(html));
  assert.ok(/not affiliated with or endorsed by/.test(html));
  assert.match(html, /href="mailto:vicecityhub@proton\.me\?subject=Factions%3A%20tip%20or%20correction"/);
});

// ---------------------------------------------------------------------------------------------------------------------------------
// the emblem that stands in for a picture

test('FactionEmblem: a drawn crest per kind with the monogram, hidden from assistive tech, text big enough to read', async () => {
  const shapes = { gang: 'points="60,6 106,32 106,88 60,114 14,88 14,32"', crew: 'points="60,5 115,60 60,115 5,60"', other: 'stroke-dasharray="10 6"' };
  for (const kind of KINDS) {
    const f = E.find((e) => e.kind === kind);
    const html = await renderTsx(EMBLEM, { faction: f }, '', 'FactionEmblem');
    assert.ok(html.includes(shapes[kind]), `${kind} crest`);
    assert.ok(html.includes(`>${esc(f.monogram)}</text>`), `${f.id} monogram`);
    assert.match(html, /aria-hidden="true"/);
    assert.ok(html.includes(f.color), 'drawn in the faction color');
    for (const m of html.matchAll(/font-size="(\d+)"/g)) assert.ok(Number(m[1]) >= 12, 'SVG text is never smaller than 12');
  }
  // longer monograms get smaller letters so they fit the crest, and still never below 12
  const size = async (monogram) => Number((await renderTsx(EMBLEM, { faction: fake({ monogram }) }, '', 'FactionEmblem')).match(/font-size="(\d+)"/)[1]);
  assert.ok((await size('A')) >= (await size('ABC')) && (await size('ABC')) >= (await size('ABCD')) && (await size('ABCD')) >= 12);
});

test('FactionVisual: the supplied picture when there is one, the drawn emblem when there is not (never a fake screenshot)', async () => {
  const withPic = await renderTsx(EMBLEM, { faction: byId('la-polilla-negra') }, '', 'FactionVisual');
  assert.match(withPic, /data-visual="photo"/);
  assert.equal(count(withPic, /<img /g), 1);
  assert.ok(!/<svg/.test(withPic));
  const without = await renderTsx(EMBLEM, { faction: byId('kingfishers') }, '', 'FactionVisual');
  assert.match(without, /data-visual="emblem"/);
  assert.ok(!/<img /.test(without) && /<svg/.test(without));
  const eager = await renderTsx(EMBLEM, { faction: byId('la-polilla-negra'), eager: true }, '', 'FactionVisual');
  assert.match(eager, /loading="eager"/);
});

// ---------------------------------------------------------------------------------------------------------------------------------
// the card

test('FactionCard: the name button carries the whole card; kind, aka, base, trade and counts are shown', async () => {
  const f = byId('la-polilla-negra');
  const html = await renderTsx(CARD, { faction: f, onOpen: noop }, '', 'FactionCard');
  assert.match(html, /<article[^>]*data-faction="la-polilla-negra"/);
  assert.ok(html.includes('after:absolute after:inset-0'), 'stretched link');
  assert.match(html, /<h3[^>]*><button[^>]*>La Polilla Negra<\/button><\/h3>/);
  assert.ok(has(html, 'aka The Black Moth'));
  assert.ok(has(html, f.tagline));
  assert.ok(has(html, f.home) && has(html, f.trade));
  assert.ok(html.includes('STREET GANG'));
  assert.ok(html.includes(`${f.secrets.length} SECRETS`) && html.includes(`${f.hideouts.length} HIDEOUTS`));
  assert.match(html, /data-visual="photo"/);
});

test('FactionCard: singular and zero counts read right, emblem without a picture, spoiler chip only when the dossier has story secrets', async () => {
  const lone = fake({ secrets: [{ kind: 'detail', spoiler: 'none', text: 'A detail.' }], hideouts: [{ name: 'Only Place', area: null, note: 'A note.' }] });
  const a = await renderTsx(CARD, { faction: lone, onOpen: noop }, '', 'FactionCard');
  assert.ok(a.includes('1 SECRET<') && a.includes('1 HIDEOUT<'));
  assert.ok(!a.includes('SPOILERS INSIDE'), 'no story, no spoiler chip');
  assert.match(a, /data-visual="emblem"/);
  assert.ok(!/aka /.test(a));
  const empty = await renderTsx(CARD, { faction: fake(), onOpen: noop }, '', 'FactionCard');
  assert.ok(empty.includes('0 SECRETS') && empty.includes('0 HIDEOUTS'));

  const mild = fake({ secrets: [{ kind: 'story', spoiler: 'mild', text: 'Something happens.' }] });
  const major = fake({ secrets: [{ kind: 'story', spoiler: 'major', text: 'Somebody dies.' }] });
  const m1 = await renderTsx(CARD, { faction: mild, onOpen: noop }, '', 'FactionCard');
  const m2 = await renderTsx(CARD, { faction: major, onOpen: noop }, '', 'FactionCard');
  assert.ok(m1.includes('SPOILERS INSIDE') && m2.includes('SPOILERS INSIDE'));
  assert.ok(m1.includes('mentions story events') && m2.includes('major story spoilers'));
  // the card itself never prints a secret
  assert.ok(!m1.includes('Something happens.') && !m2.includes('Somebody dies.'));
});

test('FactionCard: every faction of the data renders without errors and shows its own name and tagline', async () => {
  for (const f of E) {
    const html = await renderTsx(CARD, { faction: f, onOpen: noop }, '', 'FactionCard');
    assert.ok(has(html, f.name) && has(html, f.tagline), f.id);
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------
// the dossier

const modalProps = (f, over = {}) => ({
  faction: f, list: E, shield: 'off', revealed: new Set(), onClose: noop, onOpen: noop, onReveal: noop, ...over,
});

test('FactionModal: a real dialog with the whole dossier, a correction link, copy link and previous/next', async () => {
  const f = byId('kingfishers');
  const html = await renderTsx(MODAL, modalProps(f), '', 'FactionModal');
  assert.match(html, /role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="faction-modal-title"/);
  assert.match(html, /<h2 id="faction-modal-title"[^>]*>Kingfishers<\/h2>/);
  for (const s of ['WHO THEY ARE', 'HISTORY', `SECRETS (${f.secrets.length})`, `HIDEOUTS (${f.hideouts.length})`, 'BASE', 'TRADE']) assert.ok(html.includes(s), s);
  assert.ok(has(html, f.summary) && has(html, f.home) && has(html, f.trade) && has(html, f.tagline));
  for (const p of f.history) assert.ok(has(html, p), 'history paragraph');
  for (const s of f.secrets) assert.ok(has(html, s.text), 'secret text');
  assert.equal(count(html, /data-secret="/g), f.secrets.length);
  for (const h of f.hideouts) assert.ok(has(html, h.name) && has(html, h.note), h.name);
  assert.ok(html.includes('COPY LINK'));
  assert.match(html, /href="mailto:vicecityhub@proton\.me\?subject=[^"]*kingfishers/);
  assert.ok(html.includes('PREV') && html.includes('NEXT'));
  assert.ok(html.includes(`Checked ${fmtDate(f.checked)}.`));
  assert.match(html, /aria-label="Close"/);
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((x) => x[1]);
  for (const h of hrefs) assert.ok(h.startsWith('mailto:'), `unexpected link in the dialog: ${h}`);
  assert.ok(!/\bsrc="http/i.test(html));
});

test('FactionModal: the picture and its caption for a faction that has one, the emblem (no caption) for one that has not', async () => {
  const lpn = byId('la-polilla-negra');
  const a = await renderTsx(MODAL, modalProps(lpn), '', 'FactionModal');
  assert.match(a, /data-visual="photo"/);
  assert.ok(a.includes(`<figcaption`) && has(a, lpn.image.caption));
  assert.ok(has(a, lpn.image.caption) && /concept image/i.test(a));
  assert.ok(a.includes('aka The Black Moth'));
  assert.ok(a.includes('loading="eager"'), 'the picture in the open dossier is not lazy');
  const b = await renderTsx(MODAL, modalProps(byId('m7')), '', 'FactionModal');
  assert.match(b, /data-visual="emblem"/);
  assert.ok(!b.includes('<figcaption'));
  assert.ok(!/aka /.test(b));
});

test('FactionModal: the shield blurs exactly the secrets its level covers, and an opened secret stays open', async () => {
  const f = byId('la-polilla-negra');
  const major = f.secrets.filter((s) => s.spoiler === 'major').length;
  const mild = f.secrets.filter((s) => s.spoiler === 'mild').length;
  assert.ok(major >= 1 && mild >= 0);
  const blurred = (html) => count(html, /filter:blur\(6px\)/g);
  const off = await renderTsx(MODAL, modalProps(f, { shield: 'off' }), '', 'FactionModal');
  assert.equal(blurred(off), 0);
  assert.ok(!/TAP TO REVEAL/.test(off));
  const hideMajor = await renderTsx(MODAL, modalProps(f, { shield: 'major' }), '', 'FactionModal');
  assert.equal(blurred(hideMajor), major);
  assert.equal(count(hideMajor, /TAP TO REVEAL/g), major);
  assert.equal(count(hideMajor, /aria-hidden="true"[^>]*style="filter:blur/g), major, 'a blurred block is hidden from screen readers too');
  const hideAll = await renderTsx(MODAL, modalProps(f, { shield: 'all' }), '', 'FactionModal');
  assert.equal(blurred(hideAll), major + mild);
  const idx = f.secrets.findIndex((s) => s.spoiler === 'major');
  const opened = await renderTsx(MODAL, modalProps(f, { shield: 'all', revealed: new Set([secretKey(f, idx)]) }), '', 'FactionModal');
  assert.equal(blurred(opened), major + mild - 1);
  // spoiler badges follow the data, not the shield
  assert.equal(count(off, /MAJOR SPOILER/g), major);
  assert.equal(count(off, /STORY SPOILER/g), mild);
  assert.deepEqual(spoilerCounts(f), { mild, major });
});

test('FactionModal: secrets show their kind, theories show up as theories', async () => {
  const f = byId('la-polilla-negra');
  const html = await renderTsx(MODAL, modalProps(f), '', 'FactionModal');
  for (const kind of new Set(f.secrets.map((s) => s.kind))) assert.ok(html.includes(`data-secret="${kind}"`), kind);
  assert.ok(html.includes('THEORY'));
  assert.ok(/Unconfirmed/.test(html), 'the theory text says it is unconfirmed');
});

test('FactionModal: confidence is described honestly', async () => {
  const high = E.find((e) => e.confidence === 'high');
  const thin = E.find((e) => e.confidence === 'medium');
  const a = await renderTsx(MODAL, modalProps(high), '', 'FactionModal');
  const b = await renderTsx(MODAL, modalProps(thin), '', 'FactionModal');
  assert.ok(a.includes('CROSS-CHECKED') && a.includes('Cross-checked: several outlets agree'));
  assert.ok(!a.includes('THIN COVERAGE'));
  assert.ok(b.includes('THIN COVERAGE') && b.includes('Thin coverage: fewer outlets'));
  assert.ok(!b.includes('Cross-checked: several outlets agree'));
});

test('FactionModal: a faction without secrets or hideouts says so instead of printing empty headings', async () => {
  const html = await renderTsx(MODAL, modalProps(fake(), { list: [fake()] }), '', 'FactionModal');
  assert.ok(html.includes('SECRETS (0)'));
  assert.ok(html.includes('Nothing on file yet'));
  assert.ok(!html.includes('HIDEOUTS ('), 'no hideout section');
  assert.ok(!html.includes('PREV') && !html.includes('NEXT'), 'a lone entry has no previous/next');
  assert.ok(html.includes('COPY LINK'));
});

test('FactionModal: previous and next name their targets and wrap around the list', async () => {
  const list = E.slice(0, 3);
  const html = await renderTsx(MODAL, modalProps(list[0], { list }), '', 'FactionModal');
  assert.ok(html.includes(`aria-label="Previous: ${esc(list[2].name)}"`), 'wraps to the last');
  assert.ok(html.includes(`aria-label="Next: ${esc(list[1].name)}"`));
});

test('FactionModal: every faction of the data renders as a dossier without errors', async () => {
  for (const f of E) {
    const html = await renderTsx(MODAL, modalProps(f), '', 'FactionModal');
    assert.ok(has(html, f.name) && has(html, f.summary), f.id);
    assert.equal(count(html, /data-secret="/g), f.secrets.length, f.id);
  }
});
