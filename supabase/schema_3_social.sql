-- FOCUS part 3: the player portal. Player IDs, avatars, friends, friendly battles, friends' board, player cards.
-- Run once in Supabase (SQL Editor -> New query -> paste -> Run), after schema.sql and schema_2_progress.sql.
-- Safe to re-run.
--
-- Nothing here involves money or prizes: battles are for fun (and a badge).
-- Privacy: strangers only see a player's ID, avatar, level and boat. Full name, bio, streak, hours and badges are
-- for friends. Only accounts that may play (adults, or children a parent approved) can be found or befriended.

-- ---------------------------------------------------------------- profile: player ID, avatar, bio
alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists avatar text not null default 'blue';   -- avatar color (initials on it)
alter table public.profiles alter column avatar set default 'blue';
alter table public.profiles add column if not exists bio text;
do $$ begin
  alter table public.profiles add constraint profiles_username_format check (username is null or username ~ '^[a-z0-9_]{3,20}$');
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_avatar_size check (char_length(avatar) <= 16);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_bio_size check (bio is null or char_length(bio) <= 160);
exception when duplicate_object then null; end $$;
create unique index if not exists profiles_username_key on public.profiles (username);
grant update (display_name, avatar, bio) on public.profiles to authenticated;   -- the player ID goes through set_username()

-- ---------------------------------------------------------------- what the game reports next to the save
alter table public.game_saves add column if not exists level integer;          -- 1-based level you're on
alter table public.game_saves add column if not exists level_title text;
alter table public.game_saves add column if not exists boat text;
alter table public.game_saves add column if not exists levels_done integer;
do $$ begin
  alter table public.game_saves add constraint game_saves_summary_sane check (
    (level is null or level between 1 and 1000) and (levels_done is null or levels_done between 0 and 1000)
    and (level_title is null or char_length(level_title) <= 80) and (boat is null or char_length(boat) <= 40));
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- friends and battles
create table if not exists public.friendships (
  id            bigint generated always as identity primary key,
  requester     uuid not null references auth.users (id) on delete cascade,
  addressee     uuid not null references auth.users (id) on delete cascade,
  status        text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at    timestamptz not null default now(),
  responded_at  timestamptz,
  check (requester <> addressee)
);
create unique index if not exists friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));

create table if not exists public.battles (
  id          bigint generated always as identity primary key,
  challenger  uuid not null references auth.users (id) on delete cascade,
  opponent    uuid not null references auth.users (id) on delete cascade,
  days        integer not null check (days in (1, 3, 7)),
  status      text not null default 'pending' check (status in ('pending', 'active', 'declined', 'cancelled')),
  start_day   date,
  end_day     date,
  created_at  timestamptz not null default now(),
  check (challenger <> opponent)
);

alter table public.friendships enable row level security;
alter table public.battles enable row level security;
drop policy if exists "see own friendships" on public.friendships;
create policy "see own friendships" on public.friendships for select to authenticated
  using ((select auth.uid()) in (requester, addressee));
drop policy if exists "see own battles" on public.battles;
create policy "see own battles" on public.battles for select to authenticated
  using ((select auth.uid()) in (challenger, opponent));
revoke all on public.friendships, public.battles from anon;
revoke insert, update, delete on public.friendships, public.battles from authenticated;   -- only through the functions below
grant select on public.friendships, public.battles to authenticated;

-- ---------------------------------------------------------------- helpers
create or replace function public.playable(uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
                 where p.id = uid and p.role = 'student' and p.consent_status in ('not_needed', 'approved'));
$$;

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friendships f
                 where f.status = 'accepted' and least(f.requester, f.addressee) = least(a, b)
                   and greatest(f.requester, f.addressee) = greatest(a, b));
$$;

create or replace function public.user_by_name(name text)
returns uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p where p.username = lower(trim(name));
$$;

