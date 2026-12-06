/**
 * The LIVE badges of the streams banner on the home page.
 *
 * The page asks the `stream-status` edge function (supabase/functions/stream-status) whether the channel is on air on Twitch and on YouTube.
 * That function is the only place that holds the API keys; this file only reads its answer.
 *
 * The rule is the one the server keeps: a badge appears only when the answer says `live: true` AND says it was confirmed a moment ago.
 * Anything else (the function is down, the answer looks odd, an old answer) shows no badge. A missing badge is a shrug; a wrong LIVE badge is a lie.
 * The age comes from the server (`ageSec`), not from the visitor's clock, so a phone with a wrong date cannot hide or fake a badge.
 */
export const STREAM_STATUS_URL = 'https://lpglkglhjdqnktybksth.supabase.co/functions/v1/stream-status';

/** How often an open home page asks again (only while the tab is visible). */
export const POLL_MS = 120_000;
/** A confirmation older than this is not believed. Keep in step with STALE_MS in supabase/functions/stream-status/status.ts (a test does). */
export const MAX_AGE_SEC = 240;

export interface OnAir {
  twitch: boolean;
  youtube: boolean;
}
export const OFF_AIR: OnAir = { twitch: false, youtube: false };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function confirmedLive(platform: unknown): boolean {
  if (!isRecord(platform)) return false;
  const age = platform.ageSec;
  return platform.live === true && typeof age === 'number' && Number.isFinite(age) && age >= 0 && age <= MAX_AGE_SEC;
}

/** Reads the reply of the stream-status function. Strict on purpose: only an exact, fresh `live: true` counts. */
export function readStreamStatus(body: unknown): OnAir {
  if (!isRecord(body) || body.v !== 1) return OFF_AIR;
  const next = { twitch: confirmedLive(body.twitch), youtube: confirmedLive(body.youtube) };
  return next.twitch || next.youtube ? next : OFF_AIR;
}
