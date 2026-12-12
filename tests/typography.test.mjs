// Guard for the hub's type scale (owner's decision, 2026-12-12: the hub was too small to read; the larger scale is the permanent format).
// The rule, the table and the reasons live in docs/TYPOGRAPHY.md; the single source of the sizes is tailwind.config.js (theme.extend.fontSize).
// If this test fails you probably wrote a tiny size (text-[10px], font-size:11px ...): use a token from the scale instead, do not lower the floor.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const FLOOR_PX = 12; // nothing the visitor can read may be smaller than this
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** tailwind.config.js is a CommonJS file in a "type": "module" package: evaluate it on its own, the plugin is not needed here. */
function tailwindConfig() {
  const module = { exports: {} };
  new Function('module', 'exports', 'require', read('tailwind.config.js'))(module, module.exports, () => ({}));
  return module.exports;
}
const tw = tailwindConfig();
const SCALE = tw.theme.extend.fontSize;
const toPx = (v) => {
  const s = Array.isArray(v) ? v[0] : v;
  const m = /^([\d.]+)rem$/.exec(String(s));
  return m ? Number(m[1]) * 16 : NaN;
};

// ---- the scale itself ------------------------------------------------------------------------------------------------------------
test('type scale: the tokens exist, are in rem, ascend, and keep the agreed minimums', () => {
  const order = ['micro', 'mini', 'xs', 'sm', 'base', 'lg', 'xl'];
  for (const k of order) assert.ok(SCALE[k] !== undefined, `fontSize.${k} is missing from tailwind.config.js`);
  const px = order.map((k) => toPx(SCALE[k]));
  px.forEach((v, i) => assert.ok(Number.isFinite(v), `fontSize.${order[i]} must be written in rem`));
  for (let i = 1; i < px.length; i++) assert.ok(px[i] > px[i - 1], `${order[i]} (${px[i]}px) must be larger than ${order[i - 1]} (${px[i - 1]}px)`);
  const min = { micro: 12, mini: 13, xs: 14, sm: 16, base: 17, lg: 19, xl: 21 };
  for (const [k, v] of Object.entries(min)) assert.ok(toPx(SCALE[k]) >= v, `fontSize.${k} is ${toPx(SCALE[k])}px, the agreed minimum is ${v}px`);
  assert.ok(toPx(SCALE.micro) >= FLOOR_PX, 'the smallest token is the floor');
});

