-- Documents upload, metadata, storage bucket, and RLS migration for NEXUS Workspace
-- Safe to re-run (idempotent)

alter table public.docs
  add column if not exists description text not null default '',
  add column if not exists content text not null default '',
  add column if not exists doc_type text not null default 'doc',
  add column if not exists category text not null default 'General',
  add column if not exists file_name text,
  add column if not exists file_path text,
  add column if not exists mime_type text,
  add column if not exists file_size bigint,
  add column if not exists created_at timestamptz not null default now();

create index if not exists docs_project_updated_idx
  on public.docs (project_id, updated_at desc);

drop trigger if exists docs_touch on public.docs;
create trigger docs_touch
  before update on public.docs
  for each row execute function public.touch_updated_at();

grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.docs to authenticated;

alter table public.docs enable row level security;

drop policy if exists "Team can see docs" on public.docs;
create policy "Team can see docs" on public.docs
  for select to authenticated
  using (true);

drop policy if exists "Team can create docs" on public.docs;
create policy "Team can create docs" on public.docs
  for insert to authenticated
  with check (true);

drop policy if exists "Team can update docs" on public.docs;
create policy "Team can update docs" on public.docs
  for update to authenticated
  using (true)
  with check (true);

-- Helper function: is_admin (if not already defined)
create or replace function public.is_admin(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = 'admin')
$$;

drop policy if exists "Admins or authors can delete docs" on public.docs;
create policy "Admins or authors can delete docs" on public.docs
  for delete to authenticated
  using (
    public.has_role(auth.uid(), 'admin')
    or author_id = public.current_member_id()
    or author_id is null
  );

-- Private workspace-docs Storage bucket (50 MB max per file)
insert into storage.buckets (id, name, public, file_size_limit)
values ('workspace-docs', 'workspace-docs', false, 52428800)
on conflict (id) do update
set file_size_limit = excluded.file_size_limit;

drop policy if exists "Authenticated users can read workspace docs" on storage.objects;
create policy "Authenticated users can read workspace docs" on storage.objects
  for select to authenticated
  using (bucket_id = 'workspace-docs');

drop policy if exists "Authenticated users can upload workspace docs" on storage.objects;
create policy "Authenticated users can upload workspace docs" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'workspace-docs');

drop policy if exists "Authenticated users can update workspace docs" on storage.objects;
create policy "Authenticated users can update workspace docs" on storage.objects
  for update to authenticated
  using (bucket_id = 'workspace-docs')
  with check (bucket_id = 'workspace-docs');

drop policy if exists "Authenticated users can delete workspace docs" on storage.objects;
create policy "Authenticated users can delete workspace docs" on storage.objects
  for delete to authenticated
  using (bucket_id = 'workspace-docs');

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.docs;
    exception
      when duplicate_object then null;
    end;
  end if;
end $$;

notify pgrst, 'reload schema';

