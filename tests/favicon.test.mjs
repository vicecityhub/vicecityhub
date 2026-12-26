// Guard for the tab icon (owner's request, 2026-12-21: the mini icon shows the FULL logo "VCH", not just "VC").
// public/favicon.svg is the single source. Every root page (12 since the section removal of 2026-12-23) and every generated static page (scripts/lib/seo.mjs) link to it.
// If this fails you most likely put <text> back (it needs fonts installed on the visitor's device and falls apart at 16 px),
// dropped a letter, or changed the icon without bumping the "?v=" in every page (browsers keep an old tab icon for days otherwise).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const svg = read('public/favicon.svg').replace(/<!--[\s\S]*?-->/g, ''); // the explanatory comment may mention <text>; only real markup counts

/** Bounding box of an outline written as absolute "M x y L x y ... Z" (the only commands the icon uses). */
function box(d) {
  assert.match(d, /^[ML\d.\s\-Z]+$/, 'glyph outlines must stay absolute M/L/Z polygons: this guard reads their boxes');
  const n = (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
  assert.ok(n.length >= 6 && n.length % 2 === 0, 'a glyph outline needs x/y pairs');
  const xs = n.filter((_, i) => i % 2 === 0);
  const ys = n.filter((_, i) => i % 2 === 1);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

test('favicon.svg: a square 64x64 icon whose accessible name says VCH', () => {
  assert.match(svg, /<svg\b[^>]*viewBox="0 0 64 64"/);
  assert.match(svg, /<svg\b[^>]*aria-label="[^"]*\bVCH\b[^"]*"/);
  assert.ok(Buffer.byteLength(svg) < 4096, 'a tab icon is tiny; keep the file under 4 KB');
});

test('favicon.svg: the letters are outlines, never <text> or a font', () => {
  assert.doesNotMatch(svg, /<text[\s>]/i, '<text> depends on installed fonts: the old "VC" icon looked different on every device');
  assert.doesNotMatch(svg, /font-(family|size|weight)/i);
});

test('favicon.svg: exactly three letters V, C, H, side by side left to right, inside the frame', () => {
  const group = /<g id="vch">([\s\S]*?)<\/g>/.exec(svg);
  assert.ok(group, 'the letters must live in <g id="vch"> (the glow layer reuses it)');
  const outlines = [...group[1].matchAll(/<path\b[^>]*\sd="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(outlines.length, 3, 'three outlines: V, C and H (the owner wants the full VCH logo)');
  const boxes = outlines.map(box);
  for (let i = 1; i < boxes.length; i++) {
    assert.ok(boxes[i].x0 >= boxes[i - 1].x1, `letter ${i + 1} starts at x=${boxes[i].x0}, before letter ${i} ends at x=${boxes[i - 1].x1}`);
    assert.ok(boxes[i].x0 - boxes[i - 1].x1 <= 8, 'letters must stay one word, not drift apart');
  }
  for (const b of boxes) {
    assert.ok(b.x0 >= 2 && b.x1 <= 62 && b.y0 >= 2 && b.y1 <= 62, 'every letter stays inside the frame (the frame is 1.4 units wide)');
    assert.ok(b.y1 - b.y0 >= 30, 'letters must be tall enough to read at 16 px (>= 30 of 64 units)');
  }
  // one shared baseline and cap height, like a real wordmark
  assert.equal(new Set(boxes.map((b) => b.y0)).size, 1, 'all letters share one top line');
  assert.equal(new Set(boxes.map((b) => b.y1)).size, 1, 'all letters share one baseline');
  // the glow and the sharp layer both draw the same group
  assert.equal([...svg.matchAll(/<use\b[^>]*href="#vch"/g)].length, 2, 'glow copy + sharp copy');
});

test('every page links the same versioned icon: all root pages and the static-page template', () => {
  const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html'));
  assert.ok(pages.length >= 12, `expected the root pages, found ${pages.length}`);
  const versions = new Set();
  for (const page of pages) {
    const links = [...read(page).matchAll(/<link\b[^>]*rel="icon"[^>]*>/g)].map((m) => m[0]);
    assert.equal(links.length, 1, `${page} must have exactly one rel="icon" link`);
    const m = /href="\/favicon\.svg\?v=(\d+)"/.exec(links[0]);
    assert.ok(m, `${page}: the icon link must be href="/favicon.svg?v=N" (got ${links[0]})`);
    assert.match(links[0], /type="image\/svg\+xml"/);
    versions.add(m[1]);
  }
  const tpl = /href="\$\{SITE\}\/favicon\.svg\?v=(\d+)"/.exec(read('scripts/lib/seo.mjs'));
  assert.ok(tpl, 'scripts/lib/seo.mjs: the static-page template must link ${SITE}/favicon.svg?v=N');
  versions.add(tpl[1]);
  assert.equal(versions.size, 1, `pages disagree about the icon version: ${[...versions].join(', ')}; bump them all together`);
});