-- Days in a row with 30+ focused minutes, counting from today (or yesterday if today isn't done yet)
create or replace function public.streak_of(uid uuid)
returns integer language plpgsql stable security definer set search_path = '' as $$
declare d date := public.india_today(); n integer := 0;
begin
  if not exists (select 1 from public.study_days s where s.user_id = uid and s.day = d and s.seconds >= 1800) then d := d - 1; end if;
  while exists (select 1 from public.study_days s where s.user_id = uid and s.day = d and s.seconds >= 1800) loop
    n := n + 1; d := d - 1;
  end loop;
  return n;
end;
$$;

create or replace function public.minutes_between(uid uuid, first_day date, last_day date)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(sum(s.seconds), 0)::integer / 60 from public.study_days s
  where s.user_id = uid and s.day between first_day and last_day;
$$;

-- Battles a player has won (finished, with more minutes than the other player)
create or replace function public.battles_won(uid uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.battles b
  where b.status = 'active' and b.end_day < public.india_today() and uid in (b.challenger, b.opponent)
    and public.minutes_between(uid, b.start_day, b.end_day)
        > public.minutes_between(case when uid = b.challenger then b.opponent else b.challenger end, b.start_day, b.end_day);
$$;

-- Weeks (before this one) a player finished in the top 2
create or replace function public.champion_weeks(uid uuid)
returns integer language sql stable security definer set search_path = '' as $$
  with weekly as (
    select s.user_id, date_trunc('week', s.day) as wk, sum(s.seconds) as secs
    from public.study_days s
    where s.day < date_trunc('week', public.india_today())::date
    group by s.user_id, date_trunc('week', s.day)
    having sum(s.seconds) >= 60
  ), ranked as (
    select w.user_id, rank() over (partition by w.wk order by w.secs desc) as r from weekly w where public.playable(w.user_id)
  )
  select count(*)::integer from ranked r where r.user_id = uid and r.r <= 2;
$$;

-- ---------------------------------------------------------------- your player ID
create or replace function public.set_username(name text)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); clean text := lower(trim(coalesce(name, '')));
begin
  if clean !~ '^[a-z0-9_]{3,20}$' then
    raise exception 'A player ID is 3 to 20 letters, numbers or _ (no spaces)';
  end if;
  if exists (select 1 from public.profiles p where p.username = clean and p.id <> me) then
    raise exception 'That player ID is taken, try another';
  end if;
  update public.profiles set username = clean where id = me;
  return clean;
end;
$$;

-- ---------------------------------------------------------------- finding players and friends
create or replace function public.search_players(q text)
returns table (username text, name text, avatar text, level integer, relation text)
language sql stable security definer set search_path = '' as $$
  select p.username, public.short_name(p.display_name), p.avatar, g.level,
         case when public.are_friends(p.id, (select auth.uid())) then 'friend'
              when exists (select 1 from public.friendships f where f.status = 'pending'
                           and f.requester = (select auth.uid()) and f.addressee = p.id) then 'outgoing'
              when exists (select 1 from public.friendships f where f.status = 'pending'
                           and f.requester = p.id and f.addressee = (select auth.uid())) then 'incoming'
              else 'none' end
  from public.profiles p
  left join public.game_saves g on g.user_id = p.id
  where p.username like lower(trim(q)) || '%' and char_length(trim(q)) >= 2
    and p.id <> (select auth.uid()) and public.playable(p.id)
  order by p.username
  limit 10;
$$;

create or replace function public.send_friend_request(target text)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); other uuid := public.user_by_name(target); existing public.friendships;
begin
  if not public.playable(me) then raise exception 'Not allowed'; end if;
  if other is null or not public.playable(other) then raise exception 'No player with that ID'; end if;
  if other = me then raise exception 'That''s you!'; end if;
  select * into existing from public.friendships f
   where least(f.requester, f.addressee) = least(me, other) and greatest(f.requester, f.addressee) = greatest(me, other);
  if found then
    if existing.status = 'accepted' then return 'already friends'; end if;
    if existing.requester = other then   -- they already asked you: that's a yes
      update public.friendships set status = 'accepted', responded_at = now() where id = existing.id;
      return 'accepted';
    end if;
    return 'already sent';
  end if;
  insert into public.friendships (requester, addressee) values (me, other);
  return 'sent';
end;
$$;

create or replace function public.respond_friend_request(request_id bigint, accept boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if accept then
    update public.friendships set status = 'accepted', responded_at = now()
     where id = request_id and addressee = me and status = 'pending';
  else
    delete from public.friendships where id = request_id and addressee = me and status = 'pending';
  end if;
  if not found then raise exception 'That request is gone'; end if;
  return case when accept then 'accepted' else 'declined' end;
end;
$$;

-- Unfriend, or take back a request you sent
create or replace function public.remove_friend(target text)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); other uuid := public.user_by_name(target);
begin
  delete from public.friendships f
   where least(f.requester, f.addressee) = least(me, other) and greatest(f.requester, f.addressee) = greatest(me, other);
  return 'removed';
