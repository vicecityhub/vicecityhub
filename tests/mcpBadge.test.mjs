// The mcprush.com badge of the MCP server (owner's request, 2026-12-02), and the "N tools" statements in the docs,
// which must say what supabase/functions/agent-api/mcp.ts really serves (the README said 17 and the listings text 19 while the code had 25).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderTsx } from './helpers/renderTsx.mjs';

const LISTING = 'https://mcprush.com/to/vice-city-hub-mcp?ref=badge';
const IMAGE = 'https://mcprush.com/badge/vice-city-hub-mcp/card.svg';
// exactly the code mcprush gave the owner
const OWNER_CODE = `<a href="${LISTING}"><img width="380" height="200" src="${IMAGE}" alt="Vice City Hub MCP server" /></a>`;

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const badge = () => renderTsx('src/components/agents/McpDirectoryBadge.tsx', {}, '', 'McpDirectoryBadge');
const openTags = (h, tag) => [...h.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>`, 'g'))].map((m) => m[0]);
const toolNames = () => [...read('supabase/functions/agent-api/mcp.ts').matchAll(/\{\s*name:\s*"([a-z_]+)",\s*title:/g)].map((m) => m[1]);

test('readme: carries the owner\'s badge code exactly, once, above the feature table', () => {
  const readme = read('README.md');
  assert.equal(readme.split(OWNER_CODE).length - 1, 1);
  assert.ok(readme.indexOf(OWNER_CODE) < readme.indexOf('## What v12 adds'));
});

test('badge: the link and the image are exactly the addresses mcprush gave, the link opens a new tab with noopener noreferrer', async () => {
  const h = await badge();
  const [a] = openTags(h, 'a');
  assert.equal(openTags(h, 'a').length, 1);
  assert.ok(a.includes(`href="${LISTING}"`), a);
  assert.ok(a.includes('target="_blank"') && a.includes('rel="noopener noreferrer"'), a);
  const [img] = openTags(h, 'img');
  assert.equal(openTags(h, 'img').length, 1);
  assert.ok(img.includes(`src="${IMAGE}"`), img);
  assert.ok(img.includes('alt="Vice City Hub MCP server"'), 'the alt text of the owner\'s code');
});

test('badge: asks mcprush.com for the card as little as possible: lazy, no referrer, size written in so the page does not jump', async () => {
  const [img] = openTags(await badge(), 'img');
  assert.match(img, /loading="lazy"/);
  assert.match(img, /decoding="async"/);
  assert.match(img, /referrerPolicy="no-referrer"/i);
  assert.match(img, /width="380"/);
  assert.match(img, /height="200"/);
});

test('badge: the only third-party address is mcprush.com, and the caption says where the card comes from', async () => {
  const h = await badge();
  const hosts = new Set((h.match(/https?:\/\/[^"'\s<)]+/g) || []).map((u) => new URL(u).hostname));
  assert.deepEqual([...hosts], ['mcprush.com']);
  const caption = h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(caption, /listed on mcprush\.com/i);
  assert.match(caption, /loads live from their site, shortly before you scroll/i);
});

test('agents page: the badge sits once inside the connect panel, after the discovery links', () => {
  const page = read('src/pages/Agents.tsx');
  assert.match(page, /import \{ McpDirectoryBadge \} from '\.\.\/components\/agents\/McpDirectoryBadge';/);
  assert.equal(page.split('<McpDirectoryBadge />').length - 1, 1);
  const connect = page.slice(page.indexOf('function ConnectPanel()'), page.indexOf('function MandateConsole()'));
  assert.ok(connect.includes('<McpDirectoryBadge />'), 'it is in ConnectPanel');
  assert.ok(connect.indexOf('Static data feeds') < connect.indexOf('<McpDirectoryBadge />'), 'after the links grid');
});

test('tools: mcp.ts really serves a list of unique tools (the number the docs must repeat)', () => {
  const names = toolNames();
  assert.ok(names.length >= 25, `found ${names.length}`);
  assert.equal(new Set(names).size, names.length, 'no tool listed twice');
});

test('docs: the README and the listings text say the number of tools mcp.ts really has', () => {
  const n = toolNames().length;
  assert.match(read('README.md'), new RegExp(`\\| MCP server \\| ${n} tools\\b`), `README should say ${n} tools`);
  assert.match(read('docs/MCP-LISTINGS.md'), new RegExp(`\\b${n} MCP tools\\b`), `MCP-LISTINGS should say ${n} MCP tools`);
  assert.doesNotMatch(read('README.md'), /\b(17|19) tools\b/);
  assert.doesNotMatch(read('docs/MCP-LISTINGS.md'), /\b(17|19) MCP tools\b/);
});
