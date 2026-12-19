-- Investigations: the Virtual Evidence Board (cases, clue cards, red-string links, comments, votes, detective ranks).
-- Applied as migration `investigations_v1`. Docs: docs/INVESTIGATIONS.md
--
-- Write model (who may change what):
--   * investigations                    : public read; written ONLY by service_role (the daily agent / the owner). No user policies exist.
--   * evidence_items (source 'agent')   : written ONLY by service_role.
--   * evidence_items (source 'user')    : insert / edit / delete by the author. Counters, author and source are locked by trigger + column grants.
--   * card position (coords_x/coords_y) : collaborative board. Only the RPC move_evidence_card() can change it, for any signed-in player,
--                                         clamped to the board bounds and rate limited (240 moves per user per minute).
--   * board_links, investigation_comments, evidence_votes : the author / voter writes and deletes their own rows.
-- Public (anon) read on all five tables. Nothing else is granted to anon.

-- ───────────────────────── tables ─────────────────────────

create table if not exists public.investigations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (char_length(title) between 5 and 160),
  region text not null check (region in ('Vice City','Leonida Keys','Grassrivers','Port Gellhorn','Ambrosia','Mount Kalaga','Statewide')),
  status text not null default 'open' check (status in ('open','in_progress','confirmed','debunked')),
  spoiler_level text not null default 'none' check (spoiler_level in ('none','ending')),
  summary text not null default '',
  agent_verdict text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists investigations_status_idx on public.investigations (status, updated_at desc);

