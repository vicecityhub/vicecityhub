import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import {
  KINDS, RESERVED_IDS, LIMITS, PUBLISHED_KEYS, validateFile, validateEntry, validateProvenance, validSourceUrl, outletOf, slugify,
} from '../scripts/lib/factions-schema.mjs';

const ROOT = new URL('..', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
const DATA = read('src/data/factions.json');
const PROV = read('docs/factions-provenance.json');
const clone = (o) => JSON.parse(JSON.stringify(o));
const one = () => clone(DATA.entries.find((e) => e.id === 'kingfishers'));

// ---------------------------------------------------------------------------------------------------------------------------------
// the published file

test('src/data/factions.json passes the schema: shape, ids, texts, pictures, no sources', () => {
  assert.deepEqual(validateFile(DATA), []);
  assert.ok(DATA.entries.length >= 12, 'the page has real content');
});

test('the file lists the factions grouped by kind in schema order (the page sections and PREV/NEXT rely on it)', () => {
  const seen = [];
  for (const e of DATA.entries) if (seen[seen.length - 1] !== e.kind) seen.push(e.kind);
  assert.deepEqual(seen, KINDS.filter((k) => DATA.entries.some((e) => e.kind === k)), 'each kind is one contiguous block');
  for (const k of KINDS) assert.ok(DATA.entries.some((e) => e.kind === k), `no faction of kind ${k}`);
});

test('ids, names, monograms and colors are unique; no id collides with a page address', () => {
  for (const key of ['id', 'name', 'monogram', 'color']) {
    const vals = DATA.entries.map((e) => String(e[key]).toLowerCase());
    assert.equal(new Set(vals).size, vals.length, `${key} repeats`);
  }
  for (const e of DATA.entries) assert.ok(!RESERVED_IDS.includes(e.id), `${e.id} is reserved`);
});

test('the page ships no outbound addresses and no research notes', () => {
  const text = JSON.stringify(DATA);
  assert.ok(!/https?:\/\//i.test(text), 'a link got into the published data');
  assert.ok(!/"sources"|"evidence"|"url"|"photo"|"wanted"/.test(text), 'research keys must stay out of the published file');
  for (const e of DATA.entries) for (const k of Object.keys(e)) assert.ok(PUBLISHED_KEYS.includes(k), `${e.id}: unexpected field ${k}`);
  for (const src of [...new Set(Object.values(PROV.entries).flatMap((p) => p.sources.map((s) => s.url)))]) assert.ok(!text.includes(src), `a source address is in the published file: ${src}`);
});

test('house style: no long dashes, no double spaces, no line breaks in any text', () => {
  const text = JSON.stringify(DATA);
  assert.ok(!/[\u2013\u2014]/.test(text), 'en or em dash');
  assert.ok(!/ {2}|\\n/.test(text), 'double space or newline');
});

test('honesty: story secrets carry a spoiler tag, theories are labelled, thin coverage is not presented as cross-checked', () => {
  let theories = 0;
  for (const e of DATA.entries) {
    for (const s of e.secrets) {
      if (s.kind === 'story') assert.notEqual(s.spoiler, 'none', `${e.id}: a story secret without a spoiler tag`);
      if (s.kind === 'theory') { theories++; assert.match(s.text, /^(Unconfirmed|Rumor)\b/, `${e.id}: unlabelled theory`); }
    }
    // the provenance file and the page must agree on how solid an entry is
    assert.equal(PROV.entries[e.id].confidence, e.confidence, `${e.id}: confidence differs between the page and the audit trail`);
  }
  assert.ok(theories > 0, 'there is a theory to label');
  assert.ok(DATA.entries.some((e) => e.confidence === 'medium'), 'at least one entry is honestly marked as thinly covered');
});

test('file date is not older than the newest check', () => {
  const newest = DATA.entries.map((e) => e.checked).sort().pop();
  assert.ok(DATA.updated >= newest, `updated ${DATA.updated} < newest check ${newest}`);
});

// ---------------------------------------------------------------------------------------------------------------------------------
// pictures

/** Width and height from a WebP header (VP8, VP8L and VP8X), without a decoder. */
function webpSize(buf) {
  if (buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const fmt = buf.toString('ascii', 12, 16);
  if (fmt === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  if (fmt === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  if (fmt === 'VP8L') { const b = buf.readUInt32LE(21); return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) }; }
  return null;
}

test('every published picture exists in public/, is a real WebP of the stated size and is light enough for a card', () => {
  const pics = DATA.entries.filter((e) => e.image);
  assert.ok(pics.length >= 1, 'La Polilla Negra has its picture');
  for (const e of pics) {
    const file = new URL('public/' + e.image.src, ROOT);
    assert.ok(existsSync(file), `${e.id}: public/${e.image.src} is missing`);
    const buf = readFileSync(file);
    if (e.image.src.endsWith('.webp')) {
      const size = webpSize(buf);
      assert.ok(size, `${e.id}: not a WebP file`);
      assert.deepEqual(size, { w: e.image.width, h: e.image.height }, `${e.id}: stated size differs from the file`);
    }
    assert.ok(buf.length <= 300 * 1024, `${e.id}: ${buf.length} bytes, keep cards light (<= 300 KB)`);
    assert.ok(Math.abs(e.image.width / e.image.height - 16 / 9) < 0.02, `${e.id}: the card frame is 16:9`);
    assert.match(e.image.caption, /in-game screenshot|concept image/i, `${e.id}: the caption must say what the picture is`);
  }
});

test('no picture sits in public/factions without an entry that uses it', () => {
  const dir = new URL('public/factions/', ROOT);
  const used = new Set(DATA.entries.filter((e) => e.image).map((e) => e.image.src.replace(/^factions\//, '')));
  const onDisk = existsSync(dir) ? readdirSync(dir).filter((n) => statSync(new URL(n, dir)).isFile()) : [];
  const orphans = onDisk.filter((n) => !used.has(n));
  assert.deepEqual(orphans, [], `dropped into public/factions but not wired into src/data/factions.json: ${orphans.join(', ')}`);
});

test('the concept image of La Polilla Negra is labelled as what it is', () => {
  const lpn = DATA.entries.find((e) => e.id === 'la-polilla-negra');
  assert.equal(lpn.image.src, 'factions/la-polilla-negra.webp');
  assert.match(lpn.image.caption, /concept image/i);
  assert.match(lpn.image.caption, /not an in-game screenshot/i);
  assert.ok(lpn.image.alt.length >= 60, 'the alt text describes the picture');
});

// ---------------------------------------------------------------------------------------------------------------------------------
// the audit trail

test('docs/factions-provenance.json covers every faction with real source pages and a picture status', () => {
  assert.deepEqual(validateProvenance(PROV, DATA), []);
  for (const e of DATA.entries) {
    const p = PROV.entries[e.id];
    assert.ok(p.sources.length >= 1, `${e.id}: no sources`);
    for (const s of p.sources) assert.ok(validSourceUrl(s.url), `${e.id}: bad source address ${s.url}`);
    if (e.image) assert.equal(p.photo.status, 'supplied');
    else assert.equal(p.photo.file, `factions/${e.id}.webp`, `${e.id}: the wanted file name follows the id`);
  }
});

test('an entry that rests on a single outlet is never sold as cross-checked', () => {
  for (const e of DATA.entries) {
    const outlets = new Set(PROV.entries[e.id].sources.map((s) => outletOf(s.url)));
    if (e.confidence === 'high') assert.ok(outlets.size >= 2, `${e.id}: "high" needs at least two outlets, has ${outlets.size}`);
  }
});

test('the provenance check catches a missing record, a wrong name, a bad address and a missing photo wish', () => {
  const p = clone(PROV);
  delete p.entries.kingfishers;
  assert.ok(validateProvenance(p, DATA).some((m) => /kingfishers has no record/.test(m)));
  const q = clone(PROV); q.entries.m7.name = 'Other';
  assert.ok(validateProvenance(q, DATA).some((m) => /m7: name differs/.test(m)));
  const r = clone(PROV); r.entries.m7.sources[0].url = 'http://example.com/a?utm_source=x';
  assert.ok(validateProvenance(r, DATA).some((m) => /sources\[0\]\.url/.test(m)));
  const s = clone(PROV); delete s.entries.san4san.photo;
  assert.ok(validateProvenance(s, DATA).some((m) => /san4san: a faction without a picture needs photo/.test(m)));
  const t = clone(PROV); t.entries.ghost = clone(PROV.entries.m7);
  assert.ok(validateProvenance(t, DATA).some((m) => /"ghost" is not a published faction/.test(m)));
});

// ---------------------------------------------------------------------------------------------------------------------------------
// the schema itself: each rule has a case that must be rejected

const rejects = (mutate, re) => {
  const e = one();
  mutate(e);
  const problems = validateEntry(e);
  assert.ok(problems.some((m) => re.test(m)), `expected ${re}, got: ${problems.join(' | ') || 'no problem'}`);
};

test('schema: a valid entry has no problems, and the rules reject what they should', () => {
  assert.deepEqual(validateEntry(one()), []);
  rejects((e) => { e.extra = 1; }, /unknown field/);
  rejects((e) => { e.sources = ['https://example.com/x']; }, /unknown field/);
  rejects((e) => { e.id = 'Bad Id'; }, /id:/);
  rejects((e) => { e.id = 'all'; }, /reserved/);
  rejects((e) => { e.name = ' padded '; }, /name:/);
  rejects((e) => { e.kind = 'cartel'; }, /kind:/);
  rejects((e) => { e.color = 'red'; }, /color:/);
  rejects((e) => { e.monogram = 'abc'; }, /monogram:/);
  rejects((e) => { e.monogram = 'TOOLONG'; }, /monogram:/);
  rejects((e) => { e.tagline = 'x'.repeat(LIMITS.tagline + 1); }, /tagline:/);
  rejects((e) => { e.summary = 'too short'; }, /summary:/);
  rejects((e) => { e.home = ''; }, /home:/);
  rejects((e) => { e.history = []; }, /history:/);
  rejects((e) => { e.history = ['a', 'b', 'c', 'd'].map((x) => x.repeat(10)); }, /history:/);
  rejects((e) => { e.history[0] = 'See https://example.com for more'; }, /history\[0\]/);
  rejects((e) => { e.history[0] = 'Markup <b>inside</b> the text'; }, /history\[0\]/);
  rejects((e) => { e.secrets = Array.from({ length: LIMITS.secrets + 1 }, () => ({ kind: 'detail', spoiler: 'none', text: 'Something.' })); }, /secrets:/);
  rejects((e) => { e.secrets[0].kind = 'legend'; }, /secrets\[0\]\.kind/);
  rejects((e) => { e.secrets[0].spoiler = 'huge'; }, /secrets\[0\]\.spoiler/);
  rejects((e) => { e.secrets[0] = { kind: 'story', spoiler: 'none', text: 'A thing happens.' }; }, /story secret/);
  rejects((e) => { e.secrets[0] = { kind: 'theory', spoiler: 'none', text: 'Maybe they are aliens.' }; }, /theory must start/);
  rejects((e) => { e.secrets[0].extra = true; }, /secrets\[0\]: unknown/);
  rejects((e) => { e.hideouts[0].note = ''; }, /hideouts\[0\]\.note/);
  rejects((e) => { e.hideouts.push({ ...e.hideouts[0] }); }, /same name twice/);
  rejects((e) => { e.image = { src: 'https://example.com/a.webp', width: 1280, height: 720, alt: 'x'.repeat(30), caption: 'Concept image' }; }, /image\.src/);
  rejects((e) => { e.image = { src: 'factions/a.webp', width: 10, height: 720, alt: 'x'.repeat(30), caption: 'Concept image' }; }, /image\.width/);
  rejects((e) => { e.image = { src: 'factions/a.webp', width: 1280, height: 720, alt: 'short', caption: 'Concept image' }; }, /image\.alt/);
  rejects((e) => { e.confidence = 'low'; }, /confidence:/);
  rejects((e) => { e.checked = '31.12.2026'; }, /checked:/);
  rejects((e) => { e.tagline = 'Long dash \u2014 not allowed'; }, /long dash|en or em dash/);
});

test('schema: file-level rules - duplicate ids and names, empty file, stray keys, bad date', () => {
  const dupId = clone(DATA); dupId.entries[1].id = dupId.entries[0].id;
  assert.ok(validateFile(dupId).some((m) => /duplicate id/.test(m)));
  const dupName = clone(DATA); dupName.entries[1].name = dupName.entries[0].name.toUpperCase();
  assert.ok(validateFile(dupName).some((m) => /duplicate name/.test(m)));
  assert.ok(validateFile({ updated: '2026-12-30', entries: [] }).some((m) => /no entries/.test(m)));
  assert.ok(validateFile({ updated: 'soon', entries: clone(DATA.entries) }).some((m) => /updated must be/.test(m)));
  assert.ok(validateFile({ ...clone(DATA), notes: 'x' }).some((m) => /unknown field/.test(m)));
  assert.ok(validateFile(null).length > 0);
});

test('schema helpers: source addresses and slugs', () => {
  assert.ok(validSourceUrl('https://www.example.com/a/b'));
  for (const bad of ['http://example.com/a', 'https://user:pw@example.com/a', 'https://localhost/a', 'https://example.com/a?utm_source=x', 'https://example.com/a?si=abc', 'not a url', '']) assert.ok(!validSourceUrl(bad), bad);
  assert.equal(outletOf('https://www.KeenGamer.com/a'), 'keengamer.com');
  assert.equal(slugify('Kolt & Associates'), 'kolt-and-associates');
});
