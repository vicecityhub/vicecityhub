-- 28_media_cards_fan_video_swap.sql
-- Owner request 2026-12-30: on the home page (section "Community Media", tab "Fan Videos") remove the second card and put a new
-- video in first place: https://youtu.be/TxfCsENQ-AI (the tracking tail "?si=..." is not stored, it identifies the sharer, not the video).
-- Data only, no deploy needed: the browser reads public.media_cards at runtime, ordered by sort_order, then is_pinned, then created_at.
--
-- Before (type 'reel', approved, author_id null):  29 "It's finally happening" (0), 30 "Overanalyzing the box art and Vice City video" (1),
--                                                   31 gta5modder454 (2), 25 GTA Series Videos (3), 33 LanceAdvance (4).
-- After:  NEW (0), 29 (1), 31 (2), 25 (3), 33 (4). Row 30 is deleted; it is not a visitor submission (author_id null, seeded 2026-06-20).
--
-- The title and the description of the new card are neutral placeholders on purpose: the fetch service could not read the video page
-- (rate limit of the service, not of YouTube), so the real title and channel are not known to us yet and must not be guessed.
-- When the owner sends them, set them with the UPDATE at the bottom of this file (also data only, live at once).
--
-- One statement = one transaction: either all three parts happen or none. Idempotent: a second run deletes 0 rows, inserts 0 rows
-- (the youtube_id guard) and re-applies the same sort_order values. Expected result of the first run: removed 1, added 1, moved 4.

with removed as (
  delete from public.media_cards
  where id = 30 and type = 'reel' and author_id is null and youtube_id = 'N0Tl5QvqDsI'
  returning id
), added as (
  insert into public.media_cards
    (type, title, description, youtube_id, external_url, status, author_id, is_pinned, thumbnail_url, twitch_url, sort_order)
  select 'reel', 'Hand-picked fan video',
         'First in line on purpose. Press play and decide whether we have taste.',
         'TxfCsENQ-AI', 'https://youtu.be/TxfCsENQ-AI', 'approved', null, false, null, null, 0
  where not exists (select 1 from public.media_cards where youtube_id = 'TxfCsENQ-AI')
  returning id
), moved as (
  update public.media_cards
  set sort_order = case id when 29 then 1 when 31 then 2 when 25 then 3 when 33 then 4 end
  where type = 'reel' and author_id is null and id in (29, 31, 25, 33)
  returning id
)
select (select count(*) from removed) as removed,
       (select count(*) from added)   as added,
       (select count(*) from moved)   as moved;

-- SET THE REAL TITLE (run when the owner sends the title and, if useful, one factual sentence about the video):
-- update public.media_cards
-- set title = '<real video title, at most 120 characters>', description = '<one honest sentence, at most 500 characters>'
-- where youtube_id = 'TxfCsENQ-AI' and type = 'reel';

-- REVERT (puts the old state back; run only on the owner's request). The id column is GENERATED ALWAYS, so OVERRIDING SYSTEM VALUE is required:
-- with gone as (delete from public.media_cards where youtube_id = 'TxfCsENQ-AI' and type = 'reel' returning id),
-- back as (
--   insert into public.media_cards overriding system value
--   select * from jsonb_populate_recordset(null::public.media_cards, '[
--     {"id":30,"type":"reel","title":"Overanalyzing the box art and Vice City video","status":"approved","author_id":null,"is_pinned":false,"created_at":"2026-06-20T19:38:53.454536+00:00","sort_order":1,"twitch_url":null,"youtube_id":"N0Tl5QvqDsI","description":"IT''S FINALLY HAPPENING! A detailed look at the GTA 6 website, box art, and Vice City reveal.","external_url":"https://youtu.be/N0Tl5QvqDsI","thumbnail_url":null}
--   ]'::jsonb)
--   on conflict (id) do nothing
--   returning id
-- )
-- update public.media_cards
-- set sort_order = case id when 29 then 0 when 30 then 1 when 31 then 2 when 25 then 3 when 33 then 4 end
-- where type = 'reel' and author_id is null and id in (29, 30, 31, 25, 33);
