-- ---------------------------------------------------------------------------
-- Projects: leave / half days / extra days, marked per date
--
-- Run once: Supabase Dashboard → SQL Editor → New query → Run. Safe to re-run.
-- Only adds one column; existing data is not touched.
--
-- Holds only the dates that differ from the normal calendar, as the part of
-- the day that was worked: 0 = leave, 0.5 = half day, 1 = worked (on an off day).
--   {"2026-12-17": 0.5, "2026-12-23": 0, "2026-12-27": 1}
-- ---------------------------------------------------------------------------

alter table public.projects
  add column if not exists day_log jsonb not null default '{}'::jsonb;

alter table public.projects drop constraint if exists projects_day_log_object;
alter table public.projects
  add constraint projects_day_log_object check (jsonb_typeof(day_log) = 'object');

-- refresh the API so it sees the new column right away
notify pgrst, 'reload schema';
