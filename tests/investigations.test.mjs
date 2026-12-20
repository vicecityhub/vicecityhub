import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/lib/investigations.ts';

const item = (id, x, y) => ({ id, x, y });

test('nextFreePosition never lands on an existing card and stays on the board', () => {
  const pts = [];
  for (let i = 0; i < 40; i++) {
    const p = L.nextFreePosition(pts);
    for (const q of pts) assert.ok(Math.abs(p.x - q.x) >= L.NODE_W || Math.abs(p.y - q.y) >= L.NODE_H, `overlap at ${i}`);
    assert.ok(Math.abs(p.x) <= L.BOARD_LIMIT && Math.abs(p.y) <= L.BOARD_LIMIT);
    pts.push(p);
  }
});
test('nextFreePosition ignores junk coordinates', () => {
  assert.deepEqual(L.nextFreePosition([{ x: NaN, y: 0 }]), { x: 0, y: 0 });
});

test('spoiler shield only hides ending cases while the preference is hide and nothing was revealed', () => {
  assert.equal(L.isShielded('ending', 'hide', false), true);
  assert.equal(L.isShielded('ending', 'hide', true), false);
  assert.equal(L.isShielded('ending', 'show', false), false);
  assert.equal(L.isShielded('none', 'hide', false), false);
});
test('spoiler preference round-trips through a store and survives a broken one', () => {
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(L.loadSpoilerPref(store), 'hide');
  L.saveSpoilerPref(store, 'show');
  assert.equal(L.loadSpoilerPref(store), 'show');
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(L.loadSpoilerPref(broken), 'hide');
  assert.doesNotThrow(() => L.saveSpoilerPref(broken, 'show'));
  assert.equal(L.loadSpoilerPref(null), 'hide');
});

const C = (o) => ({ id: o.id, slug: o.id, title: o.title || o.id, region: o.region || 'Statewide', status: o.status || 'open', spoiler_level: 'none', summary: o.summary || '', agent_verdict: '', created_at: '', updated_at: o.u || '' });
test('case filters combine status, region and text; sort is newest activity first', () => {
  const cases = [C({ id: 'a', status: 'open', region: 'Vice City', title: 'Gallo drive', u: '2' }), C({ id: 'b', status: 'confirmed', title: 'Balance', u: '3' }), C({ id: 'c', status: 'open', title: 'Kalaga', summary: 'fireworks', u: '1' })];
  assert.deepEqual(L.filterCases(cases, { ...L.NO_FILTERS, status: 'open' }).map((c) => c.id), ['a', 'c']);
  assert.deepEqual(L.filterCases(cases, { ...L.NO_FILTERS, region: 'Vice City' }).map((c) => c.id), ['a']);
  assert.deepEqual(L.filterCases(cases, { ...L.NO_FILTERS, query: 'FIREWORKS' }).map((c) => c.id), ['c']);
  assert.deepEqual(L.sortCases(cases).map((c) => c.id), ['b', 'a', 'c']);
  assert.deepEqual(L.statusCounts(cases), { all: 3, open: 2, in_progress: 0, confirmed: 1, debunked: 0 });
});

test('hash links parse and rebuild', () => {
  const id = '00000000-0000-4000-8000-010100000001';
  assert.deepEqual(L.parseHash('#four-horses/' + id), { slug: 'four-horses', itemId: id });
  assert.deepEqual(L.parseHash('#Bad Slug'), { slug: null, itemId: null });
  assert.deepEqual(L.parseHash('#ok/not-a-uuid'), { slug: 'ok', itemId: null });
  assert.equal(L.hashFor('ok', id), '#ok/' + id);
  assert.equal(L.hashFor(null), '');
});

test('badges and progress follow the thresholds', () => {
  assert.equal(L.badgeFor(0).name, 'Rookie');
  assert.equal(L.badgeFor(25).name, 'Gumshoe');
  assert.equal(L.badgeFor(500).name, 'Chief Inspector');
  assert.equal(L.badgeProgress(500), 1);
  assert.equal(L.badgeProgress(50), 0.5);
});

