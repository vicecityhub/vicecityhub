// The "is the channel on air" function behind the LIVE badges (supabase/functions/stream-status): Twitch Helix + YouTube Data API v3,
// asked from the server. Pure module, the network is scripted. The rule under test: "live" is said only on a fresh confirmation;
// everything else is null, never true, and no key or vendor message ever reaches a reply.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createStreamStatus, handleRequest, TWITCH_LOGIN, YOUTUBE_HANDLE,
  TWITCH_TTL_MS, YOUTUBE_TTL_MS, STALE_MS, RETRY_MS, QUOTA_BACKOFF_MS, AUTH_BACKOFF_MS,
} from '../supabase/functions/stream-status/status.ts';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// Obviously fake values, distinctive enough to prove they never leak into a reply.
const ENV = { TWITCH_CLIENT_ID: 'tw-id-FAKE-0001', TWITCH_CLIENT_SECRET: 'tw-pass-FAKE-0002', YOUTUBE_API_KEY: 'yt-key-FAKE-0003' };
const TOKEN = 'tw-token-FAKE-0004';
const UPLOADS = 'UUfakefakefakefakefake01';
const CHANNEL = { items: [{ id: 'UCfakefakefakefakefake01', contentDetails: { relatedPlaylists: { uploads: UPLOADS } } }] };
const PLAYLIST = { items: [{ contentDetails: { videoId: 'vid00000001' } }, { contentDetails: { videoId: 'vid00000002' } }, { contentDetails: { videoId: 'vid00000002' } }] };
const vid = (id, kind, details = {}) => ({ id, snippet: { liveBroadcastContent: kind }, liveStreamingDetails: { actualStartTime: '2026-12-05T19:00:00Z', ...details } });
const OFF = { items: [vid('vid00000001', 'none', { actualEndTime: '2026-12-04T22:00:00Z' }), vid('vid00000002', 'none')] };
const googleError = (status, reason, detail) => json({ error: { code: status, message: 'vendor text that must never be forwarded', errors: [{ reason, domain: 'x' }], status: 'PERMISSION_DENIED', details: detail ? [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: detail }] : [] } }, status);

/** A scripted internet. Every route is a function so each call gets a fresh Response. Change w.twitch / w.yt in a test to change the weather. */
function world(over = {}) {
  const w = {
    now: Date.parse('2026-12-05T20:00:00Z'),
    env: { ...ENV },
    calls: [],
    twitch: {
      token: () => json({ access_token: TOKEN, expires_in: 5_000_000, token_type: 'bearer' }),
      streams: () => json({ data: [] }),
    },
    yt: { channels: () => json(CHANNEL), playlistItems: () => json(PLAYLIST), videos: () => json(OFF) },
    ...over,
  };
  w.fetch = async (url, init = {}) => {
    const u = new URL(url);
    w.calls.push({ url: String(url), u, init });
    if (u.host === 'id.twitch.tv') return w.twitch.token(u, init);
    if (u.host === 'api.twitch.tv') return w.twitch.streams(u, init);
    if (u.host === 'www.googleapis.com') {
      const route = u.pathname.replace('/youtube/v3/', '');
      if (!w.yt[route]) throw new Error(`unexpected YouTube route ${route}`);
      return w.yt[route](u, init);
    }
    throw new Error(`unexpected host ${u.host}`);
  };
  w.svc = createStreamStatus({ env: () => w.env, fetch: w.fetch, now: () => w.now, timeoutMs: 40 });
  w.hits = (host) => w.calls.filter((c) => c.u.host === host).length;
  return w;
}
const live = (...vids) => ({ items: vids });
const twitchLive = (login = TWITCH_LOGIN) => json({ data: [{ id: '1', user_login: login, type: 'live', title: 'Crashing again', viewer_count: 7 }] });

/* ------------------------------------------------ not configured ------------------------------------------------ */

test('no keys: nothing is asked, nothing is claimed', async () => {
  const w = world({ env: {} });
  const s = await w.svc.get();
  assert.equal(w.calls.length, 0);
  assert.deepEqual(s.twitch, { configured: false, live: null, ageSec: null, error: 'not_configured' });
  assert.deepEqual(s.youtube, { configured: false, live: null, ageSec: null, error: 'not_configured' });
  assert.equal(s.v, 1);
  assert.equal(s.checkedAt, new Date(w.now).toISOString());
});

