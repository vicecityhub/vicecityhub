-- Investigations: the owner's frame is from the game's intro animation, not a loading screen (2026-12-20). Applied as migration `investigations_intro_frame_v1`. Idempotent.
update public.evidence_items set
  title = 'Intro animation: goat-head pentagram and an eye in a six-pointed star',
  description = 'A frame from the game''s intro animation, supplied by the site owner. In the center, an oval seal reading Vice City and Leonida holds a goat-head pentagram with small characters around it, between two flamingos. The owner circled a faint shape high in the sky that looks like an eye inside a six-pointed star. The goat-head pentagram resembles the real-world Sigil of Baphomet. Rockstar art is full of jokes, so this proves a nod, not a secret society, and no source we read comments on it.',
  updated_at = now()
where id = '00000000-0000-4000-8000-060100000013';
update public.evidence_items set
  title = 'Intro animation: the other claimed symbols',
  description = 'The video theory also lists a serpent in a garden and twin pillars with a faint symbol in the intro. We could not confirm those from a written source, and the owner says the pentagram frame is the main evidence. Treat these as minor until someone posts frames.',
  updated_at = now()
where id = '00000000-0000-4000-8000-060100000009';
update public.investigations set
  agent_verdict = replace(agent_verdict, 'The cross-shaped flag, the symbols in an abandoned hotel and the intro-animation symbols could not be confirmed in any source we retrieved and need frame-by-frame checks by players.', 'The yacht flag (a red flag with a white cross) and a goat-head pentagram in the intro animation are confirmed on screen by frames the owner supplied, but no source says they mean a secret group. The symbols in an abandoned hotel and the serpent and pillars claim could not be confirmed in any source we retrieved.'),
  updated_at = now()
where id = '00000000-0000-4000-8000-060000000000' and agent_verdict like '%intro-animation symbols could not be confirmed%';
