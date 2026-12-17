-- FitQuest friends (phase 4). Run once in the Supabase SQL editor, after schema.sql.
-- Safe to run again.
--
-- How it works:
-- * Everyone gets a private invite code. Opening fit-quest/?invite=CODE and
--   pressing Join links the two people both ways.
-- * Friends see only a small snapshot: level, streak and sessions this week.
--   Nothing else (habits, numbers, notes) is ever shared.
-- * The snapshot is shared only while share_with_friends is on. It is off by
--   default; joining or sending an invite asks the person to turn it on.
-- * Friends cannot read each other's tables. The board comes from
--   friends_board(), which returns only the snapshot fields.

alter table public.profiles
  add column if not exists invite_code text unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  add column if not exists share_with_friends boolean not null default false,
  add column if not exists shared_stats jsonb;   -- {level, streak, sessions, goal, week_start, day}, written by the app

create table if not exists public.friend_links (
  user_id    uuid not null references auth.users(id) on delete cascade,
  friend_id  uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);
alter table public.friend_links enable row level security;
drop policy if exists read_own_links on public.friend_links;
create policy read_own_links on public.friend_links for select to authenticated using (user_id = auth.uid());
grant select on public.friend_links to authenticated;
grant all on public.friend_links to service_role;

-- Who is behind an invite code, so the page can say who invited you.
drop function if exists public.invite_owner(text);
create function public.invite_owner(code text) returns table (name text, linked boolean)
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(p.display_name, ''), 'A friend'),
         exists (select 1 from public.friend_links l where l.user_id = auth.uid() and l.friend_id = p.user_id)
  from public.profiles p
  where p.invite_code = code and p.user_id <> auth.uid()
$$;

-- Join through an invite: link both ways and turn sharing on for the joiner.
create or replace function public.accept_invite(code text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); them uuid; nm text;
begin
  if me is null then raise exception 'not signed in'; end if;
  select p.user_id, coalesce(nullif(p.display_name, ''), 'A friend') into them, nm
    from public.profiles p where p.invite_code = code;
  if them is null or them = me then return null; end if;
  if (select count(*) from public.friend_links where user_id = me) >= 50 then raise exception 'too many friends'; end if;
  insert into public.friend_links (user_id, friend_id) values (me, them), (them, me) on conflict do nothing;
  update public.profiles set share_with_friends = true where user_id = me;
  return nm;
end $$;

-- Friends board: name always (so you know who is linked), the snapshot only if they share.
create or replace function public.friends_board()
returns table (friend_id uuid, name text, sharing boolean, stats jsonb)
language sql stable security definer set search_path = '' as $$
  select p.user_id, coalesce(nullif(p.display_name, ''), 'Friend'), p.share_with_friends,
         case when p.share_with_friends then p.shared_stats end
  from public.friend_links l join public.profiles p on p.user_id = l.friend_id
  where l.user_id = auth.uid()
  order by l.created_at
$$;

-- Unfriend: removes the link both ways.
create or replace function public.remove_friend(fid uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.friend_links
  where (user_id = auth.uid() and friend_id = fid) or (user_id = fid and friend_id = auth.uid())
$$;

revoke execute on function public.invite_owner(text), public.accept_invite(text),
  public.friends_board(), public.remove_friend(uuid) from public, anon;
grant execute on function public.invite_owner(text), public.accept_invite(text),
  public.friends_board(), public.remove_friend(uuid) to authenticated;