test('half a Twitch pair is not a pair; each platform is configured on its own', async () => {
  const w = world({ env: { TWITCH_CLIENT_ID: ENV.TWITCH_CLIENT_ID, YOUTUBE_API_KEY: ENV.YOUTUBE_API_KEY } });
  const s = await w.svc.get();
  assert.equal(s.twitch.configured, false);
  assert.equal(s.youtube.configured, true);
  assert.equal(w.hits('id.twitch.tv') + w.hits('api.twitch.tv'), 0);
});

test('the keys are read on every call: a secret added later is picked up without a restart', async () => {
  const w = world({ env: {} });
  assert.equal((await w.svc.get()).twitch.configured, false);
  w.env = { ...ENV };
  w.now += 1000;
  const s = await w.svc.get();
  assert.equal(s.twitch.configured, true);
  assert.equal(s.twitch.live, false);
});

test('secrets pasted with a newline or quotes around them still work, and are sent clean', async () => {
  const w = world({ env: { TWITCH_CLIENT_ID: `"${ENV.TWITCH_CLIENT_ID}"\n`, TWITCH_CLIENT_SECRET: ` ${ENV.TWITCH_CLIENT_SECRET} `, YOUTUBE_API_KEY: `'${ENV.YOUTUBE_API_KEY}'` } });
  await w.svc.get();
  const body = new URLSearchParams(w.calls.find((c) => c.u.host === 'id.twitch.tv').init.body);
  assert.equal(body.get('client_id'), ENV.TWITCH_CLIENT_ID);
  assert.equal(body.get('client_secret'), ENV.TWITCH_CLIENT_SECRET);
  assert.equal(w.calls.find((c) => c.u.host === 'www.googleapis.com').u.searchParams.get('key'), ENV.YOUTUBE_API_KEY);
});

/* ------------------------------------------------ Twitch ------------------------------------------------ */

test('twitch: asks for an app token, then for the stream of the channel the banner links to', async () => {
  const w = world();
  w.twitch.streams = () => twitchLive();
  const s = await w.svc.get();
  const [tok, helix] = w.calls.filter((c) => c.u.host.endsWith('twitch.tv'));
  assert.equal(tok.url, 'https://id.twitch.tv/oauth2/token');
  assert.equal(tok.init.method, 'POST');
  assert.equal(tok.init.headers['Content-Type'], 'application/x-www-form-urlencoded');
  const form = new URLSearchParams(tok.init.body);
  assert.deepEqual([...form.keys()].sort(), ['client_id', 'client_secret', 'grant_type']);
  assert.equal(form.get('grant_type'), 'client_credentials');
  assert.equal(helix.url, 'https://api.twitch.tv/helix/streams?user_login=vicecityhub');
  assert.equal(helix.init.headers['Client-Id'], ENV.TWITCH_CLIENT_ID);
  assert.equal(helix.init.headers.Authorization, `Bearer ${TOKEN}`);
  assert.deepEqual(s.twitch, { configured: true, live: true, ageSec: 0, error: null });
});

test('twitch: an empty list is "off air"; a stream of another login, or one that is not type "live", is not ours', async () => {
  const w = world();
  assert.equal((await w.svc.get()).twitch.live, false);
  for (const data of [[{ user_login: 'someoneelse', type: 'live' }], [{ user_login: TWITCH_LOGIN, type: '' }], [null], [{}]]) {
    w.now += TWITCH_TTL_MS + 1;
    w.twitch.streams = () => json({ data });
    assert.equal((await w.svc.get()).twitch.live, false, JSON.stringify(data));
  }
  w.now += TWITCH_TTL_MS + 1;
  w.twitch.streams = () => twitchLive('VICECITYHUB');
  assert.equal((await w.svc.get()).twitch.live, true, 'login case does not matter');
});

