-- FOCUS: accounts, age and parent consent.
-- Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Safe to re-run: it drops and recreates its own functions/policies (not your data).
--
-- What it sets up:
--   profiles      one row per account (student or parent), created automatically at sign-up
--   consent_log   every parent decision, kept as a record (DPDP Act: show consent was given)
--   pending_children() / decide_child()   what the parent approval page uses
-- Row Level Security: everyone can read only their own profile and change only their display name.
-- Nobody can approve their own account or change their plan from the browser.

-- ---------------------------------------------------------------- tables
create table if not exists public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  role                text not null default 'student' check (role in ('student', 'parent')),
  display_name        text check (display_name is null or char_length(display_name) between 2 and 24),
  birth_date          date,
  is_minor            boolean not null default false,
  parent_email        text,
  consent_status      text not null default 'not_needed'
                        check (consent_status in ('not_needed', 'pending', 'approved', 'declined')),
  consent_decided_at  timestamptz,
  consent_parent_id   uuid references auth.users (id) on delete set null,
  plan                text not null default 'free' check (plan in ('free', 'premium')),
  created_at          timestamptz not null default now()
);
create index if not exists profiles_parent_email_idx on public.profiles (parent_email) where parent_email is not null;

create table if not exists public.consent_log (
  id                  bigint generated always as identity primary key,
  child_id            uuid not null references auth.users (id) on delete cascade,
  parent_id           uuid references auth.users (id) on delete set null,
  parent_email        text not null,
  parent_birth_date   date not null,
  decision            text not null check (decision in ('approved', 'declined')),
  decided_at          timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.consent_log enable row level security;   -- no policies: only the functions below write it

-- ---------------------------------------------------------------- who may do what
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Spelled out, so it also works when "Automatically expose new tables" is off (recommended):
-- logged-in users may read profiles (RLS above limits that to their own) and change only the display name.
grant usage on schema public to anon, authenticated;
revoke all on public.profiles from anon;
revoke insert, update, delete on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
revoke all on public.consent_log from anon, authenticated;

-- ---------------------------------------------------------------- new accounts
-- Students sign up with display_name, birth_date and (if under 18) parent_email in their metadata.
-- Parents get an account when they sign in with the emailed code (metadata role = 'parent').
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta   jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  r      text := case when meta ->> 'role' = 'parent' then 'parent' else 'student' end;
  dob    date;
  minor  boolean := false;
  parent text;
begin
  if r = 'student' then
    begin
      dob := nullif(meta ->> 'birth_date', '')::date;
    exception when others then
      raise exception 'Please enter a valid date of birth';
    end;
    if dob is null or dob > (current_date - interval '6 years')::date or dob < (current_date - interval '100 years')::date then
      raise exception 'Please enter a valid date of birth';
    end if;
    minor := dob > (current_date - interval '18 years')::date;
    parent := lower(nullif(trim(meta ->> 'parent_email'), ''));
    if minor and (parent is null or parent = lower(new.email)) then
      raise exception 'Under 18: a parent''s email (different from yours) is needed';
    end if;
  end if;

  insert into public.profiles (id, role, display_name, birth_date, is_minor, parent_email, consent_status)
  values (
    new.id, r,
    nullif(left(trim(coalesce(meta ->> 'display_name', '')), 24), ''),
    dob, minor,
    case when minor then parent end,
    case when minor then 'pending' else 'not_needed' end
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- parent approval
-- The signed-in user's email, only if it has been verified (signing in with an emailed code verifies it)
create or replace function public.my_verified_email()
returns text
language sql
security definer
set search_path = ''
stable
as $$
  select lower(u.email) from auth.users u
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null;
$$;

-- Accounts that named the signed-in parent's email
create or replace function public.pending_children()
returns table (id uuid, display_name text, consent_status text, requested_at timestamptz)
language sql
security definer
set search_path = ''
stable
as $$
  select p.id, p.display_name, p.consent_status, p.created_at
  from public.profiles p
  where p.role = 'student'
    and p.is_minor
    and p.parent_email = public.my_verified_email()
  order by p.created_at desc;
$$;

-- The parent approves (or declines) a child's account. The parent states their own date of birth (18+).
create or replace function public.decide_child(child uuid, approve boolean, parent_birth_date date)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me     uuid := (select auth.uid());
  email  text := public.my_verified_email();
  result text := case when approve then 'approved' else 'declined' end;
begin
  if email is null then
    raise exception 'Please sign in with your verified email first';
  end if;
  if parent_birth_date is null or parent_birth_date > (current_date - interval '18 years')::date
     or parent_birth_date < (current_date - interval '110 years')::date then
    raise exception 'Only an adult (18 or older) can give consent';
  end if;

  update public.profiles
     set consent_status = result, consent_decided_at = now(), consent_parent_id = me
   where id = child and role = 'student' and is_minor and parent_email = email;
  if not found then
    raise exception 'There is no request for this account';
  end if;

  insert into public.consent_log (child_id, parent_id, parent_email, parent_birth_date, decision)
  values (child, me, email, parent_birth_date, result);
  update public.profiles set birth_date = coalesce(birth_date, parent_birth_date) where id = me and role = 'parent';
  return result;
end;
$$;

-- Whether the signed-in account may use the study tools and games (adults, or minors a parent approved)
create or replace function public.can_play()
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'student' and p.consent_status in ('not_needed', 'approved')
  );
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.my_verified_email() from public, anon;
revoke execute on function public.pending_children() from public, anon;
revoke execute on function public.decide_child(uuid, boolean, date) from public, anon;
revoke execute on function public.can_play() from public, anon;
grant execute on function public.my_verified_email() to authenticated;
grant execute on function public.pending_children() to authenticated;
grant execute on function public.decide_child(uuid, boolean, date) to authenticated;
grant execute on function public.can_play() to authenticated;