end;
$$;

-- Your friends and requests, with what friends can see of each other
create or replace function public.my_friends()
returns table (request_id bigint, relation text, username text, name text, avatar text, level integer, boat text,
               streak integer, week_minutes integer)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select f.id, f.status, f.requester, case when f.requester = (select auth.uid()) then f.addressee else f.requester end as other
    from public.friendships f where (select auth.uid()) in (f.requester, f.addressee)
  )
  select m.id,
         case when m.status = 'accepted' then 'friend' when m.requester = (select auth.uid()) then 'outgoing' else 'incoming' end,
         p.username,
         case when m.status = 'accepted' then p.display_name else public.short_name(p.display_name) end,
         p.avatar, g.level, g.boat,
         case when m.status = 'accepted' then public.streak_of(p.id) end,
         case when m.status = 'accepted' then public.minutes_between(p.id, date_trunc('week', public.india_today())::date, public.india_today()) end
  from mine m
  join public.profiles p on p.id = m.other
  left join public.game_saves g on g.user_id = p.id
  order by m.status, p.username;
$$;

-- A player's card: everything for yourself and your friends, the basics for everyone else
create or replace function public.player_card(target text)
returns table (username text, name text, avatar text, bio text, level integer, level_title text, boat text,
               levels_done integer, streak integer, total_minutes integer, week_minutes integer,
               champion_weeks integer, battles_won integer, is_me boolean, is_friend boolean)
language sql stable security definer set search_path = '' as $$
  with t as (select public.user_by_name(target) as id), v as (
    select t.id, t.id = (select auth.uid()) as me, public.are_friends(t.id, (select auth.uid())) as fr from t
  )
  select p.username,
         case when v.me or v.fr then p.display_name else public.short_name(p.display_name) end,
         p.avatar,
         case when v.me or v.fr then p.bio end,
         g.level, g.level_title, g.boat, g.levels_done,
         case when v.me or v.fr then public.streak_of(p.id) end,
         case when v.me or v.fr then (select coalesce(sum(s.seconds), 0)::integer / 60 from public.study_days s where s.user_id = p.id) end,
         case when v.me or v.fr then public.minutes_between(p.id, date_trunc('week', public.india_today())::date, public.india_today()) end,
         case when v.me or v.fr then public.champion_weeks(p.id) end,
         case when v.me or v.fr then public.battles_won(p.id) end,
         v.me, v.fr
  from v
  join public.profiles p on p.id = v.id
  left join public.game_saves g on g.user_id = p.id
  where public.playable(p.id) or v.me;
$$;

-- This week (or an earlier week) for you and your friends
create or replace function public.friends_board(weeks_ago integer default 0)
returns table (place integer, username text, name text, avatar text, minutes integer, is_me boolean)
language sql stable security definer set search_path = '' as $$
  with bounds as (
    select (date_trunc('week', public.india_today()) - make_interval(weeks => greatest(weeks_ago, 0)))::date as monday
  ), people as (
    select (select auth.uid()) as id
    union
    select case when f.requester = (select auth.uid()) then f.addressee else f.requester end
    from public.friendships f where f.status = 'accepted' and (select auth.uid()) in (f.requester, f.addressee)
  ), scores as (
    select pe.id, public.minutes_between(pe.id, b.monday, b.monday + 6) as minutes from people pe, bounds b
  )
  select (rank() over (order by s.minutes desc))::integer, p.username, p.display_name, p.avatar, s.minutes,
         s.id = (select auth.uid())
  from scores s join public.profiles p on p.id = s.id
  order by s.minutes desc;
$$;