test('twitch: the token is kept and reused, and renewed when under five minutes are left', async () => {
  const w = world();
  await w.svc.get();
  w.now += TWITCH_TTL_MS + 1;
  await w.svc.get();
  assert.equal(w.hits('id.twitch.tv'), 1, 'one token for two checks');
  assert.equal(w.hits('api.twitch.tv'), 2);

  const short = world();
  short.twitch.token = () => json({ access_token: TOKEN, expires_in: 900 });
  await short.svc.get();
  short.now += 9 * 60_000; // six minutes of life left: keep
  await short.svc.get();
  assert.equal(short.hits('id.twitch.tv'), 1);
  short.now += 2 * 60_000; // four minutes left: renew
  await short.svc.get();
  assert.equal(short.hits('id.twitch.tv'), 2);
});

test('twitch: a 401 means one fresh token and one more try; a second 401 is an auth failure', async () => {
  const w = world();
  let n = 0;
  w.twitch.token = () => json({ access_token: `tok-${++n}`, expires_in: 5_000_000 });
  w.twitch.streams = (u, init) => (init.headers.Authorization === 'Bearer tok-2' ? twitchLive() : json({ status: 401, message: 'Invalid OAuth token' }, 401));
  const s = await w.svc.get();
  assert.equal(w.hits('id.twitch.tv'), 2);
  assert.equal(s.twitch.live, true);

  const bad = world();
  bad.twitch.streams = () => json({}, 401);
  const b = await bad.svc.get();
  assert.equal(bad.hits('id.twitch.tv'), 2, 'one retry, not a loop');
  assert.equal(b.twitch.live, null);
  assert.equal(b.twitch.error, 'auth_failed');
});

test('twitch: a refused client id or secret is "auth_failed", and a wrong secret is not hammered', async () => {
  const w = world();
  w.twitch.token = () => json({ status: 400, message: 'invalid client' }, 400);
  let s = await w.svc.get();
  assert.deepEqual(s.twitch, { configured: true, live: null, ageSec: null, error: 'auth_failed' });
  const twitchCalls = () => w.hits('id.twitch.tv') + w.hits('api.twitch.tv');
  const before = twitchCalls();
  w.now += AUTH_BACKOFF_MS - 1000;
  await w.svc.get();
  assert.equal(twitchCalls(), before, 'quiet during the back-off');
  w.now += 2000;
  w.twitch.token = () => json({ access_token: TOKEN, expires_in: 5_000_000 });
  s = await w.svc.get();
  assert.equal(s.twitch.live, false, 'asks again once the back-off is over, and the fixed secret works');
  assert.equal(s.twitch.error, null);
});

test('twitch: server errors, garbage and a network failure give codes, not guesses', async () => {
  const cases = [
    [() => json({}, 500), 'upstream'],
    [() => json({}, 429), 'upstream'],
    [() => json({ data: 'nope' }), 'bad_response'],
    [() => new Response('<html>oops</html>', { status: 200 }), 'bad_response'],
    [() => { throw new Error(`connect failed ${ENV.YOUTUBE_API_KEY} ${TOKEN}`); }, 'upstream'],
  ];
  for (const [streams, code] of cases) {
    const w = world();
    w.twitch.streams = streams;
    const s = await w.svc.get();
    assert.equal(s.twitch.live, null, code);
    assert.equal(s.twitch.error, code);
    assert.doesNotMatch(JSON.stringify(s), /FAKE/, 'no key, token or vendor text in the reply');
  }
});

