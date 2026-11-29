#!/usr/bin/env node
/**
 * Checks a guides data file against scripts/lib/guides-schema.mjs.
 *   node scripts/validate-guides.mjs                          the published file src/data/guides.json
 *   node scripts/validate-guides.mjs path/to/guides.json      any published-shaped file (ids, mission index, no sources)
 *   node scripts/validate-guides.mjs --raw research/foo.json  raw research output { entries: [...] } (ids not needed, sources required)
 * Exit code 1 when anything is wrong.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateFile } from './lib/guides-schema.mjs';

const args = process.argv.slice(2);
const raw = args.includes('--raw');
const file = args.find((a) => !a.startsWith('--')) || fileURLToPath(new URL('../src/data/guides.json', import.meta.url));

let data;
try { data = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { console.error('cannot read/parse ' + file + ': ' + e.message); process.exit(1); }
if (raw && data && !data.updated) data.updated = new Date().toISOString().slice(0, 10);
const problems = validateFile(data, raw ? { needId: false } : { needId: true, published: true });
const n = Array.isArray(data.entries) ? data.entries.length : 0;
if (problems.length) {
  console.log(problems.slice(0, 80).join('\n'));
  if (problems.length > 80) console.log('... and ' + (problems.length - 80) + ' more');
  console.log('\n' + problems.length + ' problem(s) in ' + n + ' entries');
  process.exit(1);
}
const byCat = {};
for (const e of data.entries) byCat[e.category] = (byCat[e.category] || 0) + 1;
console.log('OK: ' + n + ' entries ' + JSON.stringify(byCat));
