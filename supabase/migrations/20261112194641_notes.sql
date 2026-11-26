-- Private profile-isolated Notes table for NEXUS Workspace
-- Safe to re-run (idempotent)

create table if not exists public.notes (
  id text primary key default ('note-' || substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default 'Untitled note',
  content text not null default '',
  folder text not null default 'Personal',
  tags text[] not null default '{}',
  color text not null default 'slate',
  pinned boolean not null default false,
  archived boolean not null default false,
  project_id text references public.projects(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists notes_user_id_updated_at_idx
  on public.notes (user_id, pinned desc, updated_at desc);

create index if not exists notes_user_id_folder_idx
  on public.notes (user_id, folder);

drop trigger if exists notes_touch on public.notes;
create trigger notes_touch
  before update on public.notes
  for each row execute function public.touch_updated_at();

grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.notes to authenticated;

alter table public.notes enable row level security;

drop policy if exists "Own notes only" on public.notes;
create policy "Own notes only" on public.notes
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.notes;
    exception
      when duplicate_object then null;
    end;
  end if;
end $$;

notify pgrst, 'reload schema';

