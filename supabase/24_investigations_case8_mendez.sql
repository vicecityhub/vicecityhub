-- Case 8 "Captain Méndez: Who Framed Jason and Lucia?" (slug captain-mendez-who-framed-jason-and-lucia).
-- Applied via MCP as migration investigations_case8_mendez_v1 on 2026-12-24 (full statements are in the migration history).
-- Source: owner's video https://www.youtube.com/watch?v=URpElQa4bvI (transcript supplied by the owner; auto-captions garble names).
-- Written cross-checks: gta.wiki (Aldo Méndez, Tourist Trap), games.gg (Valentina / Raul / Abe), Beebom (drive contents), PowerPyx (Protective Custody).
-- 18 cards (8 CONFIRMED IN-GAME, 10 THEORY), 19 links, ids 00000000-0000-4000-8000-0801000000KK / 0802000000KK, board grid x 0/380/760/1140, y -40..920.
-- No images yet: frames wanted (TV promise, radio line, Gallo+Fuentes cutscene, visitor center, Raul's houseboat, Hamlet station, truck deal, ending).
-- Case 7 verdict got a "See also" pointer to this case.

-- investigations_case8_raul_yacht_frame_v1 (applied via MCP, 2026-12-24): card ...080100000007 gets raul-yacht-sunset.webp (owner's frame);
-- owner: the yacht and the "houseboat" are one boat Raul lived on, so the yacht-vs-houseboat discrepancy is removed from the card and the case verdict.

-- investigations_case8_tv_truck_frames_v1 + investigations_case8_truck_card_polish_v1 (applied via MCP, 2026-12-24):
-- card ...06 retitled 'The TV broadcast: "Grassrivers Flows With Blood"' (CONFIRMED IN-GAME, screenshot, weazel-grassrivers-broadcast.webp; the man is Mendez per the owner);
-- card ...14 gets stf-officer-truck-shoot-prompt.webp (R2 SHOOT prompt) and owner's note that the truck and the warehouse are one scene;
-- case 8 verdict: both video-vs-source differences removed, TV promise no longer listed as unconfirmed (words still unknown).

-- investigations_case8_subtitle_frames_v1 (applied via MCP, 2026-12-24): five owner frames with on-screen subtitles.
-- ...03 visitor-center-safe-here ("Galaki: It's safe here."); ...08 retitled, CONFIRMED, mendes-shoot-to-kill-radio ("Mendes: Former military; possibly drug-induced psychosis. Shoot to kill.");
-- ...10 camila-deliver-material ("Camila: Okay, okay. Just deliver the material. Right now."); ...12 hamlet-cannot-be-transported ("Officer: ... He cannot be transported.");
-- ...15 ending-skulls-swamp. Subtitles spell the names Mendes and Galaki (gta.wiki: Mendez/Méndez, Galecki). Verdict updated.

-- investigations_case8_pardon_card_note_v1 (applied via MCP, 2026-12-24): owner has no other frame of the Gallo/Fuentes talk;
-- card ...10 stays THEORY (frame shows the scene and line, not the pardon), note on the video's garbled captions; verdict next-step sentence replaced.

-- investigations_case8_pardon_discussed_v1 (applied via MCP, 2026-12-24): owner says the pardon IS discussed in the Gallo/Fuentes scene (the video says it is not).
-- Card ...10 retitled and rewritten to follow the owner (still THEORY: no frame or recorded wording), link ...0802000000 09 relabeled 'promise and deal',
-- verdict: removed the "leaves the pardon out" claim from the video-only list, replaced the open-point sentence with the owner-vs-video disagreement.

-- investigations_case8_game_audio_transcript_v1 (applied via MCP, 2026-12-24): the owner supplied an auto-captioned transcript of the game audio (about six hours of play, 2240 lines).
-- Confirmed from it: Mendes "Captain Aldo ... Serious Crime Task Force" (card 02), the Hamlet scene with "Prosecutor's orders" and "I should have let Mendes take you" (12),
-- "You still got copies, right?" then the penthouse (13, now CONFIRMED IN-GAME), Abe: "It was ready to go on our end. The State Department just stopped taking my call" (11, retitled, CONFIRMED, Fuentes not named).
-- Not in the transcript: visitor center, Raul's boat, the Gallo/Fuentes call, the truck deal. Card 10 stays THEORY (owner says the pardon is discussed; no wording recorded).

-- Migration: investigations_remove_video_refs_and_timecodes_v1 (2026-12-25)
-- Owner's rule: his fan videos are a knowledge base, never a cited source.
-- * all timecodes removed from card text (case 8)
-- * "the video says / the video's reading" reworded to "the theory / fan reading" (cases 1, 4, 6, 7, 8 + summaries/verdicts)
-- * every YouTube source_url set to NULL (cases 4, 6, 7, 8)
-- In-game uses of "video" (Fuentes clip, Video Player window, vertical video) are untouched.
-- Verified after: 0 timecode matches, 0 youtu links, 0 summary/verdict mentions of video.
