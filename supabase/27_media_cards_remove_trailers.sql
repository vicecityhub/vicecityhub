-- 27_media_cards_remove_trailers.sql
-- Owner request 2026-12-28: on the home page (section "Community Media") delete the Trailers tab. The tabs are now Streamers,
-- Fan Videos, Podcasts, in that order, and Streamers opens first. The cards are rows of public.media_cards, so this is data, not only code:
-- the four trailer rows go too. They are ids 20 (Official Trailer 1), 21 (Official Trailer 2), 22 (An Extended Look) and
-- 35 (Official Trailer 3, Launch Trailer); all approved, pinned, author_id null (seeded by us, nothing a visitor submitted).
-- Code side (shipped in the same commit): src/lib/homeLogic.ts (MediaType, MEDIA_TABS, mediaTabLabel), src/components/home/useMediaCards.ts
-- (default tab), CommunityMedia.tsx (label), tests/homeLogic.test.mjs (guard: tab order, no Trailers tab).
-- Order of rollout: deploy the site first, then run this file (if the rows went first, an old build would show an empty Trailers tab
-- for a few minutes). The new build shows no row of type 'trailer' anywhere, so the file is safe to run late.
-- The statement is idempotent and guarded: it touches only these four seeded rows (id + type + author_id null). Expected: DELETE 4, then DELETE 0.

delete from public.media_cards
where type = 'trailer'
  and author_id is null
  and id in (20, 21, 22, 35);

-- REVERT (puts the four rows back exactly as they were on 2026-12-29; run only on the owner's request, together with a revert of the code).
-- The id column is GENERATED ALWAYS, so the explicit ids need OVERRIDING SYSTEM VALUE (corrected 2026-12-30; the first version of this block lacked it):
-- insert into public.media_cards overriding system value
-- select * from jsonb_populate_recordset(null::public.media_cards, '[
--   {"id":20,"type":"trailer","title":"GTA VI — Official Trailer 1","status":"approved","author_id":null,"is_pinned":true,"created_at":"2026-06-20T19:38:53.454536+00:00","sort_order":0,"twitch_url":null,"youtube_id":"QdBZY2fkU-0","description":"The first official trailer from Rockstar Games. 93M+ views in 24 hours.","external_url":"https://www.youtube.com/watch?v=QdBZY2fkU-0","thumbnail_url":null},
--   {"id":21,"type":"trailer","title":"GTA VI — Official Trailer 2","status":"approved","author_id":null,"is_pinned":true,"created_at":"2026-06-20T19:38:53.454536+00:00","sort_order":1,"twitch_url":null,"youtube_id":"VQRLujxTm3c","description":"Vice City, USA. Jason and Lucia have always known the deck is stacked against them.","external_url":"https://www.youtube.com/watch?v=VQRLujxTm3c","thumbnail_url":null},
--   {"id":22,"type":"trailer","title":"Grand Theft Auto VI: An Extended Look","status":"approved","author_id":null,"is_pinned":true,"created_at":"2026-06-20T19:38:53.454536+00:00","sort_order":3,"twitch_url":null,"youtube_id":"tJbzMqJGH4k","description":"The full 27-minute deep dive from Rockstar Games. Extended gameplay, Vice City locations, vehicle customization, weapons, and story context beyond anything shown in the trailers. 12M+ views.","external_url":"https://www.youtube.com/watch?v=tJbzMqJGH4k","thumbnail_url":null},
--   {"id":35,"type":"trailer","title":"GTA VI — Official Trailer 3 (Launch Trailer)","status":"approved","author_id":null,"is_pinned":true,"created_at":"2026-10-21T09:16:16.984374+00:00","sort_order":2,"twitch_url":null,"youtube_id":"rz1B4B2yBZY","description":"The final trailer from Rockstar Games, dropped a month before the November 19, 2026 launch. Yes, it is really happening. Go ahead and rewatch it for the 40th time.","external_url":"https://www.youtube.com/watch?v=rz1B4B2yBZY","thumbnail_url":null}
-- ]'::jsonb);
