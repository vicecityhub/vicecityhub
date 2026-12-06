// Pure module (no Deno globals, no project imports): runs in Deno (the edge function) and in Node 22+ (the tests).
// Is the channel on air right now? Asks Twitch (Helix) and YouTube (Data API v3) from the server, so no key ever reaches a browser.
//
// Secrets (Supabase dashboard > Edge Functions > Secrets; never in the repository, never in a commit):
//   TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET   an application at https://dev.twitch.tv/console (app access token, client_credentials)
//   YOUTUBE_API_KEY                          Google Cloud API key, "YouTube Data API v3" enabled, no HTTP-referrer restriction (the call comes from a server)
//
// The rule of this module: "live" is said only when a platform confirmed it a moment ago. No keys, an upstream error or an answer that is
// too old all give `null`, never `true`, and never a guess. A missing badge is a shrug; a wrong LIVE badge is a lie.
//
// Verified 2026-12-05 against the vendors' docs:
//   Twitch   POST https://id.twitch.tv/oauth2/token (client_id, client_secret, grant_type=client_credentials) -> access_token, expires_in
//            GET  https://api.twitch.tv/helix/streams?user_login=<login>, headers Client-Id + Authorization: Bearer -> data[] holds only live streams
//   YouTube  channels.list?forHandle -> contentDetails.relatedPlaylists.uploads; playlistItems.list on it; videos.list?part=snippet,liveStreamingDetails
//            -> snippet.liveBroadcastContent === "live". Each call costs 1 quota unit (default 10,000 a day). search.list is NOT used: it is capped
//            separately at 100 calls a day, which would make the badge go dark by lunchtime.

/** The channels the banner buttons point to (src/components/home/StreamsBanner.tsx). A test keeps the two in step. */
export const TWITCH_LOGIN = "vicecityhub";
export const YOUTUBE_HANDLE = "VICECITY_HUB";

/** How long an answer is reused before the platform is asked again. YouTube is slower because its quota is finite. */
export const TWITCH_TTL_MS = 45_000;
export const YOUTUBE_TTL_MS = 90_000;
/** An answer older than this is no longer believed: `live` becomes null. Also the limit the browser applies (see src/lib/streamStatus.ts). */
export const STALE_MS = 4 * 60_000;
/** After a failed attempt, wait this long before trying again. */
export const RETRY_MS = 20_000;
/** After "quota exceeded", leave YouTube alone this long (the quota resets once a day). */
export const QUOTA_BACKOFF_MS = 30 * 60_000;
/** After a rejected key, wait this long before asking again (so a wrong secret is not hammered, and a fixed one is noticed soon). */
export const AUTH_BACKOFF_MS = 2 * 60_000;
export const CALL_TIMEOUT_MS = 6_000;
/** The YouTube channel id of the uploads playlist does not change; it is looked up once and kept for a day. */
const UPLOADS_KEEP_MS = 24 * 3_600_000;
/**
 * How many of the newest uploads are inspected for a live broadcast. Costs the same quota as 10 (one unit a call, up to 50 per call), and a
 * stream scheduled a week ago sits further down the list than one started a minute ago.
 */
const RECENT_UPLOADS = 25;

export interface Env {
  TWITCH_CLIENT_ID?: string;
  TWITCH_CLIENT_SECRET?: string;
  YOUTUBE_API_KEY?: string;
}
export interface Deps {
  /** Read on every call, so a secret added later is picked up. */
  env: () => Env;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  now: () => number;
  timeoutMs?: number;
}

export type ErrorCode =
  | "not_configured"
  | "auth_failed"
  | "api_disabled"
  | "key_restricted"
  | "quota"
  | "channel_not_found"
  | "bad_response"
  | "timeout"
  | "upstream";

export interface PlatformStatus {
  /** The keys for this platform are present. */
  configured: boolean;
  /** true: confirmed on air a moment ago. false: confirmed off air. null: unknown (no keys, error, or the last confirmation is too old). */
  live: boolean | null;
  /** Seconds since the confirmation this answer rests on; null when `live` is null. */
  ageSec: number | null;
  /** Why the last attempt failed, if it did. A code only: never a vendor message, never a key. */
  error: ErrorCode | null;
  /** YouTube only: how many recent uploads had their live state read. "Off air" after looking at 25 is not the same as "off air" after looking at 0. */
  checked?: number;
}
export interface StreamStatus {
  v: 1;
  checkedAt: string;
  twitch: PlatformStatus;
  youtube: PlatformStatus;
}

/** What one successful look at a platform found. */
interface Verdict {
  live: boolean;
  checked?: number;
}

class CheckError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode) {
    super(code);
    this.code = code;
  }
}

/** Secrets are often pasted with a newline or quotes around them. */
function clean(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  return s && s.length <= 300 ? s : null;
}

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    throw new CheckError("bad_response");
  }
}

/* ------------------------------------------------------------------------------------------------ */

type Call = (url: string, init?: RequestInit) => Promise<Response>;