test('twitch: a call that hangs is cut off and reported as a timeout', async () => {
  const w = world();
  w.twitch.token = (u, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
  const s = await w.svc.get();
  assert.equal(s.twitch.error, 'timeout');
  assert.equal(s.twitch.live, null);
  assert.equal(s.youtube.live, false, 'and YouTube is not held back by it');
});

/* ------------------------------------------------ YouTube ------------------------------------------------ */

test('youtube: handle -> uploads playlist -> the newest videos; search.list is never used', async () => {
  const w = world();
  const s = await w.svc.get();
  assert.equal(s.youtube.checked, 2, 'it says how many videos it actually looked at (the repeated id counts once)');
  assert.ok(!('checked' in s.twitch), 'a number that only makes sense for YouTube is not shown for Twitch');
  const yt = w.calls.filter((c) => c.u.host === 'www.googleapis.com');
  assert.deepEqual(yt.map((c) => c.u.pathname), ['/youtube/v3/channels', '/youtube/v3/playlistItems', '/youtube/v3/videos']);
  assert.equal(yt[0].u.searchParams.get('forHandle'), YOUTUBE_HANDLE);
  assert.equal(yt[0].u.searchParams.get('part'), 'contentDetails');
  assert.equal(yt[1].u.searchParams.get('playlistId'), UPLOADS, 'the id comes from the channel, it is not guessed');
  assert.equal(yt[1].u.searchParams.get('maxResults'), '25', 'the newest 25 uploads cost the same single unit as 10');
  assert.equal(yt[2].u.searchParams.get('id'), 'vid00000001,vid00000002', 'one videos call for all, a repeated id once');
  assert.equal(yt[2].u.searchParams.get('part'), 'snippet,liveStreamingDetails');
  for (const c of yt) assert.equal(c.u.searchParams.get('key'), ENV.YOUTUBE_API_KEY);
  assert.ok(!w.calls.some((c) => /search/.test(c.u.pathname)), 'search.list is capped at 100 calls a day');
});

test('youtube: only an ongoing broadcast counts; upcoming, finished and ordinary videos do not', async () => {
  const cases = [
    [[vid('vid00000001', 'live')], true],
    [[vid('vid00000001', 'none'), vid('vid00000002', 'live')], true],
    [[vid('vid00000001', 'upcoming', { actualStartTime: undefined })], false],
    [[vid('vid00000001', 'none'), vid('vid00000002', 'none')], false],
    [[vid('vid00000001', 'live', { actualEndTime: '2026-12-05T19:30:00Z' })], false],
    [[], false],
  ];
  for (const [items, expected] of cases) {
    const w = world();
    w.yt.videos = () => json({ items });
    const s = await w.svc.get();
    assert.equal(s.youtube.live, expected, JSON.stringify(items));
    assert.equal(s.youtube.error, null);
  }
});

test('youtube: no uploads at all is "off air" and costs one call fewer', async () => {
  const w = world();
  w.yt.playlistItems = () => json({ items: [] });
  const s = await w.svc.get();
  assert.equal(s.youtube.live, false);
  assert.equal(s.youtube.checked, 0, 'and it admits it looked at nothing');
  assert.equal(w.calls.filter((c) => c.u.pathname.endsWith('/videos')).length, 0);
});

test('youtube: the channel is looked up once; each later check costs two calls', async () => {
  const w = world();
  await w.svc.get();
  w.now += YOUTUBE_TTL_MS + 1;
  await w.svc.get();
  const paths = w.calls.filter((c) => c.u.host === 'www.googleapis.com').map((c) => c.u.pathname.split('/').pop());
  assert.deepEqual(paths, ['channels', 'playlistItems', 'videos', 'playlistItems', 'videos']);
});

test('youtube: an unknown handle or a malformed playlist id is reported, not guessed around', async () => {
  const none = world();
  none.yt.channels = () => json({ pageInfo: { totalResults: 0 } });
  assert.equal((await none.svc.get()).youtube.error, 'channel_not_found');
  const odd = world();
  odd.yt.channels = () => json({ items: [{ contentDetails: { relatedPlaylists: { uploads: 'bad id/with?junk' } } }] });
  assert.equal((await odd.svc.get()).youtube.error, 'bad_response');
});

test('youtube: Google error bodies become one of our codes, and the vendor text is dropped', async () => {
  const cases = [
    [() => googleError(403, 'quotaExceeded'), 'quota'],
    [() => googleError(403, 'forbidden', 'API_KEY_HTTP_REFERRER_BLOCKED'), 'key_restricted'],
    [() => googleError(403, 'forbidden', 'API_KEY_SERVICE_BLOCKED'), 'key_restricted'],
    [() => googleError(403, 'accessNotConfigured', 'SERVICE_DISABLED'), 'api_disabled'],
    [() => googleError(400, 'badRequest', 'API_KEY_INVALID'), 'auth_failed'],
    [() => googleError(403, 'forbidden'), 'auth_failed'],
    [() => json({}, 500), 'upstream'],
    [() => new Response('<html>bad gateway</html>', { status: 502 }), 'upstream'],
    [() => json([]), 'bad_response'],
  ];
  for (const [channels, code] of cases) {
    const w = world();
    w.yt.channels = channels;
    const s = await w.svc.get();
    assert.equal(s.youtube.error, code, code);
    assert.equal(s.youtube.live, null);
    assert.doesNotMatch(JSON.stringify(s), /vendor text|FAKE/);
  }
});

test('youtube: when the daily quota runs out it leaves YouTube alone for half an hour, then tries again', async () => {
  const w = world();
  const t0 = w.now;
  const ytCalls = () => w.calls.filter((c) => c.u.host === 'www.googleapis.com').length;
  w.yt.playlistItems = () => googleError(403, 'quotaExceeded');
  assert.equal((await w.svc.get()).youtube.error, 'quota');
  assert.equal(ytCalls(), 2, 'the channel lookup, then the one refused call');
  for (const minutes of [1, 10, 29]) {
    w.now = t0 + minutes * 60_000;
    const s = await w.svc.get();
    assert.equal(s.youtube.live, null, 'unknown, not "off air"');
  }
  assert.equal(ytCalls(), 2, 'silence for the whole back-off');
  w.now = t0 + QUOTA_BACKOFF_MS + 1000;
  w.yt.playlistItems = () => json(PLAYLIST);
  const s = await w.svc.get();
  assert.equal(s.youtube.live, false);
  assert.equal(s.youtube.error, null);
  assert.equal(ytCalls(), 4, 'the playlist and the videos; the channel is remembered');
});

/* ------------------------------------------------ caching, staleness, isolation ------------------------------------------------ */

test('an answer is reused until it is older than its TTL, then asked again', async () => {
  const w = world();
  await w.svc.get();
  const first = w.calls.length;
  w.now += TWITCH_TTL_MS - 1000;
  await w.svc.get();
  assert.equal(w.calls.length, first, 'inside both TTLs: nothing is asked');
  w.now += 2000; // past Twitch (45 s) but inside YouTube (90 s)
  await w.svc.get();
  assert.equal(w.hits('api.twitch.tv'), 2);
  assert.equal(w.calls.filter((c) => c.u.host === 'www.googleapis.com').length, 3, 'YouTube still cached');
  w.now += YOUTUBE_TTL_MS;
  await w.svc.get();
  assert.equal(w.calls.filter((c) => c.u.host === 'www.googleapis.com').length, 5);
});

test('two visitors at the same moment share one question', async () => {
  const w = world();
  w.twitch.streams = () => twitchLive();
  const [a, b] = await Promise.all([w.svc.get(), w.svc.get()]);
  assert.equal(w.hits('id.twitch.tv'), 1);
  assert.equal(w.hits('api.twitch.tv'), 1);
  assert.equal(w.calls.filter((c) => c.u.host === 'www.googleapis.com').length, 3);
  assert.deepEqual(a, b);
  assert.equal(a.twitch.live, true);
});

test('when a refresh fails, the last confirmation is still shown, with its age, until it gets too old; then null', async () => {
  const w = world();
  w.twitch.streams = () => twitchLive();
  assert.equal((await w.svc.get()).twitch.live, true);
  w.twitch.streams = () => json({}, 500);
  w.now += 60_000;
  let s = await w.svc.get();
  assert.deepEqual(s.twitch, { configured: true, live: true, ageSec: 60, error: 'upstream' });
  w.now += STALE_MS; // the last confirmation is now older than STALE_MS
  s = await w.svc.get();
  assert.deepEqual(s.twitch, { configured: true, live: null, ageSec: null, error: 'upstream' });
});

test('after a failed attempt it waits before trying again; in the meantime the page is not made slower', async () => {
  const w = world();
  w.twitch.streams = () => json({}, 500);
  await w.svc.get();
  const n = w.hits('api.twitch.tv');
  w.now += RETRY_MS - 1000;
  await w.svc.get();
  assert.equal(w.hits('api.twitch.tv'), n);
  w.now += 2000;
  await w.svc.get();
  assert.equal(w.hits('api.twitch.tv'), n + 1);
});

test('one platform failing never hides the other', async () => {
  const w = world();
  w.twitch.streams = () => json({}, 500);
  w.yt.videos = () => json({ items: [vid('vid00000001', 'live')] });
  const s = await w.svc.get();
  assert.equal(s.twitch.live, null);
  assert.equal(s.youtube.live, true);
  assert.equal(s.youtube.error, null);
});

test('a reply carries codes and numbers only: no key, no token, no vendor sentence, whatever went wrong', async () => {
  const w = world();
  w.twitch.token = () => json({ message: `invalid client ${ENV.TWITCH_CLIENT_SECRET}` }, 400);
  w.yt.channels = () => { throw new Error(`GET https://www.googleapis.com/youtube/v3/channels?key=${ENV.YOUTUBE_API_KEY} failed`); };
  const s = JSON.stringify(await w.svc.get());
  assert.doesNotMatch(s, /FAKE|googleapis|invalid client|key=/);
});

/* ------------------------------------------------ HTTP face ------------------------------------------------ */

test('http: GET answers JSON for any origin and may be reused by the browser for half a minute', async () => {
  const w = world();
  const res = await handleRequest(new Request('https://x.test/stream-status'), w.svc);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^application\/json/);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal(res.headers.get('cache-control'), 'public, max-age=30');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  const body = await res.json();
  assert.equal(body.v, 1);
  assert.ok(body.twitch && body.youtube);
});

