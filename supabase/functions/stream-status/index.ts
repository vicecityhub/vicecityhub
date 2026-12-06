// Deployed with verify_jwt=false (public, read-only). Secrets: TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET, YOUTUBE_API_KEY (set in the Supabase dashboard, never in the repository).
// Vice City Hub: is the channel on air on Twitch / YouTube right now? Feeds the LIVE badges of the streams banner on the home page.
// GET -> { v, checkedAt, twitch: { configured, live, ageSec, error }, youtube: { ... } }. All logic, limits and the quota arithmetic: status.ts.
// Stores nothing, sets no cookies, and never puts a key or a vendor message in a reply.
import { createStreamStatus, handleRequest } from "./status.ts";

const service = createStreamStatus({
  env: () => ({
    TWITCH_CLIENT_ID: Deno.env.get("TWITCH_CLIENT_ID") ?? undefined,
    TWITCH_CLIENT_SECRET: Deno.env.get("TWITCH_CLIENT_SECRET") ?? undefined,
    YOUTUBE_API_KEY: Deno.env.get("YOUTUBE_API_KEY") ?? undefined,
  }),
  fetch: (url, init) => fetch(url, init),
  now: () => Date.now(),
});

Deno.serve((req) => handleRequest(req, service));