test('link helpers: pair key is order free, labels are cleaned and capped', () => {
  assert.equal(L.pairKey('a', 'b'), L.pairKey('b', 'a'));
  const links = [{ from_item_id: 'a', to_item_id: 'b' }];
  assert.equal(L.hasLink(links, 'b', 'a'), true);
  assert.equal(L.hasLink(links, 'a', 'c'), false);
  assert.equal(L.cleanLabel('  same   night  '), 'same night');
  assert.equal(L.cleanLabel('x'.repeat(200)).length, L.LABEL_MAX);
});

test('comment tree nests replies and orders by time; a reply whose parent is gone is dropped like the database cascade does', () => {
  const rows = [
    { id: '1', parent_id: null, created_at: '2026-01-01T00:00:01Z' }, { id: '2', parent_id: '1', created_at: '2026-01-01T00:00:03Z' },
    { id: '3', parent_id: '1', created_at: '2026-01-01T00:00:02Z' }, { id: '4', parent_id: 'gone', created_at: '2026-01-01T00:00:04Z' },
  ];
  const tree = L.buildCommentTree(rows);
  const count = (ns) => ns.reduce((n, x) => n + 1 + count(x.children), 0);
  assert.equal(count(tree), 3);
  assert.deepEqual(tree.find((n) => n.id === '1').children.map((n) => n.id), ['3', '2']);
});

test('form checks: clue, image file, comment', () => {
  const ok = { title: 'Watermark match', description: '', item_type: 'note', verification_tag: 'THEORY', map_coords: '', source_url: '' };
  assert.equal(L.clueError(ok), null);
  assert.match(L.clueError({ ...ok, title: 'ab' }), /title/i);
  assert.match(L.clueError({ ...ok, source_url: 'ftp://x' }), /http/);
  assert.equal(L.imageFileError({ type: 'image/png', size: 100 }), null);
  assert.match(L.imageFileError({ type: 'image/gif', size: 100 }), /not supported/);
  assert.match(L.imageFileError({ type: 'image/png', size: L.MAX_IMAGE_BYTES + 1 }), /10 MB/);
  assert.equal(L.commentError('hello'), null);
  assert.ok(L.commentError('   '));
  assert.ok(L.commentError('x'.repeat(L.COMMENT_MAX + 1)));
});

test('database errors become Hub copy; unknown ones pass through', () => {
  assert.match(L.friendlyError('daily_limit: at most 30 clues per 24 hours'), /30 clues/);
  assert.equal(L.friendlyError('something odd'), 'something odd');
});

test('evidence addresses must be this project bucket over https', () => {
  assert.equal(L.isEvidenceUrl('https://x.supabase.co/storage/v1/object/public/investigation-evidence/u/a.webp'), true);
  assert.equal(L.isEvidenceUrl('https://evil.test/a.webp'), false);
  assert.equal(L.isEvidenceUrl('https://vicecityhub.github.io/vicecityhub/evidence/yacht-otaria-flag.webp'), true);
  assert.equal(L.isEvidenceUrl('https://vicecityhub.github.io/vicecityhub/evidence/../x.webp'), false);
  assert.equal(L.isEvidenceUrl('https://vicecityhub.github.io/other/evidence/a.webp'), false);
  assert.equal(L.isEvidenceUrl('http://x.supabase.co/storage/v1/object/public/investigation-evidence/a.webp'), false);
  assert.equal(L.isEvidenceUrl(null), false);
});

