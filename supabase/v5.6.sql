-- FitQuest v5.6 update. Run once in the Supabase SQL editor (safe to run again).
-- The challenge you've started (length, mode, start day) and the ones you've finished.
alter table public.profiles add column if not exists challenge jsonb;
