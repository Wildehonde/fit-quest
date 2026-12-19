-- FitQuest v5.4 update. Run once in the Supabase SQL editor (safe to run again).
-- 1. Morning reminders: each device that turns reminders on stores its push address here.
-- 2. Retention counts: fitquest_retention(), readable only by the coach connector (service role)
--    and by you in the SQL editor: select * from fitquest_retention();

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
