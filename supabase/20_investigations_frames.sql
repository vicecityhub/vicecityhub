-- Investigations: editor-supplied frames (2026-12-20). Pictures are served from the site's own /evidence/ folder (public/evidence/*.webp).
-- Applied as migration `investigations_frames_v1`. Idempotent.
update public.evidence_items set
  verification_tag = 'CONFIRMED IN-GAME', item_type = 'screenshot',
  title = 'The red flag with a white cross on the yacht Otaria',
  description = 'A frame supplied by the site owner shows a red flag with a white eight-pointed cross flying above the stern of a yacht named OTARIA, with a speedboat tied alongside. The cross resembles the Maltese cross and the flag of the Order of Malta. That resemblance is an observation: no source we read says what the flag stands for, or that it marks a secret group. The frame does not say which mission or trailer it comes from.',
  media_url = 'https://vicecityhub.github.io/vicecityhub/evidence/yacht-otaria-flag.webp',
  map_coords = 'Vice City waters (yacht Otaria)', updated_at = now()
where id = '00000000-0000-4000-8000-060100000004';
update public.evidence_items set
  title = 'The abandoned hotel in Capri (location per the owner''s map)',
  description = 'The theory says the group uses abandoned properties for rituals and paints its symbols across rooms, storefronts and posters. The site owner supplied a map frame of Capri with a quest marker on the north shore of Tortoise Lake and says it shows this hotel. We cannot confirm the marker''s meaning from a written source, and no guide we read describes a symbol-covered hotel. Needs interior screenshots with the symbols.',
  media_url = 'https://vicecityhub.github.io/vicecityhub/evidence/capri-tortoise-lake-map.webp',
  map_coords = 'Capri, marker on the north shore of Tortoise Lake (per the owner)', updated_at = now()
where id = '00000000-0000-4000-8000-060100000007';
update public.evidence_items set source_url = 'https://www.youtube.com/watch?v=2-9jbuXJGq0'
where id = '00000000-0000-4000-8000-060100000001' and source_url is null;
update public.evidence_items set source_url = 'https://youtu.be/Y69EcYCD7ps'
where id in ('00000000-0000-4000-8000-070100000006','00000000-0000-4000-8000-070100000012') and source_url is null;
insert into public.evidence_items (id, investigation_id, author_id, author_name, source_type, verification_tag, item_type, title, description, source_url, media_url, map_coords, coords_x, coords_y) values ($vch$00000000-0000-4000-8000-060100000013$vch$, $vch$00000000-0000-4000-8000-060000000000$vch$, null, 'Hub Analyst Desk', 'agent', $vch$CONFIRMED IN-GAME$vch$, $vch$screenshot$vch$, $vch$Loading screen: a goat-head pentagram in the Vice City seal$vch$, $vch$A loading-screen collage supplied by the site owner has an oval seal reading Vice City and Leonida, with a goat-head pentagram and small characters around it, flanked by two flamingos. Higher up, faintly in the sky, a circled shape looks like an eye inside a six-pointed star. The goat-head pentagram resembles the real-world Sigil of Baphomet. Rockstar loading art is full of jokes, so this proves a nod, not a secret society, and no source we read comments on it. The frame does not say which loading screen it is.$vch$, null, $vch$https://vicecityhub.github.io/vicecityhub/evidence/loading-screen-seal.webp$vch$, null, 380, 680) on conflict (id) do nothing;
insert into public.board_links (id, investigation_id, from_item_id, to_item_id, label, author_id) values ($vch$00000000-0000-4000-8000-060200000012$vch$, $vch$00000000-0000-4000-8000-060000000000$vch$, $vch$00000000-0000-4000-8000-060100000013$vch$, $vch$00000000-0000-4000-8000-060100000009$vch$, $vch$more hidden symbols?$vch$, null) on conflict do nothing;
