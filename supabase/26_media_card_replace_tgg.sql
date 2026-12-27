-- 26_media_card_replace_tgg.sql
-- Owner request 2026-12-26: on the home page (section "Community Media", tab "Streamers") replace the TGG channel card
-- with a card of the YouTube live stream https://www.youtube.com/live/jGT9JUswpoQ (the `si=` sharing token of the link is dropped).
-- The cards are rows of public.media_cards, so this is data, not code. The row is updated in place: the card keeps its position
-- (sort_order 3, the 4th card of the tab), status 'approved' and created_at.
-- Video facts (from the video page itself, nothing invented): channel Zlobniy Tapok; title "VODKA CONTINUED 1.1.1 ИГРАЕМ GTA 6 С МОДАМИ.
-- ПОРТ НА ПК PS5 Pro ВЕРСИЯ. РУССКАЯ ОЗВУЧКА!  2К 30 FPS"; a recorded live stream. The card text is written in our own words.
-- Code side (shipped in the same commit): src/lib/homeLogic.ts `usesStreamerLayout` + src/components/home/MediaCardItem.tsx — a card of
-- the Streamers tab that has a youtube_id is drawn as a video card (player + title + text + "YouTube" button), not as an avatar card.
-- Order of rollout: deploy the site first, then run this file (an old build would draw the new row with the avatar layout for a few minutes).
-- The statement is idempotent and guarded: it only touches row 24 while it is still the TGG card (or already this video).

update public.media_cards
set title         = 'VODKA Continued 1.1.1: GTA 6 With Mods',
    description   = 'Zlobniy Tapok''s stream replay: PC port, PS5 Pro version, Russian voice-over, 2K at 30 FPS. Your GPU is already nervous.',
    youtube_id    = 'jGT9JUswpoQ',
    external_url  = 'https://www.youtube.com/watch?v=jGT9JUswpoQ',
    twitch_url    = null,
    thumbnail_url = null
where id = 24
  and type = 'streamer'
  and (title = 'TGG' or youtube_id = 'jGT9JUswpoQ');

-- REVERT (brings the TGG channel card back exactly as it was before 2026-12-27; run only on the owner's request):
-- update public.media_cards
-- set title         = 'TGG',
--     description   = 'The Gaming Gorilla — GTA Online money guides, weekly update breakdowns, and community highlights. 1.2M+ subscribers.',
--     youtube_id    = null,
--     external_url  = 'https://www.youtube.com/@TGG_',
--     twitch_url    = 'https://www.twitch.tv/tgg_gta',
--     thumbnail_url = 'https://lpglkglhjdqnktybksth.supabase.co/storage/v1/object/public/player-media/unnamed.jpg'
-- where id = 24
--   and type = 'streamer'
--   and youtube_id = 'jGT9JUswpoQ';
