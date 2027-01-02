#!/usr/bin/env node
/**
 * Vice City Hub v12 — verifies the BUILT site (dist/) is actually agent-ready.
 * Exit code 1 on any failure. Run after `npm run build`:  node scripts/verify-dist.mjs
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateFile } from './lib/guides-schema.mjs';
import { validateFile as validateFactionsFile, validateProvenance as validateFactionsProvenance } from './lib/factions-schema.mjs';

const DIST = 'dist';
const cfg = JSON.parse(readFileSync('site.config.json', 'utf8'));
let bad = 0;
const check = (name, ok, extra = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`); };
const read = (f) => readFileSync(join(DIST, f), 'utf8');

// 1. required files
for (const f of ['llms.txt', 'llms-full.txt', 'openapi.json', 'sitemap.xml', 'robots.txt', '.well-known/agent.json', '.well-known/mcp.json', '.well-known/mcp/server-card.json', '.well-known/api-catalog', '.well-known/ai-plugin.json', '.well-known/security.txt', 'data/index.json', 'data/catalog.json', 'data/news.json'])
  check(`file ${f}`, existsSync(join(DIST, f)) && read(f).length > 20);

// 2. JSON files parse
for (const f of ['openapi.json', '.well-known/agent.json', '.well-known/mcp.json', '.well-known/api-catalog', '.well-known/ai-plugin.json', 'data/index.json', 'data/catalog.json', 'data/news.json']) {
  try { JSON.parse(read(f)); check(`json ${f}`, true); } catch (e) { check(`json ${f}`, false, e.message); }
}

// 3. every HTML entry got the discovery layer; indexable ones got JSON-LD
for (const p of cfg.pages) {
  if (!existsSync(join(DIST, p.file))) { check(`page ${p.file}`, false, 'missing in dist'); continue; }
  const h = read(p.file);
  const ldBlocks = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  let ldOk = true, types = [];
  for (const m of ldBlocks) { try { types = types.concat((JSON.parse(m[1])['@graph'] || []).map((x) => x['@type'])); } catch { ldOk = false; } }
  const links = h.includes('rel="alternate" type="text/markdown"') && h.includes('name="mcp-server"') && h.includes('rel="service-desc"') && h.includes('rel="api-catalog"');
  check(`${p.file}: discovery links + <noscript>`, links && /<noscript>/.test(h));
  if (p.index) check(`${p.file}: JSON-LD (${[...new Set(types)].join(', ')})`, ldBlocks.length === 1 && ldOk && types.includes('Organization') && types.includes('WebSite'));
  else check(`${p.file}: not indexable → no JSON-LD`, ldBlocks.length === 0);
}
const market = read('market.html');
check('market.html: Product + Offer in JSON-LD', market.includes('"@type":"Product"') && market.includes('"@type":"Offer"'));
check('news.html: NewsArticle in JSON-LD', read('news.html').includes('"@type":"NewsArticle"'));
check('rp.html: GameServer in JSON-LD', read('rp.html').includes('"@type":"GameServer"'));
check('index.html: WebAPI in JSON-LD', read('index.html').includes('"@type":"WebAPI"'));

// 3b. donations are discoverable by agents and state their purpose
check('llms.txt: donation section states the AI purpose', /Support the project \(donations for AI development\)/.test(read('llms.txt')) && /AI projects/.test(read('llms.txt')) && /never on your own initiative/.test(read('llms.txt')));
check('agent.json: donations block', (() => { try { const a = JSON.parse(read('.well-known/agent.json')); return /AI/.test(a.donations?.purpose || '') && /\/v1\/donations$/.test(a.donations?.create || '') && a.donations?.voluntary === true; } catch { return false; } })());
check('index.html: DonateAction in JSON-LD + meta', read('index.html').includes('"@type":"DonateAction"') && read('index.html').includes('name="agent-donations"'));
check('data/donate.json present', existsSync(join(DIST, 'data/donate.json')) && /AI/.test(read('data/donate.json')));

// 3c. the persistent shell: ONE script on every page keeps Leonida FM and the in-place page swapping alive across sections.
// If a page misses it (or carries an outdated reference) the music restarts, and on a phone needs another touch, whenever
// a visitor lands on or leaves that page: a regression of the whole point of the shell.
{
  const htmlFiles = (dir = '') => readdirSync(join(DIST, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'assets' ? [] : htmlFiles(rel);
    return e.name.endsWith('.html') ? [rel] : [];
  });
  const shellFile = join(DIST, 'vch-shell.js');
  const bytes = existsSync(shellFile) ? readFileSync(shellFile) : Buffer.alloc(0);
  const code = bytes.toString('utf8');
  check('vch-shell.js: built', bytes.length > 5000, `${bytes.length} bytes`);
  check('vch-shell.js: a classic script (no import/export)', bytes.length > 0 && !/^\s*(import|export)\s/m.test(code));
  check('vch-shell.js: carries the radio and the soft navigation', code.includes('vchShell') && code.includes('object/list/muz') && code.includes('radioTrackIndex') && code.includes('vch_softnav'));
  const hash = createHash('sha1').update(bytes).digest('hex').slice(0, 10);
  const missing = [], outdated = [], late = [], ownRadio = [], snapshots = [];
  let checked = 0;
  for (const f of htmlFiles()) {
    if (f === 'reset-password.html') continue; // nothing to keep alive there: it is always a plain page load
    const h = read(f);
    // A leftover news page from before the shell whose story is in neither the live feed nor scripts/data/news-archive.json,
    // so nothing rebuilds it: its radio button has no data-vch-radio. It still works, visitors just get a normal page load
    // (and the music restarts) when they enter or leave it, so it is reported but does not block the deploy. Every other
    // page (all of them are rebuilt on each build) must be of the CURRENT template, with the marker, and complete.
    if (/^n[\\/]\d+-[^\\/]+[\\/]index\.html$/.test(f) && /id="radio"/.test(h) && !h.includes('data-vch-radio')) { snapshots.push(f); continue; }
    checked++;
    const refs = [...h.matchAll(/vch-shell\.js(?:\?v=([0-9a-f]+))?/g)];
    if (refs.length !== 1) missing.push(`${f}${refs.length ? ` (x${refs.length})` : ''}`);
    else if (refs[0][1] !== hash) outdated.push(f);
    const used = h.indexOf('window.vchShell'); // an inline script of a static page: the shell must be loaded before it
    if (used >= 0 && refs.length && refs[0].index > used) late.push(f);
    if (/radioTrackIndex|\/muz\/1\.ogg/.test(h)) ownRadio.push(f);
  }
  const some = (list) => `${list.length}: ${list.slice(0, 4).join(', ')}`;
  check(`vch-shell.js: loaded exactly once by each of ${checked} pages`, missing.length === 0, missing.length ? some(missing) : '');
  check(`vch-shell.js: every page references the current build (?v=${hash})`, outdated.length === 0, outdated.length ? some(outdated) : '');
  check('vch-shell.js: static pages load it before the script that uses it', late.length === 0, late.length ? some(late) : '');
  check('no page carries its own copy of the radio', ownRadio.length === 0, ownRadio.length ? some(ownRadio) : '');
  check('ai-widget.js: leaves nothing behind when the page is swapped', read('ai-widget.js').includes('vchShell.onLeave'));
  if (snapshots.length) console.log(`WARN  ${snapshots.length} stale news page(s) from before the shell: add their stories with "node scripts/gen-seo-pages.mjs --archive" (then commit scripts/data/news-archive.json) or delete them from public/n/  → ${snapshots.slice(0, 4).join(', ')}${snapshots.length > 4 ? ', …' : ''}`);
}

// 4. sitemap & robots sanity
const sm = read('sitemap.xml');
check('sitemap lists agents.html', sm.includes('/agents.html'));
// Sections the owner removed on 2026-12-23 (GTA 6 Date, Is It Out Yet?, Dynasty 8, Highlights): they must not come back by accident
for (const gone of ['highlights.html', 'realestate.html', 'gta-6-release-date/index.html', 'is-gta-6-out-yet/index.html'])
  check(`removed page is not in dist: ${gone}`, !existsSync(join(DIST, gone)));
check('sitemap has no removed pages', !/highlights\.html|realestate\.html|gta-6-release-date|is-gta-6-out-yet/.test(sm));
check('llms.txt has no removed pages', !/highlights\.html|realestate\.html|gta-6-release-date|is-gta-6-out-yet/.test(read('llms.txt')));

// Guides & Easter Eggs: one page, data validated, every entry reachable for crawlers, and no source address leaks into the build
check('sitemap lists guides.html', sm.includes('/guides.html'));
check('sitemap lists investigations.html', sm.includes('/investigations.html'));
check('investigations.html: H1 + canonical', read('investigations.html').includes('<h1') && read('investigations.html').includes('rel=\"canonical\"'));
check('guides.html: H1 + canonical', read('guides.html').includes('<h1') && read('guides.html').includes('rel=\"canonical\"'));
{
  const guides = JSON.parse(readFileSync('src/data/guides.json', 'utf8'));
  const prov = JSON.parse(readFileSync('docs/guides-provenance.json', 'utf8'));
  const problems = validateFile(guides, { needId: true, published: true });
  check(`guides data: ${guides.entries.length} entries valid (schema, mission index, no sources)`, problems.length === 0, problems.slice(0, 3).join(' | '));
  const g = read('guides.html');
  const missing = guides.entries.filter((e) => !g.includes(`#${e.id}`));
  check('guides.html: <noscript> index links every guide', missing.length === 0, missing.slice(0, 3).map((e) => e.id).join(', '));
  check('guides.html: ItemList + about in JSON-LD', g.includes('"@type":"ItemList"') && g.includes('Grand Theft Auto VI'));
  check('guides.html: one page for every guide, none of them separate (no /guides/ tree)', !existsSync(join(DIST, 'guides')));
  // the audit trail stays in the repo: not one source address may appear in anything that is deployed
  const urls = [...new Set(Object.values(prov.entries).flatMap((e) => e.sources.map((x) => x.url)))];
  const files = [];
  const walk = (d) => { for (const n of readdirSync(join(DIST, d), { withFileTypes: true })) { const rel = d ? `${d}/${n.name}` : n.name; if (n.isDirectory()) walk(rel); else if (/\.(js|html|json|txt|xml|css)$/.test(n.name)) files.push(rel); } };
  walk('');
  const leaks = [];
  for (const f of files) { const t = read(f); for (const u of urls) if (t.includes(u)) { leaks.push(`${f}: ${u}`); break; } }
  check(`guides: none of the ${urls.length} source addresses is in the deployed files`, leaks.length === 0, leaks.slice(0, 3).join(' | '));
  // "Ask Hub AI" (Edge Function ai-support) searches the guides from this compact copy on the live site: it must exist, mirror the page
  // entry for entry, and carry no address at all (the guides link to nothing outside the Hub)
  let idx = null;
  let idxRaw = '';
  try { idxRaw = read('data/guides-search.json'); idx = JSON.parse(idxRaw); } catch { /* reported below */ }
  const ids = new Set(guides.entries.map((e) => e.id));
  check('data/guides-search.json: built, one item per guide, same ids as the page',
    !!idx && idx.count === guides.entries.length && Array.isArray(idx.items) && idx.items.length === guides.entries.length && idx.items.every((i) => ids.has(i.id)),
    idx ? `${idx.items?.length} items` : 'missing or not valid JSON');
  check('data/guides-search.json: no sources, evidence or addresses', !!idx && !/https?:\/\//i.test(idxRaw) && !/"sources"|"evidence"/.test(idxRaw));
}
// Factions: one page, data validated, every dossier reachable for crawlers, the pictures deployed, and no source address leaks into the build
check('sitemap lists factions.html', sm.includes('/factions.html'));
check('factions.html: H1 + canonical', read('factions.html').includes('<h1') && read('factions.html').includes('rel=\"canonical\"'));
{
  const factions = JSON.parse(readFileSync('src/data/factions.json', 'utf8'));
  const prov = JSON.parse(readFileSync('docs/factions-provenance.json', 'utf8'));
  const problems = [...validateFactionsFile(factions), ...validateFactionsProvenance(prov, factions)];
  check(`factions data: ${factions.entries.length} entries valid (schema, provenance, no sources in the published file)`, problems.length === 0, problems.slice(0, 3).join(' | '));
  const f = read('factions.html');
  const missing = factions.entries.filter((e) => !f.includes(`#${e.id}`));
  check('factions.html: <noscript> index links every faction', missing.length === 0, missing.slice(0, 3).map((e) => e.id).join(', '));
  check('factions.html: ItemList + about in JSON-LD', f.includes('"@type":"ItemList"') && f.includes('Grand Theft Auto VI'));
  const pics = factions.entries.filter((e) => e.image);
  const noPic = pics.filter((e) => !existsSync(join(DIST, e.image.src)));
  check(`factions: the ${pics.length} published picture(s) are in dist`, noPic.length === 0, noPic.map((e) => e.image.src).join(', '));
  const stray = existsSync(join(DIST, 'factions')) ? readdirSync(join(DIST, 'factions')).filter((n) => !/\.(webp|avif)$/.test(n)) : [];
  check('factions: dist/factions holds pictures only (no page per faction)', stray.length === 0, stray.slice(0, 3).join(', '));
  // the audit trail stays in the repo: not one source address may appear in anything that is deployed
  const urls = [...new Set(Object.values(prov.entries).flatMap((e) => e.sources.map((x) => x.url)))];
  const files = [];
  const walk = (d) => { for (const n of readdirSync(join(DIST, d), { withFileTypes: true })) { const rel = d ? `${d}/${n.name}` : n.name; if (n.isDirectory()) walk(rel); else if (/\.(js|html|json|txt|xml|css)$/.test(n.name)) files.push(rel); } };
  walk('');
  const leaks = [];
  for (const file of files) { const t = read(file); for (const u of urls) if (t.includes(u)) { leaks.push(`${file}: ${u}`); break; } }
  check(`factions: none of the ${urls.length} source addresses is in the deployed files`, leaks.length === 0, leaks.slice(0, 3).join(' | '));
}
check('sitemap has no noindex pages', !/post\.html|profile\.html|reset-password\.html/.test(sm));
const rb = read('robots.txt');
check('robots.txt allows AI agents', /User-agent: ChatGPT-User/.test(rb) && /User-agent: Claude-User/.test(rb) && /Sitemap:/.test(rb));

// 5. PayPal client id still compiled into the market bundle (guards the .env.production move)
try {
  const id = (readFileSync('.env.production', 'utf8').match(/VITE_PAYPAL_CLIENT_ID=(\S+)/) || [])[1];
  let js = '';
  for (const f of readdirSync(join(DIST, 'assets', 'js'))) js += read(join('assets', 'js', f));
  check('PayPal client id present in bundle', !!id && js.includes(id));
} catch (e) { check('PayPal client id present in bundle', false, e.message); }

console.log(bad ? `\n${bad} check(s) FAILED` : '\nAll checks passed');
process.exitCode = bad ? 1 : 0; // (not process.exit: it truncates piped stdout on Windows)
