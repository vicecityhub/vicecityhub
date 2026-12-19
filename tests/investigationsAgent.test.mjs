import test from 'node:test';
import assert from 'node:assert/strict';
import { collectUrls, extractJson, isRetrieved, validatePlan } from '../scripts/lib/investigations-agent-core.mjs';

const ctx = (retrieved) => ({ retrieved: new Set(retrieved), existingIds: ['e1', 'e2'], existingTitles: ['Old clue'], existingUrls: ['https://a.test/old'], existingPairs: [['e1', 'e2']] });
const item = (o = {}) => ({ title: 'New clue', description: 'd', item_type: 'note', verification_tag: 'THEORY', source_url: 'https://a.test/new', ...o });

test('extractJson reads bare, fenced and chatty answers; garbage gives null', () => {
  assert.deepEqual(extractJson('{"a":1}'), { a: 1 });
  assert.deepEqual(extractJson('Here you go:\n```json\n{"a":{"b":2}}\n```\nbye'), { a: { b: 2 } });
  assert.deepEqual(extractJson('sure {"a":1} done'), { a: 1 });
  assert.equal(extractJson('no json'), null);
  assert.equal(extractJson('{broken'), null);
  assert.equal(extractJson(undefined), null);
});

test('collectUrls takes addresses from search results and citations only', () => {
  const set = collectUrls([
    { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://a.test/new#frag', title: 't' }] },
    { type: 'text', text: 'x', citations: [{ url: 'https://b.test/page/' }] },
    { type: 'text', text: 'see https://invented.test/x' },
  ]);
  assert.equal(isRetrieved('https://a.test/new', set), true);
  assert.equal(isRetrieved('https://b.test/page', set), true);
  assert.equal(isRetrieved('https://invented.test/x', set), false);
  assert.equal(isRetrieved('javascript:alert(1)', set), false);
});

test('validatePlan keeps a sourced clue and a link to it, and drops the rest with reasons', () => {
  const raw = {
    verdict: ' Case  stands. ',
    new_items: [item(), item({ title: 'Invented', source_url: 'https://made-up.test/' }), item({ title: 'Bad tag', verification_tag: 'RUMOR' }), item({ title: 'Old clue', source_url: 'https://a.test/other' })],
    new_links: [{ from: 'e1', to: 0, label: 'cites' }, { from: 'e1', to: 'e2', label: 'dup' }, { from: 'e1', to: 'nope', label: 'x' }, { from: 'e1', to: 0, label: '' }],
  };
  const { plan, dropped } = validatePlan(raw, ctx(['https://a.test/new', 'https://a.test/other']));
  assert.equal(plan.verdict, 'Case stands.');
  assert.deepEqual(plan.newItems.map((i) => i.title), ['New clue']);
  assert.deepEqual(plan.newLinks, [{ from: 'e1', to: 'new:0', label: 'cites' }]);
  assert.ok(dropped.some((d) => /not returned by a search/.test(d)) && dropped.some((d) => /verification_tag/.test(d)) && dropped.some((d) => /duplicate/.test(d)));
});

test('validatePlan caps new clues and survives non-objects', () => {
  const many = Array.from({ length: 6 }, (_, i) => item({ title: 'Clue ' + i, source_url: 'https://a.test/' + i }));
  const { plan } = validatePlan({ verdict: 'v', new_items: many }, ctx(many.map((m) => m.source_url)));
  assert.equal(plan.newItems.length, 3);
  assert.equal(validatePlan(null, ctx([])).plan.newItems.length, 0);
  assert.equal(validatePlan({ new_items: 'x', new_links: 5 }, ctx([])).plan.verdict, '');
});

// ───────── chat-run mode ─────────
import { plansToSql } from '../scripts/lib/investigations-chat-sql.mjs';
test('chat mode: a validated plan becomes SQL; unsourced clues and unknown cases are refused', () => {
  const ctx = { cases: [{ id: 'C1', slug: 'case-one' }], items: [{ id: 'E1', investigation_id: 'C1', title: 'Old', source_url: null, coords_x: 0, coords_y: 0 }], links: [] };
  let n = 0;
  const { sql, report } = plansToSql([
    { slug: 'case-one', retrieved_urls: ['https://a.test/x'], verdict: "It's open.", new_items: [
      { title: 'Fresh clue', description: "d'q", item_type: 'note', verification_tag: 'DEV WORD', source_url: 'https://a.test/x' },
      { title: 'Invented', description: '', item_type: 'note', verification_tag: 'THEORY', source_url: 'https://nope.test/' }],
      new_links: [{ from: 'E1', to: 0, label: 'cites' }] },
    { slug: 'missing', verdict: 'v' },
  ], ctx, (spots) => ({ x: 400 * spots.length, y: 0 }), () => 'ID' + ++n);
  assert.match(sql, /insert into evidence_items.*'Hub Analyst Desk','agent'.*Fresh clue/s);
  assert.doesNotMatch(sql, /Invented/);
  assert.match(sql, /insert into board_links.*ID1.*cites/s);
  assert.match(sql, /update investigations set agent_verdict=\$vch\$It's open\.\$vch\$/);
  assert.equal(report[0].newItems, 1);
  assert.equal(report[1].error, 'unknown case slug');
});