-- The weekly top 10 for everyone, like weekly_board() but with player IDs and avatars (so names open player cards)
create or replace function public.world_board(weeks_ago integer default 0)
returns table (place integer, username text, name text, avatar text, minutes integer, is_me boolean)
language sql stable security definer set search_path = '' as $$
  with bounds as (
    select (date_trunc('week', public.india_today()) - make_interval(weeks => greatest(weeks_ago, 0)))::date as monday
  ), week as (
    select s.user_id, sum(s.seconds) as secs
    from public.study_days s, bounds b
    where s.day >= b.monday and s.day < b.monday + 7
    group by s.user_id
  )
  select (rank() over (order by w.secs desc))::integer, p.username, public.short_name(p.display_name), p.avatar,
         (w.secs / 60)::integer, w.user_id = (select auth.uid())
  from week w join public.profiles p on p.id = w.user_id
  where public.playable(w.user_id) and w.secs >= 60
  order by w.secs desc
  limit 10;
$$;

-- ---------------------------------------------------------------- friendly battles
create or replace function public.challenge(target text, days integer)
returns bigint language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); other uuid := public.user_by_name(target); new_id bigint;
begin
  if days not in (1, 3, 7) then raise exception 'A battle lasts 1, 3 or 7 days'; end if;
  if other is null or not public.are_friends(me, other) then raise exception 'You can only challenge friends'; end if;
  if exists (select 1 from public.battles b
             where least(b.challenger, b.opponent) = least(me, other) and greatest(b.challenger, b.opponent) = greatest(me, other)
               and (b.status = 'pending' or (b.status = 'active' and b.end_day >= public.india_today()))) then
    raise exception 'You already have a battle with this friend';
  end if;
  insert into public.battles (challenger, opponent, days) values (me, other, days) returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.respond_battle(battle_id bigint, accept boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  update public.battles
     set status = case when accept then 'active' else 'declined' end,
         start_day = case when accept then public.india_today() end,
         end_day = case when accept then public.india_today() + days - 1 end
   where id = battle_id and opponent = me and status = 'pending';
  if not found then raise exception 'That challenge is gone'; end if;
  return case when accept then 'started' else 'declined' end;
end;
$$;

create or replace function public.cancel_battle(battle_id bigint)
returns text language plpgsql security definer set search_path = '' as $$
begin
  update public.battles set status = 'cancelled' where id = battle_id and challenger = (select auth.uid()) and status = 'pending';
  if not found then raise exception 'That challenge can''t be cancelled'; end if;
  return 'cancelled';
end;
$$;

create or replace function public.my_battles()
returns table (id bigint, i_challenged boolean, username text, name text, avatar text, days integer, status text,
               start_day date, end_day date, my_minutes integer, their_minutes integer, result text)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select b.*, case when b.challenger = (select auth.uid()) then b.opponent else b.challenger end as other
    from public.battles b where (select auth.uid()) in (b.challenger, b.opponent)
      and b.created_at > now() - interval '60 days'
  ), scored as (
    select m.*,
           case when m.status = 'active' then public.minutes_between((select auth.uid()), m.start_day, least(m.end_day, public.india_today())) end as mine_m,
           case when m.status = 'active' then public.minutes_between(m.other, m.start_day, least(m.end_day, public.india_today())) end as theirs_m,
           m.status = 'active' and m.end_day < public.india_today() as finished
    from mine m
  )
  select s.id, s.challenger = (select auth.uid()), p.username, p.display_name, p.avatar, s.days,
         case when s.finished then 'finished' else s.status end,
         s.start_day, s.end_day, s.mine_m, s.theirs_m,
         case when not s.finished then null when s.mine_m > s.theirs_m then 'won' when s.mine_m < s.theirs_m then 'lost' else 'draw' end
  from scored s join public.profiles p on p.id = s.other
  order by (s.status = 'pending') desc, s.finished, s.created_at desc;
$$;

-- ---------------------------------------------------------------- permissions
do $$
declare f text;
begin
  foreach f in array array[
    'public.playable(uuid)', 'public.are_friends(uuid, uuid)', 'public.user_by_name(text)', 'public.streak_of(uuid)',
    'public.minutes_between(uuid, date, date)', 'public.battles_won(uuid)', 'public.champion_weeks(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);   -- internal helpers
  end loop;
  foreach f in array array[
    'public.set_username(text)', 'public.search_players(text)', 'public.send_friend_request(text)',
    'public.respond_friend_request(bigint, boolean)', 'public.remove_friend(text)', 'public.my_friends()',
    'public.player_card(text)', 'public.friends_board(integer)', 'public.world_board(integer)', 'public.challenge(text, integer)',
    'public.respond_battle(bigint, boolean)', 'public.cancel_battle(bigint)', 'public.my_battles()'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
