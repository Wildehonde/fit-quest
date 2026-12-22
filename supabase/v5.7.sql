-- FitQuest v5.7 update. Run once in the Supabase SQL editor (safe to run again).
-- One row per finished workout. exercises: [{"name":"Leg press","step":5,"sets":[[10,100],[10,100]],"next":105}]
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