// ───────── drawing ─────────
const GOOD_BASE = 'https://x.supabase.co/storage/v1/object/public/investigation-evidence/u/base.webp';
const doc = () => ({ v: 1, w: 800, h: 600, bg: 'image', base_url: GOOD_BASE, shapes: [
  { t: 'pen', c: '#ef4444', w: 6, pts: [[1, 1], [5, 5], [9, 3]] }, { t: 'arrow', c: '#22d3ee', w: 3, x1: 0, y1: 0, x2: 50, y2: 40 },
  { t: 'circle', c: '#f59e0b', w: 6, cx: 100, cy: 100, rx: 30, ry: 20 }, { t: 'rect', c: '#ffffff', w: 12, x: 10, y: 10, w2: 60, h2: 40 },
  { t: 'text', c: '#ef4444', w: 6, x: 20, y: 20, text: 'Here' },
] });

test('parseDrawing accepts what the studio writes and rejects everything else without throwing', () => {
  const d = L.parseDrawing(doc());
  assert.equal(d.shapes.length, 5);
  for (const bad of [null, 'x', 5, {}, { ...doc(), v: 2 }, { ...doc(), w: 5 }, { ...doc(), base_url: 'https://evil.test/a.png' },
    { ...doc(), shapes: [{ t: 'pen', c: 'red', w: 3, pts: [[1, 1]] }] }, { ...doc(), shapes: [{ t: 'nuke' }] },
    { ...doc(), shapes: Array(L.MAX_SHAPES + 1).fill({ t: 'text', c: '#ef4444', w: 3, x: 1, y: 1, text: 'a' }) }]) {
    assert.equal(L.parseDrawing(bad), null);
  }
  assert.equal(L.parseDrawing({ v: 1, w: 800, h: 600, bg: 'grid', shapes: [] }).bg, 'grid');
});

function recorder() {
  const calls = [];
  const ctx = new Proxy({}, { get: (_t, k) => (typeof k === 'string' && /^[a-z]/.test(k) && k !== 'lineWidth' ? (...a) => calls.push([k, ...a]) : undefined), set: () => true });
  return { ctx, calls };
}
test('renderDrawing paints the background first, then each shape; annotations can be switched off', () => {
  const { ctx, calls } = recorder();
  L.renderDrawing(ctx, L.parseDrawing(doc()), { img: true });
  assert.equal(calls.find((c) => c[0] === 'drawImage') !== undefined, true);
  assert.ok(calls.some((c) => c[0] === 'ellipse') && calls.some((c) => c[0] === 'strokeRect') && calls.some((c) => c[0] === 'fillText'));
  const r2 = recorder();
  L.renderDrawing(r2.ctx, L.parseDrawing(doc()), { img: true }, { annotations: false });
  assert.deepEqual(r2.calls.map((c) => c[0]), ['drawImage']);
  const g = recorder();
  L.renderDrawing(g.ctx, L.parseDrawing({ v: 1, w: 800, h: 600, bg: 'grid', shapes: [] }), null);
  assert.ok(g.calls.some((c) => c[0] === 'fillRect') && g.calls.some((c) => c[0] === 'lineTo'));
});

test('drag helpers: tiny drags make nothing, boxes normalize, pen strokes thin out', () => {
  assert.equal(L.shapeFromDrag('rect', '#ef4444', 3, 0, 0, 2, 2), null);
  assert.deepEqual(L.shapeFromDrag('rect', '#ef4444', 3, 50, 40, 10, 10), { t: 'rect', c: '#ef4444', w: 3, x: 10, y: 10, w2: 40, h2: 30 });
  assert.equal(L.shapeFromDrag('circle', '#ef4444', 3, 0, 0, 20, 10).rx, 10);
  const pts = Array.from({ length: 500 }, (_, i) => [i * 0.1, 0]);
  const s = L.simplifyPoints(pts);
  assert.ok(s.length < 250 && s[0] === pts[0] && s[s.length - 1] === pts[499]);
  assert.deepEqual(L.fitSize(3200, 1600), { w: 1600, h: 800 });
  assert.deepEqual(L.fitSize(0, 0), { w: L.CANVAS_W, h: L.CANVAS_H });
});
