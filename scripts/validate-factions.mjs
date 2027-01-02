#!/usr/bin/env node
/**
 * npm run validate:factions - checks src/data/factions.json (what the page shows) and docs/factions-provenance.json (the audit trail,
 * never deployed), and that every published picture exists next to the other files in public/. Exit code 1 on any problem.
 * Rules live in scripts/lib/factions-schema.mjs.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateFile, validateProvenance } from './lib/factions-schema.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));

const data = read('src/data/factions.json');
const prov = read('docs/factions-provenance.json');
const problems = [...validateFile(data), ...validateProvenance(prov, data)];
for (const e of data.entries) {
  if (e.image && !existsSync(resolve(root, 'public', e.image.src))) problems.push(`${e.id}: image file public/${e.image.src} is missing`);
}

if (problems.length) {
  console.error(`factions: ${problems.length} problem(s)`);
  for (const p of problems) console.error(' - ' + p);
  process.exit(1);
}
const withPhoto = data.entries.filter((e) => e.image).length;
const secrets = data.entries.reduce((n, e) => n + e.secrets.length, 0);
console.log(`factions: ${data.entries.length} entries, ${secrets} secrets, ${withPhoto} with a picture, ${data.entries.length - withPhoto} still want one: OK`);