/** One HTTP call with a timeout. The failure carries a code only: the URL (which holds the YouTube key) is never put in an error. */
function makeCall(deps: Deps): Call {
  return async (url, init = {}) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), deps.timeoutMs ?? CALL_TIMEOUT_MS);
    try {
      return await deps.fetch(url, { ...init, signal: ctl.signal });
    } catch {
      throw new CheckError(ctl.signal.aborted ? "timeout" : "upstream");
    } finally {
      clearTimeout(timer);
    }
  };
}

function makeTwitch(deps: Deps, call: Call) {
  let token: { value: string; expiresAt: number } | null = null;

  async function getToken(id: string, secret: string, force: boolean): Promise<string> {
    const t = deps.now();
    // A token lasts about two months; it is renewed when less than five minutes are left.
    if (!force && token && token.expiresAt - 5 * 60_000 > t) return token.value;
    const res = await call("https://id.twitch.tv/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: "client_credentials" }).toString(),
    });
    if (res.status === 400 || res.status === 401 || res.status === 403) throw new CheckError("auth_failed");
    if (!res.ok) throw new CheckError("upstream");
    const b = await readJson(res);
    if (!b || typeof b.access_token !== "string" || !b.access_token) throw new CheckError("bad_response");
    const life = Number(b.expires_in);
    token = { value: b.access_token, expiresAt: t + (Number.isFinite(life) && life > 0 ? life * 1000 : 3_600_000) };
    return token.value;
  }

  return async function isLive(id: string, secret: string): Promise<Verdict> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const tk = await getToken(id, secret, attempt > 0);
      const res = await call(`https://api.twitch.tv/helix/streams?user_login=${TWITCH_LOGIN}`, {
        headers: { "Client-Id": id, Authorization: `Bearer ${tk}`, Accept: "application/json" },
      });
      if (res.status === 401) {
        token = null; // revoked or expired early: one fresh token, one more try
        continue;
      }
      if (res.status === 403) throw new CheckError("auth_failed");
      if (!res.ok) throw new CheckError("upstream");
      const b = await readJson(res);
      if (!b || !Array.isArray(b.data)) throw new CheckError("bad_response");
      return { live: b.data.some((s: any) => s && s.type === "live" && String(s.user_login ?? "").toLowerCase() === TWITCH_LOGIN) };
    }
    throw new CheckError("auth_failed");
  };
}

/** Google's error bodies carry the cause in errors[].reason and details[].reason; this turns them into one of our codes. */
async function youtubeError(res: Response): Promise<CheckError> {
  let reasons = "";
  try {
    const e = (await res.json())?.error;
    const bits: string[] = [String(e?.status ?? "")];
    for (const x of Array.isArray(e?.errors) ? e.errors : []) bits.push(String(x?.reason ?? ""));
    for (const x of Array.isArray(e?.details) ? e.details : []) bits.push(String(x?.reason ?? ""));
    reasons = bits.join(" ").toLowerCase();
  } catch {
    /* no readable body */
  }
  if (/quota|ratelimit|dailylimit/.test(reasons)) return new CheckError("quota");
  if (/referrer|ip_address_blocked|service_blocked|app_blocked/.test(reasons)) return new CheckError("key_restricted");
  if (/service_disabled|accessnotconfigured/.test(reasons)) return new CheckError("api_disabled");
  if (/api_key_invalid|keyinvalid/.test(reasons) || res.status === 401 || res.status === 403) return new CheckError("auth_failed");
  return new CheckError("upstream");
}

function makeYouTube(deps: Deps, call: Call) {
  let uploads: { id: string; at: number } | null = null;
  const BASE = "https://www.googleapis.com/youtube/v3";

  async function api(path: string, params: Record<string, string>, key: string): Promise<any> {
    const res = await call(`${BASE}/${path}?${new URLSearchParams({ ...params, key }).toString()}`, { headers: { Accept: "application/json" } });
    if (!res.ok) throw await youtubeError(res);
    const b = await readJson(res);
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new CheckError("bad_response");
    return b;
  }

  async function uploadsPlaylist(key: string): Promise<string> {
    const t = deps.now();
    if (uploads && t - uploads.at < UPLOADS_KEEP_MS) return uploads.id;
    const b = await api("channels", { part: "contentDetails", forHandle: YOUTUBE_HANDLE }, key);
    if (!Array.isArray(b.items) || b.items.length === 0) throw new CheckError("channel_not_found");
    const id = b.items[0]?.contentDetails?.relatedPlaylists?.uploads;
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{10,64}$/.test(id)) throw new CheckError("bad_response");
    uploads = { id, at: t };
    return id;
  }

  return async function isLive(key: string): Promise<Verdict> {
    const playlist = await uploadsPlaylist(key);
    const list = await api(
      "playlistItems",
      { part: "contentDetails", playlistId: playlist, maxResults: String(RECENT_UPLOADS), fields: "items/contentDetails/videoId" },
      key,
    );
    if (!Array.isArray(list.items)) throw new CheckError("bad_response");
    const ids = [
      ...new Set(
        list.items.map((i: any) => i?.contentDetails?.videoId).filter((v: unknown): v is string => typeof v === "string" && /^[\w-]{6,20}$/.test(v)),
      ),
    ];
    if (ids.length === 0) return { live: false, checked: 0 };
    const vids = await api(
      "videos",
      {
        part: "snippet,liveStreamingDetails",
        id: ids.join(","),
        fields: "items(id,snippet/liveBroadcastContent,liveStreamingDetails(actualStartTime,actualEndTime))",
      },
      key,
    );
    if (!Array.isArray(vids.items)) throw new CheckError("bad_response");
    // "live" is an ongoing broadcast; "upcoming" (scheduled) and "none" (an ordinary or finished video) are not.
    return {
      live: vids.items.some((v: any) => v?.snippet?.liveBroadcastContent === "live" && !v?.liveStreamingDetails?.actualEndTime),
      checked: vids.items.length,
    };
  };
}

