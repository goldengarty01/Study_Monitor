-- FOCUS part 4: Premium (The Deep). Run once in Supabase (SQL Editor -> New query -> paste -> Run), after parts 1-3.
-- Safe to re-run. It only adds things.
--
-- How premium works:
--   * profiles.premium_until: premium while this is in the future. Only the payment server (Edge Functions with the
--     service role key) changes it: players can't make themselves premium.
--   * subscriptions / payments: what Razorpay told us, for support and refunds. Players can read their own.
--   * Under 18? The parent pays (a minor can't agree to a payment mandate). The subscription's payer is the parent,
--     its user is the child.
--   * deep_saves: The Deep's own cloud save, next to game_saves. Only premium accounts can write it.
-- Nothing here is a prize or a contest: premium buys content (The Deep) and features, never a chance to win money.

-- ---------------------------------------------------------------- premium on the profile
alter table public.profiles add column if not exists premium_until timestamptz;

create or replace function public.premium_of(uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.premium_until > now() from public.profiles p where p.id = uid), false);
$$;

-- Are you premium right now?
create or replace function public.is_premium()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.premium_of((select auth.uid()));
$$;

-- ---------------------------------------------------------------- subscriptions and payments (written by the server)
create table if not exists public.subscriptions (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users (id) on delete cascade,   -- who gets premium
  payer_id      uuid not null references auth.users (id) on delete cascade,   -- who pays (the same, or a parent)
  provider      text not null default 'razorpay',
  provider_id   text not null unique,                                         -- e.g. sub_XXXXXXXX
  plan_id       text,
  status        text not null default 'created',   -- created, authenticated, active, pending, halted, cancelled, completed, expired
  current_end   timestamptz,
  cancel_at_end boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists subscriptions_user on public.subscriptions (user_id);
create index if not exists subscriptions_payer on public.subscriptions (payer_id);

create table if not exists public.payments (
  id            bigint generated always as identity primary key,
  provider_id   text not null unique,                 -- e.g. pay_XXXXXXXX
  subscription  text,                                 -- provider id of the subscription
  user_id       uuid references auth.users (id) on delete set null,
  payer_id      uuid references auth.users (id) on delete set null,
  amount_paise  integer,
  currency      text,
  status        text,
  created_at    timestamptz not null default now()
);

alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;
drop policy if exists "see own subscriptions" on public.subscriptions;
create policy "see own subscriptions" on public.subscriptions for select to authenticated
  using ((select auth.uid()) in (user_id, payer_id));
drop policy if exists "see own payments" on public.payments;
create policy "see own payments" on public.payments for select to authenticated
  using ((select auth.uid()) in (user_id, payer_id));
revoke all on public.subscriptions, public.payments from anon;
revoke insert, update, delete on public.subscriptions, public.payments from authenticated;
grant select on public.subscriptions, public.payments to authenticated;

-- ---------------------------------------------------------------- The Deep's cloud save
create table if not exists public.deep_saves (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  data         jsonb not null check (pg_column_size(data) < 300000),
  updated_at   timestamptz not null default now(),
  level        integer check (level is null or level between 1 and 1000),
  level_title  text check (level_title is null or char_length(level_title) <= 80),
  sub          text check (sub is null or char_length(sub) <= 40),
  levels_done  integer check (levels_done is null or levels_done between 0 and 1000)
);
alter table public.deep_saves enable row level security;
drop policy if exists "read own deep save" on public.deep_saves;
create policy "read own deep save" on public.deep_saves for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "create own deep save" on public.deep_saves;
create policy "create own deep save" on public.deep_saves for insert to authenticated
  with check ((select auth.uid()) = user_id and public.can_play() and public.is_premium());
drop policy if exists "update own deep save" on public.deep_saves;
create policy "update own deep save" on public.deep_saves for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id and public.can_play() and public.is_premium());
revoke all on public.deep_saves from anon;
grant select, insert, update on public.deep_saves to authenticated;

-- ---------------------------------------------------------------- what the website shows
-- Your plan: premium or not, until when, the latest subscription, and whether you can buy it yourself (adults).
create or replace function public.my_plan()
returns table (is_premium boolean, premium_until timestamptz, is_minor boolean, can_buy boolean,
               sub_status text, cancel_at_end boolean, current_end timestamptz)
language sql stable security definer set search_path = '' as $$
  select public.premium_of(p.id), p.premium_until, p.is_minor, (p.role = 'student' and not p.is_minor),
         s.status, s.cancel_at_end, s.current_end
  from public.profiles p
  left join lateral (
    select s.status, s.cancel_at_end, s.current_end from public.subscriptions s
    where s.user_id = p.id order by s.created_at desc limit 1
  ) s on true
  where p.id = (select auth.uid());
$$;

-- For a parent: their approved children and whether each one has premium
create or replace function public.children_plans()
returns table (child_id uuid, name text, premium_until timestamptz, is_premium boolean, sub_status text, cancel_at_end boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name, p.premium_until, public.premium_of(p.id), s.status, s.cancel_at_end
  from public.profiles p
  left join lateral (
    select s.status, s.cancel_at_end from public.subscriptions s
    where s.user_id = p.id and s.payer_id = (select auth.uid()) order by s.created_at desc limit 1
  ) s on true
  where p.role = 'student' and p.is_minor and p.consent_status = 'approved'
    and p.parent_email = public.my_verified_email();
$$;

-- What a friend's card can show: a "Deep diver" badge, and how deep they are (only premium players have it)
create or replace function public.deep_progress(target text)
returns table (is_premium boolean, level integer, level_title text, sub text, levels_done integer)
language sql stable security definer set search_path = '' as $$
  with t as (select public.user_by_name(target) as id)
  select public.premium_of(t.id), d.level, d.level_title, d.sub, d.levels_done
  from t left join public.deep_saves d on d.user_id = t.id
  where t.id is not null
    and (t.id = (select auth.uid()) or public.are_friends(t.id, (select auth.uid())));
$$;

-- ---------------------------------------------------------------- permissions
revoke execute on function public.premium_of(uuid) from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array['public.is_premium()', 'public.my_plan()', 'public.children_plans()', 'public.deep_progress(text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