test('http: preflight is 204, HEAD has headers and no body, anything that writes is 405', async () => {
  const w = world();
  const pre = await handleRequest(new Request('https://x.test/', { method: 'OPTIONS' }), w.svc);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), '*');
  const head = await handleRequest(new Request('https://x.test/', { method: 'HEAD' }), w.svc);
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const r = await handleRequest(new Request('https://x.test/', { method, body: '{}' }), w.svc);
    assert.equal(r.status, 405, method);
    assert.match(r.headers.get('allow'), /GET/);
  }
});

test('http: if the service itself breaks, the visitor gets a plain 500 that says nothing, and it is not cached', async () => {
  const res = await handleRequest(new Request('https://x.test/'), { get: async () => { throw new Error(`boom ${ENV.YOUTUBE_API_KEY}`); } });
  assert.equal(res.status, 500);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  const text = await res.text();
  assert.doesNotMatch(text, /FAKE|boom/);
});

/* ------------------------------------------------ the repository ------------------------------------------------ */

test('source: the function reads exactly the three secrets by name, holds no key-looking literal and logs nothing', () => {
  const index = read('supabase/functions/stream-status/index.ts');
  const status = read('supabase/functions/stream-status/status.ts');
  assert.deepEqual(
    [...index.matchAll(/Deno\.env\.get\("([A-Z_]+)"\)/g)].map((m) => m[1]).sort(),
    ['TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET', 'YOUTUBE_API_KEY'],
  );
  assert.doesNotMatch(status, /Deno\./, 'status.ts stays pure');
  for (const [name, src] of [['index.ts', index], ['status.ts', status]]) {
    assert.doesNotMatch(src, /AIza[0-9A-Za-z_-]{20,}/, `${name}: a Google key`);
    assert.doesNotMatch(src, /["'`][a-z0-9]{28,}["'`]/, `${name}: a Twitch-style id or secret`);
    assert.doesNotMatch(src, /console\.(log|info|warn|error|debug)/, `${name}: nothing is logged, so nothing can leak into the logs`);
    assert.doesNotMatch(src, /eyJhbGci|service_role|-----BEGIN/, name);
  }
});

test('source: the channels checked are the channels the banner buttons open', () => {
  const banner = read('src/components/home/StreamsBanner.tsx');
  assert.equal(banner.match(/TWITCH_URL = 'https:\/\/www\.twitch\.tv\/([^']+)'/)[1], TWITCH_LOGIN);
  assert.equal(banner.match(/YOUTUBE_URL = 'https:\/\/www\.youtube\.com\/@([^']+)'/)[1], YOUTUBE_HANDLE);
});

test('config: the function is public (no JWT), because the home page calls it without a login', () => {
  const toml = read('supabase/config.toml');
  const block = toml.slice(toml.indexOf('[functions.stream-status]'));
  assert.ok(toml.includes('[functions.stream-status]'));
  assert.match(block.split(/\n\[/)[0], /verify_jwt\s*=\s*false/);
  assert.match(block.split(/\n\[/)[0], /entrypoint\s*=\s*"\.\/functions\/stream-status\/index\.ts"/);
});
