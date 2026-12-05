// Home page hero: the streams banner (Twitch | YouTube), added 2026-12-04 at the owner's request. One banner split in two halves, the
// visitor picks the platform. It sits under the walkthrough banner; nothing from Twitch or YouTube loads before the click.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderTsx } from './helpers/renderTsx.mjs';
import { org } from '../scripts/lib/seo.mjs';

const TWITCH = 'https://www.twitch.tv/vicecityhub';
// the channel, exactly as the owner gave it (2026-12-04)
const YOUTUBE = 'https://www.youtube.com/@VICECITY_HUB';
const PLAYLIST = 'https://www.youtube.com/playlist?list=PLChbuGXLVT8w';
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

const banner = () => renderTsx('src/components/home/StreamsBanner.tsx', {}, '', 'StreamsBanner');
const hero = () => renderTsx('src/components/home/HeroSection.tsx', { onOpenModal() {} }, '', 'HeroSection');

const openTags = (h, tag) => [...h.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>`, 'g'))].map((m) => m[0]);
const linkBoxes = (h) => [...h.matchAll(/<a\s[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);
// every address in the markup (the SVG namespace written by the icons is a name, not an address anything is fetched from)
const addressesIn = (h) => new Set((h.match(/https?:\/\/[^"'\s<)]+/g) || []).filter((u) => u !== SVG_NAMESPACE));
// what a screen reader reads: boxes hidden from it removed, tags removed, spaces folded
const spoken = (h) =>
  h.replace(/<span aria-hidden="true"[^>]*>[\s\S]*?<\/span>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('streams: one link per platform, Twitch on the left and YouTube on the right, each opens a new tab with rel noopener noreferrer', async () => {
  const links = openTags(await banner(), 'a');
  assert.equal(links.length, 2, 'two halves, nothing else is clickable');
  assert.ok(links[0].includes(`href="${TWITCH}"`), links[0]);
  assert.ok(links[1].includes(`href="${YOUTUBE}"`), links[1]);
  for (const a of links) assert.ok(a.includes('target="_blank"') && a.includes('rel="noopener noreferrer"'), a);
});

test('streams: the YouTube half goes to the channel (not to the playlist the banner above already has) and carries no tracking parameter', async () => {
  const h = await banner();
  assert.ok(!h.includes(PLAYLIST));
  assert.doesNotMatch(h, /[?&]si=/);
});

test('streams: each link is a named link (call to action, note, "opens a new tab") and nothing hides it from the keyboard or screen readers', async () => {
  const boxes = linkBoxes(await banner());
  assert.equal(boxes.length, 2);
  assert.equal(spoken(boxes[0]), 'Watch on Twitch Live chat, hot takes, zero filter. (opens Twitch in a new tab)');
  assert.equal(spoken(boxes[1]), 'Watch on YouTube Streams, uploads and the occasional rage-quit. (opens YouTube in a new tab)');
  for (const b of boxes) assert.doesNotMatch(b.match(/^<a\s[^>]*>/)[0], /aria-hidden|tabindex/);
});

test('streams: both logos are inline SVG glyphs hidden from screen readers; no image file, no iframe, no thumbnail', async () => {
  const h = await banner();
  assert.equal([...h.matchAll(/M11\.571 4\.714h1\.715/g)].length, 1, 'the Twitch glyph, once');
  assert.equal([...h.matchAll(/M23\.498 6\.186/g)].length, 1, 'the YouTube glyph, once');
  const svgs = openTags(h, 'svg');
  assert.equal(svgs.length, 4, 'two logos and two arrows');
  for (const s of svgs) assert.match(s, /aria-hidden="true"/, s);
  assert.doesNotMatch(h, /<img|<iframe|<video|<picture|ytimg|youtube\.com\/embed|youtube-nocookie|\.(jpe?g|png|webp|avif|gif)\b/i);
});

test('streams: loads nothing from third parties, the only addresses in the markup are the two channel links (opened on click)', async () => {
  assert.deepEqual([...addressesIn(await banner())].sort(), [TWITCH, YOUTUBE].sort());
});

test('streams: a named region with a heading, and no fake "on air" status (a static page cannot know)', async () => {
  const h = await banner();
  assert.match(h, /<section aria-label="Vice City Hub streams: Twitch or YouTube"/);
  assert.match(h, /<h2[^>]*>GTA VI Streams: <span[^>]*>Pick Your Platform<\/span><\/h2>/);
  assert.doesNotMatch(h, /live now|on air|online now|streaming now|\bis live\b|animate-pulse|animate-ping/i);
});

test('streams: side by side from md up, stacked on a phone with equal rows; the "or" chip is decorative and click-through', async () => {
  const h = await banner();
  assert.match(h, /class="relative grid auto-rows-fr grid-cols-1 md:grid-cols-2"/);
  assert.match(h, /<span aria-hidden="true" class="pointer-events-none [^"]*">or<\/span>/, 'hidden from assistive tech, never in the way of a click');
  // the seam between the halves: a line on top when stacked, on the left when side by side
  assert.match(openTags(h, 'a')[1], /border-t border-white\/10 md:border-l md:border-t-0/);
});

test('streams: the movement (logo zoom, arrow nudge, color fade) stops under reduced motion', async () => {
  for (const b of linkBoxes(await banner())) {
    assert.match(b, /motion-reduce:transition-none/);
    assert.match(b, /motion-reduce:group-hover:scale-100/);
    assert.match(b, /motion-reduce:group-hover:transform-none/);
  }
});

test('streams: keyboard focus is drawn inside the half (an outline outside would be clipped by the rounded card)', async () => {
  for (const a of openTags(await banner(), 'a')) {
    assert.match(a, /focus-visible:outline-offset-\[-4px\]/);
    assert.match(a, /focus-visible:outline-neonCyan/);
  }
});

test('hero: headline, walkthrough, Twitch, YouTube, then the buttons; one streams banner, one link per platform', async () => {
  const h = await hero();
  const at = (s) => h.indexOf(s);
  assert.ok(at('<h1') > -1 && at('<h1') < at(PLAYLIST), 'walkthrough comes after the headline');
  assert.ok(at(PLAYLIST) < at(TWITCH) && at(TWITCH) < at(YOUTUBE), 'the streams banner sits under the walkthrough');
  assert.ok(at(YOUTUBE) < at('Explore Hub') && at('Explore Hub') < at('Become a Member'), 'buttons stay last');
  assert.equal(h.split(`href="${TWITCH}"`).length - 1, 1);
  assert.equal(h.split(`href="${YOUTUBE}"`).length - 1, 1);
  assert.equal([...h.matchAll(/<section aria-label="Vice City Hub streams/g)].length, 1);
});

test('seo: the Organization JSON-LD of every static page lists the YouTube channel and Twitch next to X, Instagram and Ko-fi', () => {
  const links = org().sameAs;
  assert.ok(links.includes(YOUTUBE));
  assert.ok(links.includes(TWITCH));
  assert.ok(links.includes('https://x.com/vicecity_hub'));
  assert.equal(new Set(links).size, links.length, 'no duplicates');
  for (const u of links) assert.match(u, /^https:\/\//);
});
