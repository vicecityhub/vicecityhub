-- 25_remove_highlights.sql
-- Owner decision 2026-12-23 (docs/decisions/ADR-0007-remove-date-dynasty8-highlights.md): the Highlights section and its phone-code
-- device login are removed. The wall never received a post (0 rows in highlights, highlight_likes, highlight_reports, device_logins),
-- and the Restream auto-clips function `restream-highlights` never existed in production although a cron job kept calling it.
-- History of what is removed here: 11_highlights.sql (13_restream_highlights.sql is not in the repository, the tables exist in production).
-- Checked before running (read-only): no views, foreign keys from other tables, foreign policies or foreign triggers depend on these objects;
-- the only dependants are the two cron jobs and the two storage policies below.
-- Every statement is idempotent. Order matters: cron jobs first (device-logins-gc would fail the moment device_logins is dropped).
--
-- NOT done by SQL (Supabase blocks deleting storage rows and buckets from SQL), do it in the dashboard:
--   * Storage -> bucket "highlights": delete the one orphan PNG (uploaded 2026-10-25, no database row), then delete the bucket itself.
--   * Edge Functions -> "device-login": replaced by a 410 stub on 2026-12-26, delete it.

-- 1. cron jobs of the removed features
select cron.unschedule(jobid) from cron.job where jobname in ('vch-restream-highlights', 'device-logins-gc');

-- 2. storage policies of the bucket; the bucket stops serving files (private)
drop policy if exists highlights_obj_insert on storage.objects;
drop policy if exists highlights_obj_delete on storage.objects;
update storage.buckets set public = false where id = 'highlights';

-- 3. tables (the likes/reports children go with highlights through cascade), then their trigger functions
drop table if exists public.highlight_reports, public.highlight_likes, public.highlights, public.device_logins cascade;
drop table if exists public.restream_hot_windows, public.restream_projects, public.restream_state, public.restream_oauth cascade;
drop function if exists public.highlights_before_insert();
drop function if exists public.highlight_likes_count();
drop function if exists public.highlight_reports_auto_hide();
