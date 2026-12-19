# Investigations (investigations.html)

Shared evidence board for unsolved GTA VI mysteries. Nav: World > Investigations.

## Files

| Area | File |
|---|---|
| Page | `investigations.html`, `src/main-investigations.tsx`, `src/pages/Investigations.tsx` |
| Components | `src/components/investigations/` (CaseDirectory, CaseView, EvidenceBoard, EvidenceNode, StringEdge, LabelDialog, Inspector, Comments, DrawingView, AnnotationStudio, Leaderboard, DetectiveCard, shared) |
| Logic (no React, no network; unit-tested) | `src/lib/investigations.ts` |
| Supabase calls | `src/lib/investigationsApi.ts` |
| Schema | `supabase/17_investigations.sql`, seed `supabase/18_investigations_seed.sql` |
| Daily agent | `scripts/investigations-agent.mjs`, `scripts/lib/investigations-agent-core.mjs`, `.github/workflows/investigations-agent.yml` |
| Agent API | `handlers.ts` (`investigationsList`, `investigationBoard`), `router.ts`, `mcp.ts`, `openapi.json` in `supabase/functions/agent-api/` |
| Tests | `tests/investigations.test.mjs`, `tests/investigationsAgent.test.mjs`, `tests/agentRouter.test.mjs` |

## Data model

`investigations` (cases; written only by service role) - `evidence_items` (clues; `source_type` `user` or `agent`) - `board_links` (red strings, unique per pair) - `investigation_comments` (threads, max 4 levels; `evidence_item_id` null = case discussion) - `evidence_votes` (confirm / dispute; counters are recounted by trigger) - `evidence_move_log` (rate limit for moves).

Rules enforced in the database, not only in the UI: public read; signed-in users insert their own clues, links, comments and votes; users never edit counters, authorship or coordinates directly (cards move through the RPC `move_evidence_card`, clamped to +-5000, 240 moves a minute); agent clues are service-role only; no voting on your own clue; daily limits of 30 clues, 100 links, 80 comments; pictures must sit in the author's own folder of the `investigation-evidence` bucket (public, 10 MB, PNG/JPEG/WebP). `get_detective_leaderboard(p_limit, p_user)` computes points: 3 per clue, 10 per confirmed clue, 15 per blueprint, 2 per net upvote, 1 per comment. Ranks: Rookie 0, Gumshoe 25, Detective 75, Lead Detective 200, Chief Inspector 500.

`drawing_json` shape: `{v:1, w, h, bg:'image'|'grid', base_url?, shapes[]}`. Screenshots store the clean picture (`base_url`) and a flat composite (`media_url`); the page redraws the vector shapes over the base so annotations can be hidden. Only addresses inside the evidence bucket are ever drawn.

## Spoilers

Cases with `spoiler_level = 'ending'` are blurred (case card, verdict, clue cards) while the "Hide Ending Spoilers" switch is on. The choice lives in `localStorage` key `vch_inv_spoilers` (default hide). Clicking a blurred item reveals it.

## The agent

Default: the chat run, with every news refresh (`docs/INVESTIGATIONS-CHAT-RUN.md`, no API bill). Optional: the API agent below, manual workflow only.

For each open or in-progress case (oldest update first, `INVESTIGATIONS_MAX_CASES`, default 5): reads the board and the last 48 hours of player clues, asks Claude (`claude-sonnet-5-5`, tool `web_search_20260209` max 5 uses, optionally `code_execution_20250825`, falling back to search alone) to trace lore and run visual-structural forensics, cross-check THEORY clues, and answer with JSON. A bounded loop continues `pause_turn` replies (4 continuations at most).

Nothing is written until `validatePlan` passes: a new clue needs a title, a known tag and a source address that the searches really returned (citations and search results, never typed from memory), and may not duplicate an existing clue; links must join known clues of the same case; at most 3 new clues and 6 links per case per run. New cards go to `nextFreePosition` so they never overlap. The case's `agent_verdict` and `updated_at` are refreshed. One failed case does not stop the others; the process exits non-zero only if every case failed.

Tags: `CONFIRMED IN-GAME` (players report it), `DEV WORD` (Rockstar staff said it), `THEORY` (everything else).

Local use: `node --experimental-strip-types scripts/investigations-agent.mjs --dry --only mount-kalaga-secret-fireworks`.

## Manual setup (once)

1. Run `supabase/17_investigations.sql`, then `supabase/18_investigations_seed.sql` in the Supabase SQL editor (already applied to the live project `lpglkglhjdqnktybksth`).
2. GitHub secrets: `ANTHROPIC_API_KEY`, `VITE_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (the workflow also accepts `SUPABASE_SERVICE_KEY`).
3. Deploy the edge function: `npx supabase functions deploy agent-api --no-verify-jwt --use-api`.
4. Run the workflow once with `dry` ticked and read the log.

## Case premises corrected by research

The case titles keep the community's wording; the verdicts correct the record. Examples: the Four Horses monument stands in Manifest Canyon (not on Dalton Island) and its code 7304 is solved; Capri is a city, not a person; the criminal-profile "balance system" is Rockstar staff wording and the ending is also set by relationship level and final choices.
