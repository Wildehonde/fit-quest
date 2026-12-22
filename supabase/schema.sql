-- FitQuest v5 schema for Supabase (Postgres).
-- Run once in the Supabase SQL editor. Every table is owned per user and
-- protected by row-level security: a signed-in person can only see and
-- change their own rows. Claude agents use the FitQuest connector, which
-- writes only coach_notes and suggested plans.

create table public.profiles (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  display_name   text not null default '',
  weekly_goal    smallint not null default 4 check (weekly_goal between 1 and 7),
  reminder_time  time not null default '06:30',
  timezone       text not null default 'UTC',
  xp             integer not null default 0 check (xp >= 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table public.habits (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  name         text not null,
  icon         text not null default '',
  sort_order   smallint not null default 0,
  active_from  date not null default current_date,
  active_to    date,
  created_at   timestamptz not null default now()
);

create table public.checkins (
  user_id       uuid not null references auth.users(id) on delete cascade,
  day           date not null,
  status        text not null check (status in ('trained', 'rest', 'skipped')),
  session_type  text,
  habit_ids     uuid[] not null default '{}',
  xp_granted    jsonb not null default '{}',
  updated_at    timestamptz not null default now(),
  primary key (user_id, day)
);

create table public.metrics (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null,
  unit        text not null default '',
  better      text not null check (better in ('up', 'down')),
  baseline    numeric not null,
  target      numeric,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.metric_entries (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  metric_id  uuid not null references public.metrics(id) on delete cascade,
  day        date not null,
  value      numeric not null,
  created_at timestamptz not null default now()
);
create index on public.metric_entries (metric_id, day);

create table public.plans (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  week_start  date not null,                -- Monday
  days        jsonb not null,               -- {"mon":"Gym","tue":"Rest",...}
  habit_changes jsonb not null default '[]',
  status      text not null default 'suggested' check (status in ('suggested', 'accepted', 'dismissed')),
  source      text not null default 'person' check (source in ('person', 'coach')),
  created_at  timestamptz not null default now()
);
create index on public.plans (user_id, week_start);

create table public.coach_notes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  day         date not null,
  kind        text not null check (kind in ('morning', 'recap')),
  body        text not null,
  created_at  timestamptz not null default now(),
  unique (user_id, day, kind)
);

-- Row-level security: own rows only.
do $$
declare t text;
begin
  foreach t in array array['profiles','habits','checkins','metrics','metric_entries','plans','coach_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy own_rows on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- People can read coach notes but not write them; only the connector
-- (service role, which bypasses RLS) writes notes.
drop policy own_rows on public.coach_notes;
create policy read_own_notes on public.coach_notes for select to authenticated using (user_id = auth.uid());

-- Create a profile row on sign-up.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Expose the tables to the Data API. Newer Supabase projects no longer do this
-- automatically; without it every request fails with "permission denied".
-- Row-level security above still limits each person to their own rows.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on public.profiles, public.habits, public.checkins,
  public.metrics, public.metric_entries, public.plans to authenticated;
grant select on public.coach_notes to authenticated;
grant all on all tables in schema public to service_role;

-- v5.4: morning reminders and retention counts (also in v5.4.sql for existing projects).
create table if not exists public.push_subscriptions (
  endpoint    text primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  device      text not null default '',
  created_at  timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists own_rows on public.push_subscriptions;
create policy own_rows on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

-- One row per person. A day counts as active when it has trained, rest or at least one habit ticked.
-- back_day_7: active on any of days 7 to 13 after sign-up; back_day_28: any of days 28 to 34.
-- Empty (null) while the window is still open and they haven't been back yet.
create or replace function public.fitquest_retention()
returns table (person text, signed_up date, active_days int, active_last_7 int, active_last_28 int,
               back_day_7 boolean, back_day_28 boolean, last_active date)
language sql stable security definer set search_path = '' as $$
  with act as (
    select c.user_id, c.day from public.checkins c
    where c.status in ('trained', 'rest') or cardinality(c.habit_ids) > 0
  )
  select coalesce(nullif(p.display_name, ''), 'Someone'),
         p.created_at::date,
         count(a.day)::int,
         (count(a.day) filter (where a.day > current_date - 7))::int,
         (count(a.day) filter (where a.day > current_date - 28))::int,
         case when bool_or(a.day between p.created_at::date + 7 and p.created_at::date + 13) then true
              when p.created_at::date + 13 >= current_date then null else false end,
         case when bool_or(a.day between p.created_at::date + 28 and p.created_at::date + 34) then true
              when p.created_at::date + 34 >= current_date then null else false end,
         max(a.day)
  from public.profiles p
  left join act a on a.user_id = p.user_id
  group by p.user_id, p.display_name, p.created_at
  order by p.created_at;
$$;
revoke all on function public.fitquest_retention() from public, anon, authenticated;
grant execute on function public.fitquest_retention() to service_role;

-- v5.6: challenges (also in v5.6.sql for existing projects).
alter table public.profiles add column if not exists challenge jsonb;

-- v5.7: workouts, set by set (also in v5.7.sql for existing projects).
-- sets are [reps, kg]; step 0 means body weight (reps only); next is the suggested kg for next time, or null.
create table if not exists public.workouts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  day         date not null,
  started_at  timestamptz not null,
  ended_at    timestamptz not null,
  exercises   jsonb not null default '[]' check (jsonb_typeof(exercises) = 'array'),
  created_at  timestamptz not null default now()
);
create index if not exists workouts_user_day on public.workouts (user_id, day);
alter table public.workouts enable row level security;
drop policy if exists own_rows on public.workouts;
create policy own_rows on public.workouts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.workouts to authenticated;
grant all on public.workouts to service_role;

-- Saved routines (Push, Pull, Legs): added now so this file only has to be run once; the page starts using them in a later version.
-- exercises: [{"name":"Bench press","step":2.5,"sets":3,"reps":8,"kg":40}]
create table if not exists public.routines (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null,
  exercises   jsonb not null default '[]' check (jsonb_typeof(exercises) = 'array'),
  look        jsonb not null default '{}' check (jsonb_typeof(look) = 'object'),
  sort_order  smallint not null default 0,
  archived    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists routines_user on public.routines (user_id);
alter table public.routines enable row level security;
drop policy if exists own_rows on public.routines;
create policy own_rows on public.routines for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.routines to authenticated;
grant all on public.routines to service_role;
alter table public.workouts add column if not exists routine_id uuid references public.routines(id) on delete set null;
