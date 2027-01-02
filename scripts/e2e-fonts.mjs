#!/usr/bin/env node
/**
 * Typography check of the BUILT site in a REAL Chromium (companion of tests/typography.test.mjs, which reads the sources).
 *
 *   npm run build && node scripts/e2e-fonts.mjs [dist-dir] [--quick] [--only <page,page>] [--out <dir>]
 *   (--only keeps the pages whose path contains one of the words, e.g. --only supporters/,map/,rp.html)
 *
 * Serves dist/ under the real base path (/vicecityhub/) on a local port and opens every page at four widths
 * (390, 820, 1024, 1280 px; --quick: 390 and 1280). Supabase REST calls are answered from the published feeds in
 * dist/data (so the data-driven cards really render); nothing leaves the machine. It also opens the Ask Hub AI widget,
 * clicks through the RP Hub tabs and the Guides tabs (+ the first entry window).
 *
 * Fails (exit 1) when a page scrolls sideways, throws while loading, or ANY visible text renders below 12px (the floor of
 * the type scale, see docs/TYPOGRAPHY.md). Text that is cut off inside its own nowrap box is reported as a warning.
 * Screenshots of the key pages and the full measurement log are written to --out (default: <tmp>/vch-fonts).
 * Needs Playwright (preinstalled in agent sandboxes; elsewhere run with NODE_PATH pointing at it).
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const argv = process.argv.slice(2);
const quick = argv.includes('--quick');
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const outDir = path.resolve(opt('--out') || path.join(os.tmpdir(), 'vch-fonts'));
const only = opt('--only') ? opt('--only').split(',').map((x) => x.trim()).filter(Boolean) : null;
const distDir = path.resolve(argv.find((a, i) => !a.startsWith('--') && !['--out', '--only'].includes(argv[i - 1])) || 'dist');
const MIN_FONT_PX = 12;
const BASE = '/vicecityhub/';
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2',
  '.txt': 'text/plain', '.xml': 'application/xml', '.ico': 'image/x-icon', '.mp4': 'video/mp4',
};

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error(`No built site in ${distDir}. Run: npm run build`);
  process.exit(2);
}

const feed = (n) => {
  try { const j = JSON.parse(fs.readFileSync(path.join(distDir, 'data', `${n}.json`), 'utf8')); return j.items || j; } catch { return []; }
};
const withId = (rows) => rows.map((r, i) => ({ created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', ...r, id: r.id ?? i + 1 }));
const MOCK = {
  news: withId(feed('news')), rp_servers: withId(feed('rp-servers')), rp_jobs: withId(feed('rp-jobs')),
  mods_catalog: withId(feed('rp-mods')), faction_slots: withId(feed('rp-factions')),
};

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
  if (!p.startsWith(BASE)) { res.writeHead(302, { Location: BASE }); return res.end(); }
  p = p.slice(BASE.length);
  let f = path.join(distDir, p);
  try { if (fs.statSync(f).isDirectory()) f = path.join(f, 'index.html'); } catch { /* fall through to 404 */ }
  if (!fs.existsSync(f)) { f = path.join(distDir, '404.html'); res.statusCode = 404; }
  res.setHeader('Content-Type', MIME[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const nDir = fs.existsSync(path.join(distDir, 'n'))
  ? fs.readdirSync(path.join(distDir, 'n')).filter((x) => fs.statSync(path.join(distDir, 'n', x)).isDirectory()).sort()[0]
  : null;
const PAGES = [
  'index.html', 'guides.html', 'factions.html', 'rp.html', 'market.html', 'news.html', 'agents.html', 'community.html', 'document.html',
  'post.html', 'profile.html', 'supporters/', 'map/', 'alley/', nDir ? `n/${nDir}/` : null,
].filter((p) => p && (p.endsWith('/') ? fs.existsSync(path.join(distDir, p, 'index.html')) : fs.existsSync(path.join(distDir, p))))
  .filter((p) => !only || only.some((o) => p.includes(o)));
const WIDTHS = quick ? [390, 1280] : [390, 820, 1024, 1280];
const SHOTS = new Set(['index.html', 'guides.html', 'factions.html', 'rp.html', 'market.html', 'supporters/']);
const RP_TABS = ['LEONIDA FILES', 'IDENTITY FORGE', 'MOD VAULT', 'STORE DISTRICT', 'COMMUNITY BOARD', 'SERVER INTEL'];

// Static pages name their fonts and images by the address of the real site; serve those from dist/ too, otherwise the headings fall back to
// a narrow system font and the check would miss the overflow that the wide Orbitron causes for real visitors.
const LIVE = 'https://vicecityhub.github.io/vicecityhub/';

const CORS = {
  'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*',
  'access-control-expose-headers': '*',
};
async function route(r) {
  const req = r.request();
  const u = req.url();
  if (u.startsWith(origin)) return r.continue();
  if (u.startsWith(LIVE)) {
    let f = path.join(distDir, decodeURIComponent(u.slice(LIVE.length).split('?')[0].split('#')[0]));
    try { if (fs.statSync(f).isDirectory()) f = path.join(f, 'index.html'); } catch { /* not there */ }
    if (!fs.existsSync(f)) return r.abort();
    return r.fulfill({ status: 200, headers: { ...CORS, 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }, body: fs.readFileSync(f) });
  }
  if (u.includes('.supabase.co/')) {
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    if (u.includes('/rest/v1/')) {
      const table = u.split('/rest/v1/')[1].split('?')[0];
      const rows = MOCK[table] || [];
      const single = /vnd\.pgrst\.object/.test(req.headers().accept || '');
      return r.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'application/json', 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` },
        body: JSON.stringify(single ? (rows[0] || null) : rows),
      });
    }
    return r.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: '{}' });
  }
  return r.abort();
}

/** Runs inside the page: sideways overflow, clipped labels, smallest rendered text. */
const MEASURE = (minFontPx) => {
  const vw = window.innerWidth;
  const doc = document.documentElement;
  const clipped = (el) => {
    for (let p = el.parentElement; p && p !== document.body && p !== doc; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/(auto|scroll|hidden|clip)/.test(cs.overflowX) && p.getBoundingClientRect().right <= vw + 1) return true;
    }
    return false;
  };
  const cn = (el) => String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className);
  const offenders = []; const tiny = [];
  let minFont = 999; let tinyCount = 0; let textEls = 0;
  const all = document.body ? document.body.querySelectorAll('*') : [];
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    if (rect.right > vw + 1 && !clipped(el) && offenders.length < 8 && !/^(SCRIPT|STYLE|HTML|BODY)$/.test(el.tagName)) {
      offenders.push(`${el.tagName.toLowerCase()}.${cn(el).slice(0, 70)} right=${Math.round(rect.right)} "${(el.textContent || '').trim().slice(0, 28)}"`);
    }
    let hasText = false;
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { hasText = true; break; }
    if (!hasText) continue;
    textEls++;
    const px = parseFloat(cs.fontSize);
    if (px < minFont) minFont = px;
    if (px < minFontPx - 0.01) {
      tinyCount++;
      if (tiny.length < 6) tiny.push(`${el.tagName.toLowerCase()}.${cn(el).slice(0, 60)} ${px}px "${el.textContent.trim().slice(0, 24)}"`);
    }
    // a label cut off inside its own box (overflow:hidden + nowrap, no ellipsis), only for boxes wide enough to matter
    if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 30 && /(hidden|clip)/.test(cs.overflowX)
      && !/ellipsis/.test(cs.textOverflow) && cs.whiteSpace === 'nowrap' && !el.closest('[data-marquee],.marquee,.ticker')) {
      if (offenders.length < 8) offenders.push(`CLIP ${el.tagName.toLowerCase()}.${cn(el).slice(0, 60)} sw=${el.scrollWidth} cw=${el.clientWidth} "${el.textContent.trim().slice(0, 24)}"`);
    }
  }
  return {
    vw, scrollW: doc.scrollWidth, clientW: doc.clientWidth, overflow: doc.scrollWidth > doc.clientWidth + 1,
    offenders, minFont, tinyCount, textEls, tiny, bodyH: doc.scrollHeight,
  };
};

const browser = await chromium.launch();
const results = [];
fs.mkdirSync(path.join(outDir, 'shots'), { recursive: true });
const snap = async (page, name) => {
  try { await page.screenshot({ path: path.join(outDir, 'shots', `${name}.png`), fullPage: false }); } catch { /* screenshots are a convenience */ }
};

for (const pg of PAGES) {
  for (const w of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.route('**/*', route);
    const slug = pg.replace(/[^a-z0-9]+/gi, '_');
    const push = (state, r) => results.push({ page: pg, state, width: w, ...r });
    const measure = () => page.evaluate(MEASURE, MIN_FONT_PX);
    try {
      await page.goto(`${origin}${BASE}${pg}`, { waitUntil: 'load', timeout: 30000 });
      await page.waitForTimeout(1500);
      push('base', await measure());
      if (SHOTS.has(pg) && (w === 390 || w === 1280)) await snap(page, `${slug}-${w}`);

      // the AI widget, open
      // (the button's text turns into "Hide AI" once open, so keep the element itself to close it again)
      const ai = page.locator('#vch-static-ai-btn, button:has-text("Ask Hub AI")').first();
      if (await ai.count()) {
        try {
          const handle = await ai.elementHandle();
          await handle.click({ timeout: 2000 });
          await page.waitForTimeout(500);
          push('ai-widget', await measure());
          if (pg === 'index.html' || pg === 'supporters/') await snap(page, `${slug}-${w}-ai`);
          // Neural Search with the Guides category selected: all six category buttons (All, RP, News, Market, Pages, Guides) must fit the panel
          const search = page.locator('button:text-is("Neural Search")').first();
          if (await search.count()) {
            await search.click({ timeout: 2000 }).catch(() => {});
            await page.waitForTimeout(300);
            const guidesTab = page.locator('button:text-is("Guides")').first();
            if (await guidesTab.count()) await guidesTab.click({ timeout: 2000 }).catch(() => {});
            await page.waitForTimeout(300);
            push('ai-widget-search', await measure());
            if ((pg === 'index.html' || pg === 'supporters/') && (w === 390 || w === 1280)) await snap(page, `${slug}-${w}-ai-search`);
          }
          await handle.click({ timeout: 2000 }).catch(() => {});
          await page.waitForTimeout(200);
        } catch { /* widget not clickable on this page */ }
      }

      if (pg === 'rp.html') {
        for (const t of RP_TABS) {
          const b = page.locator('button', { hasText: t }).first();
          if (!(await b.count())) continue;
          await b.click({ timeout: 3000 }).catch(() => {});
          await page.waitForTimeout(700);
          push(`rp:${t}`, await measure());
          if (w === 390 || w === 1280) await snap(page, `rp-${t.replace(/ /g, '_')}-${w}`);
        }
      }
      if (pg === 'factions.html') {
        const tabs = await page.locator('[role="tab"]').allInnerTexts();
        for (const t of tabs) {
          await page.locator('[role="tab"]', { hasText: t.trim() }).first().click({ timeout: 3000 }).catch(() => {});
          await page.waitForTimeout(600);
          push(`factions:${t.trim().replace(/\s+/g, ' ').slice(0, 20)}`, await measure());
        }
        const card = page.locator('#factions-panel article button').first();
        if (await card.count()) {
          await card.click({ timeout: 3000 }).catch(() => {});
          await page.waitForTimeout(600);
          push('factions:modal', await measure());
          if (w === 390 || w === 1280) await snap(page, `factions-modal-${w}`);
        }
      }
      if (pg === 'guides.html') {
        const tabs = await page.locator('[role="tab"]').allInnerTexts();
        for (const t of tabs) {
          await page.locator('[role="tab"]', { hasText: t.trim() }).first().click({ timeout: 3000 }).catch(() => {});
          await page.waitForTimeout(600);
          push(`guides:${t.trim().replace(/\s+/g, ' ').slice(0, 20)}`, await measure());
        }
        const card = page.locator('#guides-panel button, #guides-panel [role="button"]').first();
        if (await card.count()) {
          await card.click({ timeout: 3000 }).catch(() => {});
          await page.waitForTimeout(600);
          push('guides:modal', await measure());
          if (w === 390 || w === 1280) await snap(page, `guides-modal-${w}`);
        }
      }
    } catch (e) {
      push('error', { error: String(e.message || e).slice(0, 160) });
    }
    await ctx.close();
  }
}
await browser.close();
server.close();

fs.writeFileSync(path.join(outDir, 'fonts-report.json'), JSON.stringify({ distDir, minFontPx: MIN_FONT_PX, widths: WIDTHS, results }, null, 1));
const broken = results.filter((x) => x.error || x.overflow);
const tinyRuns = results.filter((x) => x.tinyCount > 0);
const withOff = results.filter((x) => !x.overflow && x.offenders && x.offenders.length);
const measured = results.filter((x) => x.minFont);
const minAll = measured.length ? Math.min(...measured.map((x) => x.minFont)) : NaN;
const tinyAll = results.reduce((n, x) => n + (x.tinyCount || 0), 0);

console.log(`fonts: ${results.length} measurements on ${PAGES.length} pages x ${WIDTHS.join('/')} px`);
console.log(`smallest rendered text: ${minAll}px (floor ${MIN_FONT_PX}px); text elements under the floor: ${tinyAll}`);
for (const x of broken) {
  console.log(`  FAIL ${x.page} [${x.state}] ${x.width}px: ${x.error || `sideways scroll scrollW=${x.scrollW} clientW=${x.clientW}`} ${(x.offenders || []).slice(0, 2).join(' | ')}`);
}
for (const x of tinyRuns.slice(0, 12)) console.log(`  FAIL ${x.page} [${x.state}] ${x.width}px: ${x.tinyCount} tiny: ${x.tiny.slice(0, 3).join(' | ')}`);
if (withOff.length) {
  console.log(`  warn: ${withOff.length} measurements list clipped or off-screen elements (not page overflow); see ${path.join(outDir, 'fonts-report.json')}`);
}
console.log(`report and screenshots: ${outDir}`);
if (broken.length || tinyRuns.length) {
  console.log('FAIL: fix the layout (wrap, truncate, rebuild the grid); never shrink the font to make it fit.');
  process.exit(1);
}
console.log('OK: no sideways scroll, no text under the floor.');
