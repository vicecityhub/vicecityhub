import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTsx } from './helpers/renderTsx.mjs';
import { shell, NAVDATA } from '../scripts/lib/seo.mjs';

// The header dropdowns must never stack: a menu opened with a click used to stay open while the pointer (or keyboard focus)
// opened its neighbour, because hover, focus-within and a click flag each showed the panel on their own. These are the
// structural guards; the behaviour itself (click, hover, Tab, Esc, touch) runs in a real browser: `node scripts/e2e-shell.mjs`
// (scenario "menu").

const dropdownGroups = NAVDATA.groups.filter((g) => g.items.length > 1);
const render = (activePage = 'home') => renderTsx('src/components/NavGroups.tsx', { activePage }, '', 'DesktopNav');
const staticPage = () => shell({ title: 'T', description: 'D', path: 'x/', body: '<p>body</p>' });
// The page's own wiring script: the plain <script> block (no src, no type) that holds the menu code.
const inlineScript = (html) => {
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((b) => b.includes('__vchDd'));
  assert.equal(blocks.length, 1, 'exactly one inline wiring script');
  return blocks[0];
};

test('the menu data still has several dropdown groups (the guards below are not vacuous)', () => {
  assert.ok(dropdownGroups.length >= 3, `dropdown groups: ${dropdownGroups.length}`);
});

test('React menu: every dropdown starts closed and is tied to its panel', async () => {
  const html = await render();
  for (const g of dropdownGroups) {
    assert.ok(html.includes(`data-navgroup="${g.key}"`), `${g.key}: group wrapper`);
    assert.ok(html.includes(`aria-controls="navmenu-${g.key}"`), `${g.key}: button points at its panel`);
    const panel = html.match(new RegExp(`<div id="navmenu-${g.key}" class="([^"]*)"`));
    assert.ok(panel, `${g.key}: panel with an id`);
    assert.ok(/\bhidden\b/.test(panel[1]) && !/\bblock\b/.test(panel[1]), `${g.key}: panel is hidden on first render`);
  }
  const expanded = html.match(/aria-haspopup="true" aria-expanded="(true|false)"/g) || [];
  assert.equal(expanded.length, dropdownGroups.length);
  assert.ok(expanded.every((x) => x.includes('"false"')), 'no menu is open on first render');
});

test('React menu: visibility comes from one state, not from CSS hover or focus-within', async () => {
  for (const page of ['home', 'guides', 'document']) {
    const html = await render(page);
    assert.ok(!html.includes('group-hover'), `${page}: no group-hover`);
    assert.ok(!html.includes('group-focus-within'), `${page}: no group-focus-within`);
    assert.ok(!/class="relative group"/.test(html), `${page}: the wrapper is not a tailwind group any more`);
  }
});

test('React menu: single-item groups stay plain links, the active page is still marked', async () => {
  const single = NAVDATA.groups.filter((g) => g.items.length === 1);
  const html = await render('guides');
  for (const g of single) assert.ok(html.includes(`href="./${g.items[0].href}"`), `${g.key}: plain link`);
  assert.ok(html.includes('aria-current="page"'), 'the current page is marked');
});

test('static menu: a panel is shown only through .open at desktop width', () => {
  const html = staticPage();
  const main = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'));
  assert.ok(main.includes('.dd.open>.ddp{display:block}'), 'open class shows the panel');
  assert.ok(!/\.dd:hover>\.ddp/.test(main), 'no CSS :hover rule that would open a second panel');
  assert.ok(!/\.dd:focus-within>\.ddp/.test(main), 'no CSS :focus-within rule that would keep one open');
  assert.ok(main.includes('.dd.one>.ddp{display:none!important}'), 'single-item groups never open a panel');
});

test('static menu: without scripting, hover and focus still open a panel (noscript fallback only)', () => {
  const html = staticPage();
  const m = html.match(/<noscript><style>([^<]*)<\/style><\/noscript>/);
  assert.ok(m, 'noscript style block');
  assert.ok(m[1].includes('min-width:1024px') && m[1].includes(':hover>.ddp') && m[1].includes(':focus-within>.ddp'));
  assert.ok(m[1].includes(':not(.one)'), 'single-item groups are excluded');
});

test('static menu: the inline script owns hover, click, keyboard focus and Escape', () => {
  const html = staticPage();
  const script = inlineScript(html);
  for (const part of ["'pointerenter'", "'pointerleave'", "e.pointerType!=='mouse'", "'focusin'", "'focusout'", "':focus-visible'", "e.key!=='Escape'", "document.querySelectorAll('.dd:not(.one)')", 'window.__vchDd=1']) {
    assert.ok(script.includes(part), `script is missing ${part}`);
  }
  // one open at a time: showing a menu shuts every other one first
  assert.ok(/function show\(d\)\{dd\.forEach\(function\(x\)\{if\(x!==d\)shut\(x\)\}\)/.test(script), 'show() closes the other menus');
  // a click never pins a menu: no pinned state, the pointer leaving always closes it, only a tap (touch/pen) toggles
  assert.ok(!script.includes("'pin'"), 'no pinned state');
  assert.ok(/'pointerleave',function\(e\)\{[^}]*setTimeout\(function\(\)\{shut\(d\)\},140\)/.test(script), 'pointerleave always closes the menu');
  assert.ok(script.includes("'pointerdown'") && script.includes("pr==='touch'||pr==='pen'"), 'only a tap toggles');
  // the old per-button toggle that left hover and focus-within to show a second panel is gone
  assert.ok(!script.includes("document.querySelectorAll('.ddb').forEach"), 'old click-only handler removed');
});

test('static menu: the script stays inside the inline-script rules (no backticks, dollar-brace or backslashes)', () => {
  const html = staticPage();
  const script = inlineScript(html);
  assert.ok(!script.includes('`') && !script.includes('${') && !script.includes('\\'));
  assert.doesNotThrow(() => new Function(script), 'the script parses');
});
