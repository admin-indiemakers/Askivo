-- Calendar events & team meetings table for NEXUS Workspace
-- Safe to re-run (idempotent)

create table if not exists public.calendar_events (
  id text primary key default ('event-' || substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
  title text not null default 'Team Meeting',
  description text not null default '',
  start_time timestamptz not null,
  end_time timestamptz not null,
  date text not null,
  project_id text references public.projects(id) on delete set null,
  created_by text references public.members(id) on delete set null,
  attendee_ids text[] not null default '{}',
  location text not null default '',
  meeting_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists calendar_events_date_idx on public.calendar_events (date, start_time);
create index if not exists calendar_events_project_idx on public.calendar_events (project_id);

drop trigger if exists calendar_events_touch on public.calendar_events;
create trigger calendar_events_touch
  before update on public.calendar_events
  for each row execute function public.touch_updated_at();

grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.calendar_events to authenticated;

alter table public.calendar_events enable row level security;

drop policy if exists "Team can read events" on public.calendar_events;
create policy "Team can read events" on public.calendar_events
  for select to authenticated
  using (true);

drop policy if exists "Team can create events" on public.calendar_events;
create policy "Team can create events" on public.calendar_events
  for insert to authenticated
  with check (true);

drop policy if exists "Team can update events" on public.calendar_events;
create policy "Team can update events" on public.calendar_events
  for update to authenticated
  using (true)
  with check (true);

drop policy if exists "Team can delete events" on public.calendar_events;
create policy "Team can delete events" on public.calendar_events
  for delete to authenticated
  using (true);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.calendar_events;
    exception
      when duplicate_object then null;
    end;
  end if;
end $$;

notify pgrst, 'reload schema';

