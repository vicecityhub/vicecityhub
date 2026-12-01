import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { shell } from '../scripts/lib/seo.mjs';

// The sitewide header must stay on ONE row on narrow phones. The logo is 237 px wide at 24 px (Orbitron), the two buttons take 80 px
// and the side padding 48 px, so below ~377 px the logo has to shrink: 360 px used to wrap the React header into two rows (107 px),
// 340 px and below made the static pages scroll sideways. These are the structural guards; the real layout (320 to 412 px, React and
// static pages) is measured in a browser by `node scripts/e2e-shell.mjs` (scenario "phone layout").

const read = (f) => fs.readFileSync(f, 'utf8');
const css = read('src/index.css');
const headerTsx = read('src/components/layout/SiteHeader.tsx');
const staticPage = () => shell({ title: 'T', description: 'D', path: 'x/', body: '<p>body</p>' });
const staticCss = () => { const h = staticPage(); return h.slice(h.indexOf('<style>') + 7, h.indexOf('</style>')); };

// "min(24px, calc((100vw - 140px) * 0.1013))" -> { cap: 24, offset: 140, k: 0.1013 }
const fluid = (text) => {
  const m = text.match(/min\(\s*(\d+)px\s*,\s*calc\(\(100vw\s*-\s*(\d+)px\)\s*\*\s*(0?\.\d+)\)\)/);
  assert.ok(m, `no fluid logo size in: ${text.slice(0, 120)}`);
  return { cap: +m[1], offset: +m[2], k: +m[3] };
};

test('React header: the logo shrinks on narrow phones and keeps 24 px from ~377 px up', () => {
  const rule = css.match(/\.vch-brand\s*\{([^}]*)\}/);
  assert.ok(rule, '.vch-brand rule in index.css');
  const f = fluid(rule[1]);
  assert.equal(f.cap, 24);
  assert.ok(headerTsx.includes('vch-brand'), 'the logo link uses .vch-brand');
  assert.ok(!/vch-brand[^"]*\btext-2xl\b/.test(headerTsx), 'a text-2xl utility would fight the fluid size');
});

test('static header: the same fluid logo size as the React one', () => {
  const s = staticCss();
  const m = s.match(/\.brand\{[^}]*font-size:(min\([^}]*?\));letter-spacing/);
  assert.ok(m, '.brand font-size in the static CSS');
  const react = fluid(css.match(/\.vch-brand\s*\{([^}]*)\}/)[1]);
  assert.deepEqual(fluid(m[1]), react, 'React and static pages must shrink the logo identically');
});

test('both headers: the menu button is a 40 px target that takes only the 24 px icon width', () => {
  assert.ok(/\.burger\{[^}]*width:40px;height:40px;margin:0 -8px/.test(staticCss()), 'static .burger');
  const burger = headerTsx.match(/<button aria-label="Toggle menu"[^>]*className="([^"]*)"/);
  assert.ok(burger, 'React burger button');
  for (const c of ['h-10', 'w-10', '-mx-2']) assert.ok(burger[1].split(/\s+/).includes(c), `React burger needs ${c}`);
});

test('static pages: long unbreakable text (agent API addresses) wraps instead of widening the page', () => {
  assert.ok(/\.wrap\{[^}]*overflow-wrap:break-word/.test(staticCss()));
});

test('React pages: a section heading row may wrap (title + right-hand note no longer overflow a 320 px phone)', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith('.tsx') && /className="flex items-baseline gap-3 border-b/.test(read(p))) offenders.push(p);
    }
  };
  walk('src');
  assert.deepEqual(offenders, []);
});