// ---- no tiny text anywhere in the source ----------------------------------------------------------------------------------------
function walk(dir, out = []) {
  for (const n of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.git', 'data'].includes(n.name)) continue;
    const p = path.join(dir, n.name);
    if (n.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const SOURCES = [
  ...walk(path.join(ROOT, 'src')).filter((f) => /\.(ts|tsx|css)$/.test(f)),
  ...walk(path.join(ROOT, 'vite-plugins')).filter((f) => /\.(ts|mjs)$/.test(f)),
  ...['public/ai-widget.js', 'scripts/lib/seo.mjs', 'scripts/gen-seo-pages.mjs'].map((r) => path.join(ROOT, r)),
  ...fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')).map((f) => path.join(ROOT, f)),
].filter((f) => fs.existsSync(f));

const cssPx = (num, unit) => (unit === 'rem' ? Number(num) * 16 : Number(num));
const NUM = String.raw`(\d*\.?\d+)`; // 10, 0.6, .62 (minified CSS drops the leading zero)
const FONT_WORDS = String.raw`(?:(?:italic|oblique|normal|bold|bolder|lighter|small-caps|\d{3})\s+)*`; // style / variant / weight before the size
/** [regex, how to get px from a match, what it is] - every one is "a literal size", relative units (em, %) are not judged */
const TINY_RULES = [
  [new RegExp(String.raw`text-\[${NUM}(px|rem)\]`, 'g'), (m) => cssPx(m[1], m[2]), 'Tailwind arbitrary size'],
  [new RegExp(String.raw`font-size:\s*${NUM}(px|rem)\b`, 'g'), (m) => cssPx(m[1], m[2]), 'CSS font-size'],
  [/font-size:\s*(xx-small|x-small)\b/g, (m) => (m[1] === 'xx-small' ? 9 : 10), 'CSS keyword size'],
  // the shorthand `font:800 10px/1 Orbitron,sans-serif` hides the size from the font-size rule (this is how the static pages' footer stayed at 10px)
  [new RegExp(String.raw`(?:^|[^-\w])font\s*:\s*['"\`]?${FONT_WORDS}${NUM}(px|rem)\b`, 'g'), (m) => cssPx(m[1], m[2]), 'CSS font shorthand'],
  [/fontSize\s*[:=]\s*\{?\s*['"]?(\d+(?:\.\d+)?)(px|rem)?['"]?/g, (m) => (m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1])), 'inline fontSize'],
  [/\.font\s*=\s*["'`](?:bold |italic |\d{3} )*(\d+(?:\.\d+)?)px/g, (m) => Number(m[1]), 'canvas font'],
];

/** every literal size below the floor in a piece of source: [{ index, what, px, text }] */
function findTiny(src) {
  const out = [];
  for (const [re, getPx, what] of TINY_RULES) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(src))) {
      const px = getPx(m);
      if (Number.isFinite(px) && px < FLOOR_PX) out.push({ index: m.index, what, px, text: m[0].trim() });
    }
  }
  return out;
}

test('no text below 12px in the source (components, CSS, static pages, widget, game HUD)', () => {
  const found = [];
  for (const file of SOURCES) {
    const src = fs.readFileSync(file, 'utf8');
    for (const t of findTiny(src)) found.push(`${path.relative(ROOT, file)}:${src.slice(0, t.index).split('\n').length}  ${t.what} ${t.px}px  (${t.text})`);
  }
  assert.deepEqual(found, [], `text smaller than ${FLOOR_PX}px is not allowed (docs/TYPOGRAPHY.md):\n  ` + found.slice(0, 25).join('\n  '));
});

test('the guard itself: every way of writing a tiny size is caught, a fine size is let through', () => {
  const tiny = [
    '<span className="text-[10px]">', '<span className="text-[.6rem]">', 'a{font-size:11px}', 'a{font-size:.62rem}', 'a{font-size: 9px}', 'a{font-size:x-small}',
    'a{color:red;font:800 10px/1 Orbitron,sans-serif}', 'a{font: italic 700 11px/1.2 serif}', "const s = { font: '700 10px Orbitron' }",
    'style={{ fontSize: 11 }}', "style={{ fontSize: '9px' }}", 'ctx.font = "bold 10px monospace"',
  ];
  for (const s of tiny) assert.ok(findTiny(s).length > 0, `should be flagged: ${s}`);
  const fine = [
    '<span className="text-micro">', '<span className="text-[12px]">', 'a{font-size:12px}', 'a{font-size:.75rem}', 'a{font:900 34px/1.1 Orbitron,sans-serif}',
    'a{font-size:clamp(22px,4.2vw,34px)}', 'a{font-size:1.2em}', 'a{--font:10px}', 'style={{ fontSize: 13 }}', 'ctx.font = "bold 16px monospace"',
  ];
  for (const s of fine) assert.equal(findTiny(s).length, 0, `should pass: ${s}`);
});

// ---- the static pages and the widget follow the same scale ------------------------------------------------------------------------
test('static pages: body text is at least 18px, the menu at least 14px, small print at least 12px', () => {
  const css = read('scripts/lib/seo.mjs');
  const body = /body\{[^}]*font-size:(\d+)px/.exec(css);
  assert.ok(body && Number(body[1]) >= 18, `static pages: body font-size is ${body && body[1]}px, must be >= 18px`);
  const menu = /\.menu a,\.ddb\{[^}]*font-size:(\d+)px/.exec(css);
  assert.ok(menu && Number(menu[1]) >= 14, `static pages: menu font-size is ${menu && menu[1]}px, must be >= 14px`);
});

test('chat widget: readable text and a 16px input (16px also stops iOS from zooming in on focus)', () => {
  const js = read('public/ai-widget.js');
  const inp = /\.vch-ai-inp\{[^}]*font-size:(\d+)px/.exec(js);
  assert.ok(inp && Number(inp[1]) >= 16, `widget input font-size is ${inp && inp[1]}px, must be >= 16px`);
  const body = /\.vch-ai-body\{[^}]*font-size:(\d+)px/.exec(js);
  assert.ok(body && Number(body[1]) >= 15, `widget body font-size is ${body && body[1]}px, must be >= 15px`);
  const ta = read('src/components/HubAIWidget.tsx');
  assert.ok(!/<input[^>]*text-(xs|mini|micro)/.test(ta), 'the React widget inputs must be text-sm (16px) or larger');
});

// ---- the rule is written down where every new session reads it ---------------------------------------------------------------------
test('the rule is documented: docs/TYPOGRAPHY.md lists the tokens, AGENTS.md and AGENT-HANDOFF.md point to it', () => {
  const doc = read('docs/TYPOGRAPHY.md');
  for (const k of ['micro', 'mini', 'text-xs', 'text-sm', '12px', 'tests/typography.test.mjs', 'tailwind.config.js']) assert.ok(doc.includes(k), `docs/TYPOGRAPHY.md should mention ${k}`);
  assert.ok(read('AGENTS.md').includes('docs/TYPOGRAPHY.md'), 'AGENTS.md must point to docs/TYPOGRAPHY.md');
  assert.ok(read('docs/AGENT-HANDOFF.md').includes('docs/TYPOGRAPHY.md'), 'docs/AGENT-HANDOFF.md must point to docs/TYPOGRAPHY.md');
});
