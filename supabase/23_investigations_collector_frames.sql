-- Applied as migration `investigations_collector_frames_v1` (2026-12-23): owner-supplied frames for The Collector.
-- Card 070100000014 (Oval Office set): public/evidence/shelf-comparison.webp. Card 070100000015 (Fuentes clip): public/evidence/fuentes-clip-laptop.webp.
-- The full statements are in the migration history; both updates only set media_url, item_type and extend the descriptions.
-- 2026-12-23 (second batch), migration `investigations_oval_office_frames_v1`: cards 070100000020..23 (desk, carpet seal, pyramid, bookcase) with
-- public/evidence/oval-office-{desk,seal,pyramid,shelf}.webp, links 070200000020..24, a note on card ...14 and a verdict update. Full statements are in the migration history.
-- 2026-12-23 (third batch), migration `investigations_red_tie_frame_v1`: card 070100000024 (red tie comparison, public/evidence/red-tie-comparison.webp),
-- links 070200000025..27 and a verdict line. Full statements are in the migration history.
-- 2026-12-23 (fourth batch), migration `investigations_counters_frame_v1`: card 070100000018 now carries public/evidence/decrypt-transfer-counters.webp
-- (Decrypting 68 / 7470, Data Transfer 7215 / 7470) and a verdict line. Full statements are in the migration history.
-- 2026-12-23 (fifth batch), migration `investigations_counters_frame_v2`: card 070100000018 now uses the sharper public/evidence/counters-gallo-cal.webp
-- (Cal 21 / 7476, Gallo 4215 / 7476). The softer earlier frame (read as 7470) was removed and the verdict line corrected.
-- 2026-12-23 (sixth batch), migration `investigations_collector_frames_v3`: Cal's official page (card ...19, now DEV WORD), Abe's subtitle (...16), the bench frame (...06),
-- new card 070100000025 ("Downloading To Server: CalZOne") with links 070200000028..29, and verdict updates. Images: public/evidence/{cal-official-page,
-- abe-backing-from-the-top,bench-hooded-figure,calzone-download}.webp. Full statements are in the migration history.
-- 2026-12-23 (seventh batch), migration `investigations_bench_handover_v1`: the bench frame is the handover (Jason leaves the drive in his backpack, the man in the blazer takes it).
-- Cards ...06, ...07, ...17 and the verdict were rewritten. Full statements are in the migration history.

-- investigations_capri_warehouse_frames_v1 (applied via MCP, 2026-12-23)
-- case 6: card ...060100000005 (Capri warehouse pentagram) gets capri-warehouse-pentagram.webp + frame description;
-- new card ...060100000014 '"SACRIFICE" painted on the wall' (capri-warehouse-sacrifice.webp, board x=0 y=680),
-- link ...060200000030 05 -> 14 'same room?'. Location of frame 14 is NOT confirmed to be the same building.

-- investigations_hotel_interior_fix_v1 (applied via MCP, 2026-12-23): correction.
-- Owner: both frames (pentagram floor, SACRIFICE wall) are inside the abandoned hotel, NOT the Capri warehouse.
-- Card ...060100000005 (warehouse) is back to text-only; ...14 = hotel SACRIFICE wall, new ...15 = hotel pentagram;
-- files renamed to abandoned-hotel-*.webp; links ...31-33 (07->14, 07->15, 14->15); link ...30 deleted.

-- investigations_drop_warehouse_card_v1 (applied via MCP, 2026-12-23): owner says VGC's warehouse is not a separate place
-- and the video is the basis. Card ...060100000005 (warehouse, VGC) deleted with its links; links ...34 (03->07), ...35 (07->08) added;
-- hotel card ...07, ...08, ...15, case 6 summary and verdict reworded to the hotel. Case 4 (Capri warehouse) NOT touched yet.

-- investigations_case4_hotel_rewrite_v1 (applied via MCP, 2026-12-23): case 4 rewritten from the warehouse (VGC/EZG/cut.pro) to the abandoned hotel.
-- Title "The Abandoned Hotel Ritual in Capri & The Friends of Freedom / IAA Bunker" (slug capri-occult-warehouse-iaa-bunker kept, links stay valid);
-- cards ...01 (hotel, owner's map frame), ...02 (pentagram frame), ...07 (theory) rewritten, new card ...08 (SACRIFICE wall) + link ...0402000000 07 (02 -> 08).
-- Cards 03-06 (Friends of Freedom, Sharktooth, IAA black site, alien photo) untouched.
