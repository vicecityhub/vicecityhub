# ADR-0007: Remove "GTA 6 Date", "Is It Out Yet?", Dynasty 8 and Highlights

- Status: accepted (supersedes ADR-0004, which stays as history)
- Date: 2026-12-23 (request), 2026-12-26 (done)
- Deciders: Ser (owner), Claude

## Context
The owner looked at the News menu and wrote: remove these sections, they are useless; also delete Dynasty 8 because GTA 6 has no real estate; and either finish Highlights so it really works, or delete it if that is not possible.

What was found before deciding (SQL against production and the repository, 2026-12-23):
- **GTA 6 Date / Is It Out Yet?** (`/gta-6-release-date/`, `/is-gta-6-out-yet/`): a countdown and a one-word answer fed by `site.config.json -> release`. The game came out on 2026-11-19, so both pages were obsolete (the owner already removed the same countdown from the home page on 2026-11-24).
- **Dynasty 8** (`realestate.html`): neighborhoods, prices and yields that were invented. That breaks the rule "no fake data", and the game has no property market to report on.
- **Highlights** (`highlights.html`): the wall never had a post (0 rows in `highlights`, `highlight_likes`, `highlight_reports`, `device_logins`). `restream_state` said live=false and connected=false since 2026-10-25. The "Restream auto-clips" edge function `restream-highlights` was listed as done, but it exists neither in the repository nor in Supabase, while the pg_cron job `vch-restream-highlights` called its URL every 3 minutes. `supabase/13_restream_highlights.sql` is missing from the repository although its tables exist. Sony offers no PS5 API, and the page still carried the phone-code login the docs said was removed. One orphan 2.2 MB PNG sat in the `highlights` bucket without a database row.

"Doing it properly" would have meant writing the missing function, connecting Restream OAuth, building moderation and a classifier, all for a wall with no audience and no posts. The owner allowed deleting it.

## Decision
Delete all four sections.
- Code: pages, entries, components, `src/lib/highlights.ts`, their tests, `docs/HIGHLIGHTS.md`, the edge function source `device-login`, the two static pages and their share cards (`og/release.png`, `og/is-out.png`), the `release` block of `site.config.json`, the `RELEASE` export of `scripts/lib/seo.mjs`.
- Menu (`src/lib/nav.json`), `vite.config.ts`, `tailwind.config.js`, sitemap, `llms.txt`, JSON-LD page list, IndexNow list, `/map/` page and the site map modal no longer know these pages.
- `market.html` no longer promises "Leonida virtual real estate" in its description (it sells merch, Web3 domains and RP store plans).
- `ai-support` no longer lists Highlights and Real Estate as Hub pages; a property question goes to the guides, which cover the in-game Vice City Real Estate app (garage space, the mission "South Leonida Real Estate"). The guides were not touched.
- Database and Supabase cleanup: `supabase/25_remove_highlights.sql` (cron jobs, storage policies, bucket made private, eight tables, three trigger functions). The edge function `device-login` is replaced by a 410 stub (the same convention as `rp-online` and `audio-swap-tmp`); the stub and the orphan file in the bucket are deleted by the owner in the dashboard (queue item T5 in docs/AGENT-HANDOFF.md).
- Old addresses of the removed pages end on the branded `404.html` (with the full menu).

## Consequences
- The two landing pages for "GTA 6 release date" and "is GTA 6 out yet" are gone; whatever search traffic they might have collected is lost. Accepted by the owner (the pages were stale after launch day).
- Players have no wall for clips. If the owner ever wants one, start from a clean ADR: no fake data, no PS5-API promises, no function that is documented but not deployed.
- Guard: `tests/removedSections.test.mjs` (files, menu, vite/tailwind/site.config, no references in sources, generators, `ai-support`) and `scripts/verify-dist.mjs` (dist, sitemap, `llms.txt`). Do not bring these sections back unless the owner asks for it directly.
