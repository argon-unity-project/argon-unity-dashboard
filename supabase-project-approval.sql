-- ---------------------------------------------------------------------------
-- Projects: anyone can request one, an admin approves it
--
-- Run this whole file once: Supabase Dashboard → SQL Editor → New query → Run.
-- Safe to re-run. Existing projects stay as they are and count as approved.
--
--   * Admin adds a project         → approved right away, as before
--   * Leader / developer requests  → game name + start date only, for themselves
--   * The project ID (ARGN00231…) is created when an admin approves. Until then
--     the row has a temporary REQ-… id that the dashboard never shows.
--   * Only an admin can approve or change a request. This is enforced here in
--     the database, not just hidden in the page.
--
-- Also adds projects.holidays, so this is the only file that needs to be run.
-- ---------------------------------------------------------------------------

begin;

-- 1. Columns ---------------------------------------------------------------
alter table public.projects
  add column if not exists holidays integer not null default 0;
alter table public.projects drop constraint if exists projects_holidays_nonneg;
alter table public.projects
  add constraint projects_holidays_nonneg check (holidays >= 0);

-- default true = every existing project is already approved
alter table public.projects
  add column if not exists approved boolean not null default true;
alter table public.projects
  add column if not exists created_by text references public.developers(id) on delete set null;

-- 2. Next catalog ID (requests don't count) ----------------------------------
create or replace function public.next_project_id()
returns text language plpgsql security definer set search_path = public as
$$
begin
  -- one at a time, so two approvals can never get the same ID
  perform pg_advisory_xact_lock(hashtext('argon_next_project_id'));
  return (
    select 'ARGN' || lpad((coalesce(max(nullif(regexp_replace(id, '\D', '', 'g'), '')::int), 0) + 1)::text, 5, '0')
    from projects where approved
  );
end $$;
revoke execute on function public.next_project_id() from public, anon;
grant execute on function public.next_project_id() to authenticated;

-- 3. Guard ---------------------------------------------------------------------
create or replace function public.guard_project_approval()
returns trigger language plpgsql set search_path = public as
$$
begin
  -- approving a request gives it its real ID (whoever does it)
  if tg_op = 'UPDATE' and new.approved and not old.approved
     and (auth.uid() is null or my_role() = 'admin') then
    new.id := next_project_id();
  end if;

  -- SQL editor / service role (no signed-in user): nothing else to check
  if auth.uid() is null then
    return new;
  end if;

  if my_role() = 'admin' then
    if tg_op = 'INSERT' then
      new.created_by := my_dev_id();
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- a request carries only the name and start date; the rest is filled in here
    new.id           := 'REQ-' || gen_random_uuid();
    new.approved     := false;
    new.created_by   := my_dev_id();
    new.developer_id := my_dev_id();
    new.created_at   := now();
    new.status       := 'in_progress';
    new.end_date     := null;
    new.lead_id      := null;
    new.remarks      := '';
    new.holidays     := 0;
  else
    new.id         := old.id;
    new.approved   := old.approved;
    new.created_by := old.created_by;
    new.lead_id    := old.lead_id;
  end if;
  return new;
end $$;

drop trigger if exists guard_project_approval on public.projects;
create trigger guard_project_approval
  before insert or update on public.projects
  for each row execute function public.guard_project_approval();

-- 4. Who may add / edit ------------------------------------------------------
drop policy if exists proj_insert on public.projects;
create policy proj_insert on public.projects
  for insert to authenticated
  with check (
    my_role() = 'admin'
    or (
      my_role() in ('leader', 'developer')
      and approved = false
      and created_by = my_dev_id()
      and start_date is not null
    )
  );

-- Requests: admin only. Approved projects: admin, or the leader in charge (as before).
drop policy if exists proj_update on public.projects;
create policy proj_update on public.projects
  for update to authenticated
  using (my_role() = 'admin' or (my_role() = 'leader' and lead_id = my_dev_id() and approved))
  with check (my_role() = 'admin' or (my_role() = 'leader' and lead_id = my_dev_id() and approved));

commit;

-- refresh the API so it sees the new columns right away
notify pgrst, 'reload schema';