create table if not exists public.evidence_items (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references public.investigations(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null default '',
  source_type text not null default 'user' check (source_type in ('agent','user')),
  verification_tag text not null check (verification_tag in ('CONFIRMED IN-GAME','DEV WORD','THEORY')),
  item_type text not null check (item_type in ('screenshot','blueprint','note','location')),
  title text not null check (char_length(title) between 3 and 120),
  description text not null default '' check (char_length(description) <= 4000),
  media_url text,
  source_url text,
  drawing_json jsonb,
  coords_x double precision not null default 0,
  coords_y double precision not null default 0,
  map_coords text check (map_coords is null or char_length(map_coords) <= 160),
  upvotes_count integer not null default 0,
  disputes_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint evidence_agent_has_no_author check (source_type = 'user' or author_id is null),
  constraint evidence_urls_are_http check (
    (media_url is null or media_url ~* '^https://') and (source_url is null or source_url ~* '^https?://')
  ),
  constraint evidence_drawing_size check (drawing_json is null or pg_column_size(drawing_json) <= 262144)
);
create index if not exists evidence_by_case_idx on public.evidence_items (investigation_id, created_at);
create index if not exists evidence_by_author_idx on public.evidence_items (author_id) where author_id is not null;

create table if not exists public.board_links (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references public.investigations(id) on delete cascade,
  from_item_id uuid not null references public.evidence_items(id) on delete cascade,
  to_item_id uuid not null references public.evidence_items(id) on delete cascade,
  label text not null default '' check (char_length(label) <= 60),
  author_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint board_links_no_self check (from_item_id <> to_item_id)
);
create index if not exists board_links_by_case_idx on public.board_links (investigation_id);
create index if not exists board_links_from_idx on public.board_links (from_item_id);
create index if not exists board_links_to_idx on public.board_links (to_item_id);
-- one string per pair, in either direction
create unique index if not exists board_links_pair_uidx on public.board_links
  (least(from_item_id, to_item_id), greatest(from_item_id, to_item_id));

create table if not exists public.investigation_comments (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references public.investigations(id) on delete cascade,
  evidence_item_id uuid references public.evidence_items(id) on delete cascade,
  parent_id uuid references public.investigation_comments(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists inv_comments_case_idx on public.investigation_comments (investigation_id, created_at);
create index if not exists inv_comments_item_idx on public.investigation_comments (evidence_item_id, created_at);
create index if not exists inv_comments_parent_idx on public.investigation_comments (parent_id);

create table if not exists public.evidence_votes (
  id uuid primary key default gen_random_uuid(),
  evidence_item_id uuid not null references public.evidence_items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  vote_type text not null check (vote_type in ('confirm','dispute')),
  created_at timestamptz not null default now(),
  unique (evidence_item_id, user_id)
);
create index if not exists evidence_votes_user_idx on public.evidence_votes (user_id);

-- small log behind the move_evidence_card() rate limit
create table if not exists public.evidence_move_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  moved_at timestamptz not null default now()
);
create index if not exists evidence_move_log_idx on public.evidence_move_log (user_id, moved_at desc);

-- ───────────────────────── helpers ─────────────────────────

create or replace function public.inv_display_name(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif((select display_name from public.player_profiles where user_id = p_user), ''),
                  'Player-' || substr(replace(p_user::text, '-', ''), 1, 4));
$$;
revoke all on function public.inv_display_name(uuid) from public, anon, authenticated;

create or replace function public.inv_is_service() returns boolean
language sql stable as $$
  -- only the PostgREST service key counts. current_user is useless here: inside SECURITY DEFINER triggers it is always the owner.
  select coalesce(auth.role(), '') = 'service_role';
$$;
revoke all on function public.inv_is_service() from public, anon, authenticated;

-- ───────────────────────── triggers ─────────────────────────

create or replace function public.evidence_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.upvotes_count := 0;
  new.disputes_count := 0;
  if new.source_type = 'user' then
    if new.author_id is distinct from auth.uid() and not public.inv_is_service() then
      raise exception 'author_mismatch: a clue is always filed under your own account';
    end if;
    if (select count(*) from public.evidence_items where author_id = new.author_id and created_at > now() - interval '24 hours') >= 30 then
      raise exception 'daily_limit: at most 30 clues per 24 hours';
    end if;
    new.author_name := public.inv_display_name(new.author_id);
    if new.media_url is not null and position('/investigation-evidence/' || new.author_id::text || '/' in new.media_url) = 0 then
      raise exception 'media_not_yours: upload the image through the evidence studio first';
    end if;
  else
    new.author_name := coalesce(nullif(new.author_name, ''), 'Hub Analyst Desk');
  end if;
  new.coords_x := greatest(-5000, least(5000, new.coords_x));
  new.coords_y := greatest(-5000, least(5000, new.coords_y));
  return new;
end $$;
drop trigger if exists evidence_bi on public.evidence_items;
create trigger evidence_bi before insert on public.evidence_items for each row execute function public.evidence_before_insert();

create or replace function public.evidence_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- the service key may change anything; so may other triggers (the vote counter recount runs at trigger depth 2)
  if public.inv_is_service() or pg_trigger_depth() > 1 then
    new.updated_at := now();
    return new;
  end if;
  -- players can never change who owns a clue, where it came from, or its vote counters
  new.id := old.id;
  new.investigation_id := old.investigation_id;
  new.author_id := old.author_id;
  new.author_name := old.author_name;
  new.source_type := old.source_type;
  new.created_at := old.created_at;
  new.upvotes_count := old.upvotes_count;
  new.disputes_count := old.disputes_count;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists evidence_bu on public.evidence_items;
create trigger evidence_bu before update on public.evidence_items for each row execute function public.evidence_before_update();

-- a new clue bumps the case so "recently active" sorting works
create or replace function public.evidence_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.investigations set updated_at = now() where id = new.investigation_id;
  return null;
end $$;
drop trigger if exists evidence_ai on public.evidence_items;
create trigger evidence_ai after insert on public.evidence_items for each row execute function public.evidence_after_insert();

create or replace function public.links_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare ok_count integer;
begin
  select count(*) into ok_count from public.evidence_items
    where id in (new.from_item_id, new.to_item_id) and investigation_id = new.investigation_id;
  if ok_count <> 2 then
    raise exception 'link_scope: both cards must belong to this case';
  end if;
  if not public.inv_is_service() then
    if new.author_id is distinct from auth.uid() then
      raise exception 'author_mismatch: a string is always tied under your own account';
    end if;
    if (select count(*) from public.board_links where author_id = new.author_id and created_at > now() - interval '24 hours') >= 100 then
      raise exception 'daily_limit: at most 100 strings per 24 hours';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists board_links_bi on public.board_links;
create trigger board_links_bi before insert on public.board_links for each row execute function public.links_before_insert();

create or replace function public.comments_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare par record; depth integer := 0; cur uuid;
begin
  if new.author_id is distinct from auth.uid() and not public.inv_is_service() then
    raise exception 'author_mismatch: comments are posted under your own account';
  end if;
  if (select count(*) from public.investigation_comments where author_id = new.author_id and created_at > now() - interval '24 hours') >= 80 then
    raise exception 'daily_limit: at most 80 comments per 24 hours';
  end if;
  if new.evidence_item_id is not null and not exists (
    select 1 from public.evidence_items where id = new.evidence_item_id and investigation_id = new.investigation_id) then
    raise exception 'comment_scope: that clue is not part of this case';
  end if;
  if new.parent_id is not null then
    select investigation_id, evidence_item_id into par from public.investigation_comments where id = new.parent_id;
    if not found or par.investigation_id <> new.investigation_id or par.evidence_item_id is distinct from new.evidence_item_id then
      raise exception 'comment_scope: a reply must stay in its parent thread';
    end if;
    cur := new.parent_id;
    while cur is not null and depth < 8 loop
      depth := depth + 1;
      select parent_id into cur from public.investigation_comments where id = cur;
    end loop;
    if depth >= 4 then
      raise exception 'thread_depth: replies nest at most four levels deep';
    end if;
  end if;
  new.body := btrim(new.body);
  new.author_name := public.inv_display_name(new.author_id);
  return new;
end $$;
drop trigger if exists comments_bi on public.investigation_comments;
create trigger comments_bi before insert on public.investigation_comments for each row execute function public.comments_before_insert();

create or replace function public.comments_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.id := old.id; new.investigation_id := old.investigation_id; new.evidence_item_id := old.evidence_item_id;
  new.parent_id := old.parent_id; new.author_id := old.author_id; new.author_name := old.author_name; new.created_at := old.created_at;
  new.body := btrim(new.body);
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists comments_bu on public.investigation_comments;
create trigger comments_bu before update on public.investigation_comments for each row execute function public.comments_before_update();

-- votes: the counters on evidence_items are recounted from evidence_votes inside the same statement, so they cannot drift
create or replace function public.votes_sync_counts() returns trigger
language plpgsql security definer set search_path = public as $$
declare ids uuid[];
begin
  ids := case tg_op when 'INSERT' then array[new.evidence_item_id]
                    when 'DELETE' then array[old.evidence_item_id]
                    else array[old.evidence_item_id, new.evidence_item_id] end;
  update public.evidence_items e set
    upvotes_count = (select count(*) from public.evidence_votes v where v.evidence_item_id = e.id and v.vote_type = 'confirm'),
    disputes_count = (select count(*) from public.evidence_votes v where v.evidence_item_id = e.id and v.vote_type = 'dispute')
  where e.id = any(ids);
  return null;
end $$;
drop trigger if exists evidence_votes_sync on public.evidence_votes;
create trigger evidence_votes_sync after insert or update or delete on public.evidence_votes for each row execute function public.votes_sync_counts();

create or replace function public.votes_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.evidence_item_id := old.evidence_item_id; new.user_id := old.user_id;
  end if;
  if exists (select 1 from public.evidence_items where id = new.evidence_item_id and author_id = new.user_id) then
    raise exception 'own_clue: you cannot vote on your own clue';
  end if;
  return new;
end $$;
drop trigger if exists evidence_votes_bw on public.evidence_votes;
create trigger evidence_votes_bw before insert or update on public.evidence_votes for each row execute function public.votes_before_write();

-- ───────────────────────── RPC: move a card ─────────────────────────

create or replace function public.move_evidence_card(item_id uuid, new_x double precision, new_y double precision)
returns table (id uuid, coords_x double precision, coords_y double precision)
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'auth_required: sign in to rearrange the board'; end if;
  if new_x is null or new_y is null or new_x <> new_x or new_y <> new_y then raise exception 'bad_position'; end if;
  delete from public.evidence_move_log where moved_at < now() - interval '2 minutes';
  if (select count(*) from public.evidence_move_log where user_id = uid and moved_at > now() - interval '1 minute') >= 240 then
    raise exception 'rate_limited: easy on the cork board, detective';
  end if;
  insert into public.evidence_move_log (user_id) values (uid);
  return query
    update public.evidence_items e
       set coords_x = greatest(-5000, least(5000, new_x)), coords_y = greatest(-5000, least(5000, new_y))
     where e.id = item_id
    returning e.id, e.coords_x, e.coords_y;
  if not found then raise exception 'not_found: that card is gone'; end if;
end $$;
revoke all on function public.move_evidence_card(uuid, double precision, double precision) from public, anon;
grant execute on function public.move_evidence_card(uuid, double precision, double precision) to authenticated;

-- ───────────────────────── detective ranks ─────────────────────────
-- points = 3 per clue filed + 10 per confirmed clue + 15 per blueprint + 2 per net upvote (never negative) + 1 per comment
--   "confirmed clue" = a player clue tagged CONFIRMED IN-GAME whose confirms outnumber its disputes.
create or replace function public.get_detective_leaderboard(p_limit integer default 20, p_user uuid default null)
returns table (
  user_id uuid, display_name text, avatar_url text, points bigint, clues bigint,
  confirmed_clues bigint, blueprints bigint, net_votes bigint, comments bigint, rank_position bigint
)
language sql stable security definer set search_path = public as $$
  with ev as (
    select e.author_id as uid,
           count(*) as clues,
           count(*) filter (where e.verification_tag = 'CONFIRMED IN-GAME' and e.upvotes_count > e.disputes_count) as confirmed,
           count(*) filter (where e.item_type = 'blueprint') as blueprints,
           coalesce(sum(e.upvotes_count - e.disputes_count), 0) as net
    from public.evidence_items e
    where e.source_type = 'user' and e.author_id is not null
    group by e.author_id
  ), cm as (
    select c.author_id as uid, count(*) as n from public.investigation_comments c group by c.author_id
  ), people as (
    select uid from ev union select uid from cm
  ), scored as (
    select p.uid,
           coalesce(ev.clues, 0) as clues, coalesce(ev.confirmed, 0) as confirmed, coalesce(ev.blueprints, 0) as blueprints,
           coalesce(ev.net, 0) as net, coalesce(cm.n, 0) as comments,
           coalesce(ev.clues, 0) * 3 + coalesce(ev.confirmed, 0) * 10 + coalesce(ev.blueprints, 0) * 15
             + greatest(coalesce(ev.net, 0), 0) * 2 + coalesce(cm.n, 0) as points
    from people p left join ev on ev.uid = p.uid left join cm on cm.uid = p.uid
  ), ranked as (
    select s.*, row_number() over (order by s.points desc, s.confirmed desc, s.uid) as pos from scored s
  )
  select r.uid, public.inv_display_name(r.uid), (select pp.avatar_url from public.player_profiles pp where pp.user_id = r.uid),
         r.points::bigint, r.clues::bigint, r.confirmed::bigint, r.blueprints::bigint, r.net::bigint, r.comments::bigint, r.pos::bigint
  from ranked r
  where (p_user is null and r.pos <= greatest(1, least(coalesce(p_limit, 20), 100))) or r.uid = p_user
  order by r.pos;
$$;
revoke all on function public.get_detective_leaderboard(integer, uuid) from public;
grant execute on function public.get_detective_leaderboard(integer, uuid) to anon, authenticated;

-- ───────────────────────── RLS and grants ─────────────────────────

alter table public.investigations enable row level security;
alter table public.evidence_items enable row level security;
alter table public.board_links enable row level security;
alter table public.investigation_comments enable row level security;
alter table public.evidence_votes enable row level security;
alter table public.evidence_move_log enable row level security;  -- no policies: only the security definer RPC touches it

revoke all on public.investigations, public.evidence_items, public.board_links, public.investigation_comments,
              public.evidence_votes, public.evidence_move_log from anon, authenticated;
grant select on public.investigations, public.evidence_items, public.board_links, public.investigation_comments, public.evidence_votes to anon, authenticated;
grant insert, delete on public.evidence_items, public.board_links, public.investigation_comments, public.evidence_votes to authenticated;
-- column-level UPDATE: coordinates are deliberately absent (they move through move_evidence_card only)
grant update (verification_tag, item_type, title, description, media_url, source_url, drawing_json, map_coords) on public.evidence_items to authenticated;
grant update (label) on public.board_links to authenticated;
grant update (body) on public.investigation_comments to authenticated;
grant update (vote_type) on public.evidence_votes to authenticated;

drop policy if exists investigations_read on public.investigations;
create policy investigations_read on public.investigations for select to anon, authenticated using (true);

drop policy if exists evidence_read on public.evidence_items;
create policy evidence_read on public.evidence_items for select to anon, authenticated using (true);
drop policy if exists evidence_insert on public.evidence_items;
create policy evidence_insert on public.evidence_items for insert to authenticated
  with check (source_type = 'user' and author_id = auth.uid());
drop policy if exists evidence_update on public.evidence_items;
create policy evidence_update on public.evidence_items for update to authenticated
  using (source_type = 'user' and author_id = auth.uid()) with check (source_type = 'user' and author_id = auth.uid());
drop policy if exists evidence_delete on public.evidence_items;
create policy evidence_delete on public.evidence_items for delete to authenticated
  using (source_type = 'user' and author_id = auth.uid());

drop policy if exists links_read on public.board_links;
create policy links_read on public.board_links for select to anon, authenticated using (true);
drop policy if exists links_insert on public.board_links;
create policy links_insert on public.board_links for insert to authenticated with check (author_id = auth.uid());
drop policy if exists links_update on public.board_links;
create policy links_update on public.board_links for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
drop policy if exists links_delete on public.board_links;
create policy links_delete on public.board_links for delete to authenticated using (author_id = auth.uid());

drop policy if exists inv_comments_read on public.investigation_comments;
create policy inv_comments_read on public.investigation_comments for select to anon, authenticated using (true);
drop policy if exists inv_comments_insert on public.investigation_comments;
create policy inv_comments_insert on public.investigation_comments for insert to authenticated with check (author_id = auth.uid());
drop policy if exists inv_comments_update on public.investigation_comments;
create policy inv_comments_update on public.investigation_comments for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
drop policy if exists inv_comments_delete on public.investigation_comments;
create policy inv_comments_delete on public.investigation_comments for delete to authenticated using (author_id = auth.uid());

drop policy if exists votes_read on public.evidence_votes;
create policy votes_read on public.evidence_votes for select to anon, authenticated using (true);
drop policy if exists votes_insert on public.evidence_votes;
create policy votes_insert on public.evidence_votes for insert to authenticated with check (user_id = auth.uid());
drop policy if exists votes_update on public.evidence_votes;
create policy votes_update on public.evidence_votes for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists votes_delete on public.evidence_votes;
create policy votes_delete on public.evidence_votes for delete to authenticated using (user_id = auth.uid());

-- ───────────────────────── storage ─────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('investigation-evidence', 'investigation-evidence', true, 10485760, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists inv_evidence_obj_insert on storage.objects;
create policy inv_evidence_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'investigation-evidence' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists inv_evidence_obj_delete on storage.objects;
create policy inv_evidence_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'investigation-evidence' and (storage.foldername(name))[1] = auth.uid()::text);

-- ───────────────────────── hardening (Supabase advisor follow-up) ─────────────────────────
-- Trigger functions are never meant to be called through /rest/v1/rpc. Trigger firing does not need EXECUTE, so revoking is safe.
alter function public.inv_is_service() set search_path = public;
revoke all on function public.evidence_before_insert(), public.evidence_before_update(), public.evidence_after_insert(),
  public.links_before_insert(), public.comments_before_insert(), public.comments_before_update(),
  public.votes_sync_counts(), public.votes_before_write() from public, anon, authenticated;
