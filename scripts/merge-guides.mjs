#!/usr/bin/env node
/**
 * Merges raw research files into the published guides data.
 *
 *   node scripts/merge-guides.mjs --index research/missions.json research/M1.json research/Z3.json ...
 *   node scripts/merge-guides.mjs --index research/missions.json --dry research/M1.json      (report only, writes nothing)
 *
 * Reads    every raw file { entries: [...] } (each entry validated as RAW: own-words text, 1-6 sources, no links in text)
 *          the existing src/data/guides.json and docs/guides-provenance.json (entries not mentioned are kept: this is an upsert)
 * Writes   src/data/guides.json            published shape: no sources, no evidence, walkthrough order taken from the mission index
 *          docs/guides-provenance.json     id -> where the entry was compiled from (audit trail, never shown on the site)
 *
 * Walkthrough entries are matched to the mission index by name (case/punctuation ignored); the entry takes the index's spelling,
 * its chapter and its order (chapter * 100 + position). A mission that is not in the index stops the merge (--allow-unmatched
 * reports it and drops the entry instead).
 *
 * Options:  --date YYYY-MM-DD   the `updated` stamp (default: today, UTC)
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CATEGORIES, validateEntry, validateFile, validateMissionIndex, publishable, provenance, makeId, missionKey, missionOrder, distinctOutlets, LIMITS,
} from './lib/guides-schema.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'src/data/guides.json');
const PROV = resolve(ROOT, 'docs/guides-provenance.json');

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const indexFile = opt('--index');
const dry = flag('--dry');
const allowUnmatched = flag('--allow-unmatched');
const updated = opt('--date') || new Date().toISOString().slice(0, 10);
const skip = new Set([opt('--index'), opt('--date')].filter(Boolean));
const inputs = argv.filter((a) => !a.startsWith('--') && !skip.has(a));
if (!inputs.length) { console.error('usage: node scripts/merge-guides.mjs --index missions.json [--dry] [--date YYYY-MM-DD] <raw.json>...'); process.exit(2); }

const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch (e) { console.error('cannot read/parse ' + f + ': ' + e.message); process.exit(1); } };

// ---- the mission index: from the file given, else the one already published ------------------------------------------------------
const existing = existsSync(OUT) ? readJson(OUT) : null;
const existingProv = existsSync(PROV) ? readJson(PROV) : null;
let missionIndex = existing && existing.missionIndex;
if (indexFile) {
  const src = readJson(indexFile);
  missionIndex = (src.chapters || src).map((c) => ({ chapter: c.chapter, missions: c.missions.map((m) => String(m).trim()) }));
}
if (!missionIndex) { console.error('no mission index: pass --index research/missions.json'); process.exit(1); }
const idxProblems = validateMissionIndex(missionIndex);
if (idxProblems.length) { console.error(idxProblems.join('\n')); process.exit(1); }
const where = new Map();
for (const c of missionIndex) c.missions.forEach((m, j) => where.set(missionKey(m), { name: m, chapter: c.chapter, order: missionOrder(c.chapter, j + 1) }));

// ---- raw entries -----------------------------------------------------------------------------------------------------------------
const clean = (s) => (typeof s === 'string' ? s.trim() : s);
const problems = [];
const notes = [];
let downgraded = 0;
const incoming = new Map(); // category|title(lower) -> { entry, file }
for (const f of inputs) {
  const data = readJson(f);
  if (!data || !Array.isArray(data.entries)) { problems.push(f + ': expected { entries: [...] }'); continue; }
  data.entries.forEach((src, i) => {
    const e = { ...src };
    for (const k of ['title', 'summary', 'area', 'checked']) e[k] = clean(e[k]);
    if (Array.isArray(e.details)) e.details = e.details.map(clean);
    // research files sometimes say "None" / "" for "no particular place"
    if (e.area === undefined || e.area === '' || /^(none|n\/a|null)$/i.test(String(e.area))) e.area = null;
    if (e.chapter === undefined || e.chapter === '') e.chapter = null;
    if (e.order === undefined || e.order === '') e.order = null;
    const where_ = `${f.split('/').pop()}#${i} ${e.title || '?'}`;

    if (e.category === 'walkthrough') {
      const at = where.get(missionKey(e.title));
      if (!at) {
        if (allowUnmatched) { notes.push('dropped (not in the mission index): ' + where_); return; }
        problems.push(where_ + ': not in the mission index');
        return;
      }
      if (e.chapter !== null && e.chapter !== at.chapter) notes.push(`${where_}: chapter ${e.chapter} -> ${at.chapter} (index)`);
      if (e.order !== null && e.order !== at.order) notes.push(`${where_}: order ${e.order} -> ${at.order} (index)`);
      e.title = at.name; e.chapter = at.chapter; e.order = at.order;
    }
    const bad = validateEntry(e, { needId: false });
    if (bad.length) { problems.push(where_ + ': ' + bad.join('; ')); return; }
    // "cross-checked" has to be true: a high claim that rests on a single outlet is published as medium
    if (e.confidence === 'high' && distinctOutlets(e.sources) < 2) { e.confidence = 'medium'; downgraded++; }
    const key = `${e.category}|${e.title.toLowerCase()}`;
    if (incoming.has(key)) notes.push(`${where_}: replaces the same entry from ${incoming.get(key).file}`);
    incoming.set(key, { entry: e, file: f.split('/').pop() });
  });
}
if (problems.length) { console.error(problems.slice(0, 60).join('\n') + (problems.length > 60 ? `\n... and ${problems.length - 60} more` : '')); console.error(`\n${problems.length} problem(s), nothing written`); process.exit(1); }

// ---- upsert into what is already published ---------------------------------------------------------------------------------------
const byKey = new Map(); // category|title -> { entry (published shape), prov }
for (const e of (existing && existing.entries) || []) {
  const prov = existingProv && existingProv.entries && existingProv.entries[e.id];
  byKey.set(`${e.category}|${e.title.toLowerCase()}`, { pub: e, prov });
}
let added = 0; let replaced = 0;
const usedIds = new Set([...byKey.values()].map((v) => v.pub.id));
for (const [key, { entry }] of incoming) {
  const old = byKey.get(key);
  let id = old ? old.pub.id : makeId(entry.category, entry.title);
  if (!old) {
    const base = id; let n = 2;
    while (usedIds.has(id)) id = `${base.slice(0, LIMITS.id - 3)}-${n++}`;
    usedIds.add(id);
  }
  const pub = publishable({ ...entry, id });
  byKey.set(key, { pub, prov: provenance({ ...entry, id }) });
  if (old) replaced++; else added++;
}

const order = new Map(CATEGORIES.map((c, i) => [c, i]));
const all = [...byKey.values()].sort((a, b) => {
  const x = a.pub; const y = b.pub;
  if (x.category !== y.category) return order.get(x.category) - order.get(y.category);
  if (x.category === 'walkthrough') return x.order - y.order;
  return x.title.localeCompare(y.title, 'en', { sensitivity: 'base' });
});

const out = { updated, missionIndex, entries: all.map((v) => v.pub) };
const fileProblems = validateFile(out, { needId: true, published: true });
if (fileProblems.length) { console.error(fileProblems.slice(0, 60).join('\n')); console.error(`\n${fileProblems.length} problem(s), nothing written`); process.exit(1); }

const missing = all.filter((v) => !v.prov);
if (missing.length) { console.error('entries without provenance (merge them from their raw file again):\n' + missing.map((v) => '  ' + v.pub.id).join('\n')); process.exit(1); }
const provOut = {
  updated,
  note: 'Audit trail for src/data/guides.json: which pages each entry was compiled from and when it was checked. Our text is written in our own words; these addresses are for maintainers and are intentionally not linked from the site.',
  entries: Object.fromEntries(all.map((v) => [v.pub.id, v.prov])),
};

// one entry per line keeps diffs reviewable
const dump = (o, keyOrder) => '{\n' + keyOrder.map((k) => ' ' + JSON.stringify(k) + ': ' + o[k]).join(',\n') + '\n}\n';
const guidesText = dump({
  updated: JSON.stringify(out.updated),
  missionIndex: '[\n' + out.missionIndex.map((c) => '  ' + JSON.stringify(c)).join(',\n') + '\n ]',
  entries: '[\n' + out.entries.map((e) => '  ' + JSON.stringify(e)).join(',\n') + '\n ]',
}, ['updated', 'missionIndex', 'entries']);
const provText = dump({
  updated: JSON.stringify(provOut.updated),
  note: JSON.stringify(provOut.note),
  entries: '{\n' + Object.entries(provOut.entries).map(([id, p]) => '  ' + JSON.stringify(id) + ': ' + JSON.stringify(p)).join(',\n') + '\n }',
}, ['updated', 'note', 'entries']);

const by = {}; for (const e of out.entries) by[e.category] = (by[e.category] || 0) + 1;
const walk = out.entries.filter((e) => e.category === 'walkthrough').length;
const total = missionIndex.reduce((n, c) => n + c.missions.length, 0);
for (const n of notes) console.log('note: ' + n);
if (downgraded) console.log(`note: ${downgraded} entries claimed high confidence from a single outlet and were published as medium`);
console.log(`merged: +${added} new, ${replaced} replaced, ${out.entries.length} total ${JSON.stringify(by)}; missions covered ${walk}/${total}`);
for (const c of missionIndex) {
  const have = out.entries.filter((e) => e.category === 'walkthrough' && e.chapter === c.chapter).length;
  console.log(`  chapter ${c.chapter}: ${have}/${c.missions.length}`);
}
if (dry) { console.log('dry run: nothing written'); process.exit(0); }
mkdirSync(dirname(OUT), { recursive: true });
mkdirSync(dirname(PROV), { recursive: true });
writeFileSync(OUT, guidesText);
writeFileSync(PROV, provText);
console.log('wrote ' + OUT.replace(ROOT + '/', '') + ' (' + Math.round(guidesText.length / 1024) + ' KB) and ' + PROV.replace(ROOT + '/', '') + ' (' + Math.round(provText.length / 1024) + ' KB)');
