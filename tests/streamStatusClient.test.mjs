// The browser half of the LIVE badges: how the home page reads the stream-status answer, and how quietly it asks.
// The rule: a tag needs an exact `live: true` that the server says is fresh. Everything else is "no tag".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readStreamStatus, OFF_AIR, MAX_AGE_SEC, POLL_MS, STREAM_STATUS_URL } from '../src/lib/streamStatus.ts';
import { STALE_MS } from '../supabase/functions/stream-status/status.ts';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const platform = (over = {}) => ({ configured: true, live: true, ageSec: 3, error: null, ...over });
const reply = (twitch, youtube) => ({ v: 1, checkedAt: '2026-12-06T10:00:00.000Z', twitch, youtube });

test('reading: a fresh "live: true" lights exactly that platform', () => {
  assert.deepEqual(readStreamStatus(reply(platform(), platform({ live: false }))), { twitch: true, youtube: false });
  assert.deepEqual(readStreamStatus(reply(platform({ live: false }), platform())), { twitch: false, youtube: true });
  assert.deepEqual(readStreamStatus(reply(platform(), platform())), { twitch: true, youtube: true });
  assert.deepEqual(readStreamStatus(reply(platform({ ageSec: 0 }), platform({ ageSec: MAX_AGE_SEC }))), { twitch: true, youtube: true }, 'both ends of the freshness window');
});

test('reading: off air, unknown, errors and keys not set all mean no tag', () => {
  const none = readStreamStatus(reply(platform({ live: false }), platform({ live: null, ageSec: null, error: 'quota' })));
  assert.deepEqual(none, { twitch: false, youtube: false });
  assert.equal(none, OFF_AIR, 'the shared "nobody is live" object, so React does not re-render for nothing');
  assert.equal(readStreamStatus(reply({ configured: false, live: null, ageSec: null, error: 'not_configured' }, { configured: false, live: null, ageSec: null, error: 'not_configured' })), OFF_AIR);
});

test('reading: strict about the shape; a wrong type, a missing or odd age, or an old answer is never "live"', () => {
  const live = (over) => readStreamStatus(reply(platform(over), platform({ live: false }))).twitch;
  assert.equal(live({}), true, 'control');
  for (const over of [
    { live: 'true' }, { live: 1 }, { live: 'yes' }, { live: undefined },
    { ageSec: undefined }, { ageSec: null }, { ageSec: '3' }, { ageSec: -1 }, { ageSec: NaN }, { ageSec: Infinity },
    { ageSec: MAX_AGE_SEC + 1 }, { ageSec: 99999 },
  ]) assert.equal(live(over), false, JSON.stringify(over));
});

test('reading: junk replies (null, text, lists, other versions, no platforms) never light a tag', () => {
  for (const body of [null, undefined, 'live', 7, true, [], [platform()], {}, { v: 2, twitch: platform(), youtube: platform() }, { twitch: platform(), youtube: platform() }, { v: 1 }, { v: 1, twitch: 'live', youtube: [] }]) {
    assert.equal(readStreamStatus(body), OFF_AIR, JSON.stringify(body));
  }
});

test('reading: the answer of the real server code, run for real, is understood (the two halves agree on the shape)', async () => {
  const { createStreamStatus } = await import('../supabase/functions/stream-status/status.ts');
  const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  const svc = createStreamStatus({
    env: () => ({ TWITCH_CLIENT_ID: 'id', TWITCH_CLIENT_SECRET: 'pw', YOUTUBE_API_KEY: 'key' }),
    now: () => Date.parse('2026-12-06T10:00:00Z'),
    fetch: async (url) => {
      const u = new URL(url);
      if (u.host === 'id.twitch.tv') return json({ access_token: 't', expires_in: 5000000 });
      if (u.host === 'api.twitch.tv') return json({ data: [{ user_login: 'vicecityhub', type: 'live' }] });
      if (u.pathname.endsWith('/channels')) return json({ items: [{ contentDetails: { relatedPlaylists: { uploads: 'UUfakefakefakefake01' } } }] });
      if (u.pathname.endsWith('/playlistItems')) return json({ items: [{ contentDetails: { videoId: 'vid00000001' } }] });
      return json({ items: [{ id: 'vid00000001', snippet: { liveBroadcastContent: 'none' }, liveStreamingDetails: {} }] });
    },
  });
  const body = JSON.parse(JSON.stringify(await svc.get())); // as it travels
  assert.deepEqual(readStreamStatus(body), { twitch: true, youtube: false });
});

test('limits: the browser and the server agree on how old a confirmation may be, and the page does not ask too often', () => {
  assert.equal(MAX_AGE_SEC * 1000, STALE_MS, 'the server stops saying "live" at the same age at which the page stops believing it');
  assert.ok(POLL_MS >= 120_000, 'one question every two minutes at most, per open home page');
});

test('address: the page asks the stream-status function of the project, the same project as the other functions', () => {
  const base = read('src/lib/SupabaseClient.ts').match(/SUPABASE_URL = '([^']+)'/)[1];
  assert.equal(STREAM_STATUS_URL, `${base}/functions/v1/stream-status`);
});

test('hook: asks when the browser is idle, only while the tab is visible, with no cookies, no referrer, and stops when the page goes', () => {
  const hook = read('src/components/home/useStreamStatus.ts');
  assert.match(hook, /requestIdleCallback/, 'the first question waits for an idle moment');
  assert.match(hook, /document\.visibilityState === 'visible'/);
  assert.match(hook, /credentials: 'omit'/);
  assert.match(hook, /referrerPolicy: 'no-referrer'/);
  assert.match(hook, /AbortController/);
  assert.match(hook, /ctl\?\.abort\(\)/);
  assert.match(hook, /clearTimeout\(timer\)/);
  assert.match(hook, /removeEventListener\('visibilitychange'/);
  assert.match(hook, /removeEventListener\('pageshow'/);
  assert.match(hook, /if \(e\.persisted\) wake\(\)/, 'pageshow only counts when the page comes back from the back/forward cache, not on every load');
  assert.match(hook, /POLL_MS/);
  assert.doesNotMatch(hook, /localStorage|sessionStorage|document\.cookie|indexedDB|navigator\.sendBeacon/);
});

test('hook: a failed or odd answer takes the tag away instead of leaving an old one on screen', () => {
  const hook = read('src/components/home/useStreamStatus.ts');
  assert.match(hook, /let next = OFF_AIR;/);
  assert.match(hook, /if \(res\.ok\) \{[\s\S]*?next = readStreamStatus\(await res\.json\(\)\);/);
  assert.match(hook, /show\(next\)/);
  assert.match(hook, /age > MAX_AGE_SEC \* 1000\) show\(OFF_AIR\)/, 'back from a long sleep: the old answer is dropped at once');
});

test('wiring: the home page banner is the one that asks; the view itself stays free of effects, so it renders the same on the server', () => {
  const banner = read('src/components/home/StreamsBanner.tsx');
  assert.match(banner, /export function StreamsBanner\(\) \{\s*const onAir = useStreamStatus\(\);\s*return <StreamsBannerView onAir=\{onAir\} \/>;/);
  const view = banner.slice(banner.indexOf('export function StreamsBannerView'));
  assert.doesNotMatch(view, /useEffect|useState|fetch\(/);
  assert.match(read('src/components/home/HeroSection.tsx'), /<StreamsBanner \/>/);
});