/* ------------------------------------------------------------------------------------------------ */

interface Slot {
  value: boolean | null;
  checked: number | null;
  at: number | null;
  tried: number;
  blockedUntil: number;
  error: ErrorCode | null;
  inflight: Promise<void> | null;
}
const newSlot = (): Slot => ({ value: null, checked: null, at: null, tried: 0, blockedUntil: 0, error: null, inflight: null });

export function createStreamStatus(deps: Deps) {
  const call = makeCall(deps);
  const twitchLive = makeTwitch(deps, call);
  const youtubeLive = makeYouTube(deps, call);
  const twitch = newSlot();
  const youtube = newSlot();

  /** Asks the platform again when the saved answer is older than `ttl`. Never rejects; two callers at once share one question. */
  function refresh(slot: Slot, ttl: number, run: () => Promise<Verdict>): Promise<void> {
    const t = deps.now();
    if (slot.inflight) return slot.inflight;
    if (slot.at !== null && slot.error === null && t - slot.at < ttl) return Promise.resolve();
    if (t < slot.blockedUntil) return Promise.resolve();
    if (slot.error !== null && t - slot.tried < RETRY_MS) return Promise.resolve();
    slot.tried = t;
    slot.inflight = (async () => {
      try {
        const found = await run();
        slot.value = found.live;
        slot.checked = found.checked ?? null;
        slot.at = deps.now();
        slot.error = null;
      } catch (e) {
        const code: ErrorCode = e instanceof CheckError ? e.code : "upstream";
        slot.error = code;
        if (code === "quota") slot.blockedUntil = deps.now() + QUOTA_BACKOFF_MS;
        else if (code === "auth_failed" || code === "api_disabled" || code === "key_restricted") slot.blockedUntil = deps.now() + AUTH_BACKOFF_MS;
      } finally {
        slot.inflight = null;
      }
    })();
    return slot.inflight;
  }

  function view(slot: Slot, configured: boolean, t: number): PlatformStatus {
    if (!configured) return { configured: false, live: null, ageSec: null, error: "not_configured" };
    const usable = slot.at !== null && t - slot.at <= STALE_MS;
    return {
      configured: true,
      live: usable ? slot.value : null,
      ageSec: usable && slot.at !== null ? Math.max(0, Math.round((t - slot.at) / 1000)) : null,
      error: slot.error,
      ...(usable && slot.checked !== null ? { checked: slot.checked } : {}),
    };
  }

  async function get(): Promise<StreamStatus> {
    const env = deps.env();
    const tid = clean(env.TWITCH_CLIENT_ID);
    const tsecret = clean(env.TWITCH_CLIENT_SECRET);
    const ykey = clean(env.YOUTUBE_API_KEY);
    const jobs: Promise<void>[] = [];
    if (tid && tsecret) jobs.push(refresh(twitch, TWITCH_TTL_MS, () => twitchLive(tid, tsecret)));
    if (ykey) jobs.push(refresh(youtube, YOUTUBE_TTL_MS, () => youtubeLive(ykey)));
    await Promise.all(jobs);
    const t = deps.now();
    return {
      v: 1,
      checkedAt: new Date(t).toISOString(),
      twitch: view(twitch, Boolean(tid && tsecret), t),
      youtube: view(youtube, Boolean(ykey), t),
    };
  }

  return { get };
}

/* ------------------------------------------------------------------------------------------------ */

/** Public, read-only, no cookies: any origin may read it. */
export const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Max-Age": "86400",
};

export async function handleRequest(req: Request, service: { get: () => Promise<StreamStatus> }): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405, headers: { ...CORS, Allow: "GET, HEAD, OPTIONS" } });
  const headers = { ...CORS, "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" };
  try {
    const body = JSON.stringify(await service.get());
    // Browsers may reuse the answer for half a minute; the answer itself says how old it is (`ageSec`).
    return new Response(req.method === "HEAD" ? null : body, { status: 200, headers: { ...headers, "Cache-Control": "public, max-age=30" } });
  } catch {
    return new Response(req.method === "HEAD" ? null : JSON.stringify({ v: 1, error: "internal" }), {
      status: 500,
      headers: { ...headers, "Cache-Control": "no-store" },
    });
  }
}
