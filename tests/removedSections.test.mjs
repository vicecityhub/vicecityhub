// Guard for the four sections the owner removed on 2026-12-23:
//   "GTA 6 Date" (/gta-6-release-date/), "Is It Out Yet?" (/is-gta-6-out-yet/), Dynasty 8 (realestate.html) and Highlights (highlights.html).
// Why they are gone: the two date pages were obsolete (the game is out), Dynasty 8 showed invented yields for a game without a property
// market, Highlights never received a single post and its auto-clips function never existed in production.
// Do NOT bring any of them back unless the owner asks for it directly (AGENTS.md, docs/decisions/ADR-0007-remove-date-dynasty8-highlights.md).
// If this test fails you most likely restored an old file, re-added a menu item or pasted a link to one of those pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const GONE_FILES = [
  'highlights.html', 'realestate.html',
  'src/main-highlights.tsx', 'src/main-realestate.tsx',
  'src/pages/Highlights.tsx', 'src/pages/RealEstate.tsx',
  'src/components/highlights', 'src/lib/highlights.ts',
  'docs/HIGHLIGHTS.md',
  'public/gta-6-release-date', 'public/is-gta-6-out-yet',
  'public/og/release.png', 'public/og/is-out.png',
  'supabase/functions/device-login', 'supabase/functions/restream-highlights',
];

const GONE_NAV_KEYS = ['date', 'isout', 'realestate', 'highlights'];
const GONE_HREF = /(^|\/)(highlights\.html|realestate\.html|gta-6-release-date|is-gta-6-out-yet)\/?$/;

/** What must never be mentioned again in code, scripts, config or the public root files. */
const DEAD = /gta-6-release-date|is-gta-6-out-yet|realestate\.html|highlights\.html|main-highlights|main-realestate|components\/highlights|lib\/highlights|pages\/(Highlights|RealEstate)|restream-highlights|functions\/device-login|og\/(release|is-out)\.png/;

test('the files of the removed sections stay deleted', () => {
  const back = GONE_FILES.filter(exists);
  assert.deepEqual(back, [], `these files came back: ${back.join(', ')}`);
});

test('the menu (src/lib/nav.json) has no entry for a removed section', () => {
  const nav = JSON.parse(read('src/lib/nav.json'));
  const entries = [...nav.groups.flatMap((g) => g.items), ...(nav.bottom ?? [])];
  assert.ok(entries.length > 8, 'the menu looks empty: did the structure of nav.json change?');
  for (const e of entries) {
    assert.ok(!GONE_NAV_KEYS.includes(e.key), `menu key "${e.key}" belongs to a removed section`);
    assert.ok(!GONE_HREF.test(e.href), `menu link "${e.href}" points to a removed page`);
  }
  const labels = entries.map((e) => String(e.label).toLowerCase());
  for (const bad of ['gta 6 date', 'is it out yet', 'dynasty', 'highlights']) {
    assert.ok(!labels.some((l) => l.includes(bad)), `menu label with "${bad}" is back`);
  }
});

test('vite, tailwind and site.config.json forget the removed pages', () => {
  assert.doesNotMatch(read('vite.config.ts'), /highlights|realestate/i, 'vite.config.ts still builds a removed page');
  assert.doesNotMatch(read('tailwind.config.js'), /highlights|realestate/i, 'tailwind.config.js still scans a removed page');
  const cfg = JSON.parse(read('site.config.json'));
  assert.ok(!('release' in cfg), 'site.config.json: the "release" block fed only the removed date pages');
  assert.ok(cfg.pages.length >= 10, 'site.config.json: pages list looks wrong');
  for (const p of cfg.pages) assert.ok(!GONE_HREF.test(p.file), `site.config.json still lists ${p.file}`);
});

test('no source file links to, imports or generates a removed page', () => {
  const SELF = 'tests/removedSections.test.mjs';
  const ALLOWED = new Set([SELF, 'scripts/verify-dist.mjs']); // verify-dist names them on purpose: it fails the build if they reappear
  const files = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.posix.join(dir, ent.name);
      if (ent.isDirectory()) { if (!['node_modules', 'dist', '.git'].includes(ent.name)) walk(rel); }
      else if (/\.(mjs|js|ts|tsx|json|html|txt|xml|toml|sql)$/.test(ent.name)) files.push(rel);
    }
  };
  for (const d of ['src', 'scripts', 'vite-plugins', 'tests', 'root-site', 'supabase/functions']) walk(d);
  for (const f of fs.readdirSync(ROOT)) if (/\.(html|json|ts|js|mjs)$/.test(f) && fs.statSync(path.join(ROOT, f)).isFile()) files.push(f);
  const hits = [];
  for (const f of files) {
    if (ALLOWED.has(f) || f.endsWith('package-lock.json')) continue;
    const m = read(f).match(DEAD);
    if (m) hits.push(`${f}  →  ${m[0]}`);
  }
  assert.deepEqual(hits, [], `references to removed sections:\n  ${hits.join('\n  ')}`);
});

test('the generators no longer emit the date pages, their share cards or the release facts', () => {
  const gen = read('scripts/gen-seo-pages.mjs');
  assert.doesNotMatch(gen, /RELEASE|release page|out\('(gta-6-release-date|is-gta-6-out-yet)/);
  assert.doesNotMatch(read('scripts/gen-og.mjs'), /RELEASE|release\.png|is-out\.png/);
  assert.doesNotMatch(read('scripts/lib/seo.mjs'), /RELEASE|'isout'|'date'/);
});

test('the chat assistant (ai-support) no longer sends people to a removed page', () => {
  const src = read('supabase/functions/ai-support/index.ts');
  assert.doesNotMatch(src, /realestate|highlights\.html|section: "(highlights|realestate)"/);
  assert.match(src, /guides\.html/, 'ai-support lost the guides page: the in-game Real Estate app is answered from the guides');
});
