-- FOCUS part 2: cloud save, focused study minutes, streaks and the weekly board.
-- Run once in Supabase (SQL Editor -> New query -> paste -> Run), after schema.sql. Safe to re-run.
--
--   game_saves     your island, saved to your account (one row per person, only you can read/write it)
--   study_days     focused seconds per person per day (India time). Only add_focus() writes it, and it
--                  never accepts more time than has really passed since the last report.
--   add_focus()    the game reports focused study time (every minute or so)
--   my_stats()     streak, today, this week, your weekly rank
--   weekly_board() the top 10 of a week (short names only: "Pranav K.")
-- A day counts for the streak with 30 focused minutes.

-- ---------------------------------------------------------------- cloud save
create table if not exists public.game_saves (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  data        jsonb not null check (pg_column_size(data) < 300000),
  updated_at  timestamptz not null default now()
);
alter table public.game_saves enable row level security;

drop policy if exists "read own save" on public.game_saves;
create policy "read own save" on public.game_saves
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "create own save" on public.game_saves;
create policy "create own save" on public.game_saves
  for insert to authenticated with check ((select auth.uid()) = user_id and public.can_play());
drop policy if exists "update own save" on public.game_saves;
create policy "update own save" on public.game_saves
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id and public.can_play());

revoke all on public.game_saves from anon;
grant select, insert, update on public.game_saves to authenticated;

-- ---------------------------------------------------------------- study time
create table if not exists public.study_days (
  user_id      uuid not null references auth.users (id) on delete cascade,
  day          date not null,
  seconds      integer not null default 0 check (seconds between 0 and 86400),
  last_report  timestamptz,
  primary key (user_id, day)
);
create index if not exists study_days_day_idx on public.study_days (day);
alter table public.study_days enable row level security;

drop policy if exists "read own days" on public.study_days;
create policy "read own days" on public.study_days
  for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.study_days from anon;
revoke insert, update, delete on public.study_days from authenticated;
grant select on public.study_days to authenticated;

create or replace function public.india_today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

-- Add focused seconds to today. At most 5 minutes per report, never more than the time that has
-- really passed since the previous report, and at most 12 hours a day.
create or replace function public.add_focus(secs integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me     uuid := (select auth.uid());
  today  date := public.india_today();
  last   timestamptz;
  total  integer;
begin
  if me is null or not public.can_play() then
    raise exception 'Not allowed';
  end if;
  secs := least(greatest(coalesce(secs, 0), 0), 300);
  select max(d.last_report) into last from public.study_days d where d.user_id = me;
  if last is not null then
    secs := least(secs, ceil(extract(epoch from (now() - last)))::integer + 5);
  end if;
  insert into public.study_days as d (user_id, day, seconds, last_report)
  values (me, today, secs, now())
  on conflict (user_id, day) do update
    set seconds = least(d.seconds + excluded.seconds, 12 * 3600), last_report = now()
  returning d.seconds into total;
  return total;
end;
$$;

-- "Pranav Kumar Ray" -> "Pranav K."
create or replace function public.short_name(full_name text)
returns text language sql immutable set search_path = '' as $$
  select case
    when coalesce(trim(full_name), '') = '' then 'Student'
    when position(' ' in trim(full_name)) = 0 then trim(full_name)
    else split_part(trim(full_name), ' ', 1) || ' ' || upper(left(split_part(trim(full_name), ' ', 2), 1)) || '.'
  end;
$$;

-- Your streak (days in a row with 30+ focused minutes, counting from today or yesterday),
-- today's and this week's minutes, and your rank this week.
create or replace function public.my_stats()
returns table (streak integer, today_minutes integer, week_minutes integer, week_rank integer, goal_minutes integer)
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  me     uuid := (select auth.uid());
  today  date := public.india_today();
  monday date := date_trunc('week', public.india_today())::date;
  d      date;
  n      integer := 0;
  goal   integer := 30 * 60;
begin
  if not exists (select 1 from public.study_days s where s.user_id = me and s.day = today and s.seconds >= goal) then
    d := today - 1;   -- today isn't done yet: the streak still counts up to yesterday
  else
    d := today;
  end if;
  while exists (select 1 from public.study_days s where s.user_id = me and s.day = d and s.seconds >= goal) loop
    n := n + 1;
    d := d - 1;
  end loop;

  return query
  with week as (
    select s.user_id, sum(s.seconds) as secs
    from public.study_days s
    where s.day >= monday
    group by s.user_id
  ), ranked as (
    select w.user_id, w.secs, rank() over (order by w.secs desc)::integer as r from week w
  )
  select n,
         coalesce((select s.seconds from public.study_days s where s.user_id = me and s.day = today), 0) / 60,
         coalesce((select r.secs from ranked r where r.user_id = me), 0)::integer / 60,
         (select r.r from ranked r where r.user_id = me),
         goal / 60;
end;
$$;

-- The top 10 of a week (0 = this week, 1 = last week). Short names only, and only accounts that may
-- play (adults, or children a parent approved).
create or replace function public.weekly_board(weeks_ago integer default 0)
returns table (place integer, name text, minutes integer, is_me boolean)
language sql
security definer
set search_path = ''
stable
as $$
  with bounds as (
    select (date_trunc('week', public.india_today()) - make_interval(weeks => greatest(weeks_ago, 0)))::date as monday
  ), week as (
    select s.user_id, sum(s.seconds) as secs
    from public.study_days s, bounds b
    where s.day >= b.monday and s.day < b.monday + 7
    group by s.user_id
  )
  select (rank() over (order by w.secs desc))::integer, public.short_name(p.display_name), (w.secs / 60)::integer,
         w.user_id = (select auth.uid())
  from week w
  join public.profiles p on p.id = w.user_id
  where p.role = 'student' and p.consent_status in ('not_needed', 'approved') and w.secs >= 60
  order by w.secs desc
  limit 10;
$$;

revoke execute on function public.add_focus(integer) from public, anon;
revoke execute on function public.my_stats() from public, anon;
revoke execute on function public.weekly_board(integer) from public, anon;
grant execute on function public.add_focus(integer) to authenticated;
grant execute on function public.my_stats() to authenticated;
grant execute on function public.weekly_board(integer) to authenticated;
grant execute on function public.short_name(text) to authenticated;
grant execute on function public.india_today() to authenticated;
