-- Testing Workspace (upgraded from Beacon): Issues, Comments, History, GitHub Connections & Storage
-- Safe to re-run (idempotent)

create table if not exists public.testing_issues (
  id text primary key,
  issue_key text not null,
  project_id text not null references public.projects(id) on delete cascade,
  title text not null,
  description text not null default '',
  category text not null default 'UI/UX',
  priority text not null default 'P2',
  severity text not null default 'Major',
  status text not null default 'open',
  assignee_id text,
  reporter_id text,
  due_date text,
  steps_to_reproduce text not null default '',
  expected_result text not null default '',
  actual_result text not null default '',
  reproducibility text not null default 'Always',
  environment text not null default '',
  browser text not null default '',
  device text not null default '',
  os text not null default '',
  app_version text not null default '',
  affected_module text not null default '',
  url text not null default '',
  labels text[] not null default '{}',
  attachments jsonb not null default '[]'::jsonb,
  related_task_ids text[] not null default '{}',
  related_issue_ids text[] not null default '{}',
  duplicate_of_id text,
  github_issue_number integer,
  github_issue_url text,
  github_sync_status text not null default 'not_linked',
  github_pr_url text,
  github_branch text,
  status_reason text not null default '',
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists testing_issues_project_idx
  on public.testing_issues (project_id, updated_at desc);

create index if not exists testing_issues_status_idx
  on public.testing_issues (status, priority);

drop trigger if exists testing_issues_touch on public.testing_issues;
create trigger testing_issues_touch
  before update on public.testing_issues
  for each row execute function public.touch_updated_at();

create table if not exists public.testing_issue_comments (
  id text primary key,
  issue_id text not null references public.testing_issues(id) on delete cascade,
  author_id text,
  body text not null,
  mentions text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists testing_issue_comments_issue_idx
  on public.testing_issue_comments (issue_id, created_at asc);

create table if not exists public.testing_issue_history (
  id text primary key,
  issue_id text not null references public.testing_issues(id) on delete cascade,
  actor_id text,
  action text not null,
  from_value text,
  to_value text,
  reason text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists testing_issue_history_issue_idx
  on public.testing_issue_history (issue_id, created_at desc);

create table if not exists public.testing_github_connections (
  project_id text primary key references public.projects(id) on delete cascade,
  repo_owner text not null default '',
  repo_name text not null default '',
  sync_mode text not null default 'manual',
  auto_create_github_issues boolean not null default false,
  auto_sync_comments boolean not null default true,
  status_label_map jsonb not null default '{}'::jsonb,
  connected boolean not null default false,
  last_synced_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);

grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.testing_issues to authenticated;
grant select, insert, update, delete on table public.testing_issue_comments to authenticated;
grant select, insert, update, delete on table public.testing_issue_history to authenticated;
grant select, insert, update, delete on table public.testing_github_connections to authenticated;

alter table public.testing_issues enable row level security;
alter table public.testing_issue_comments enable row level security;
alter table public.testing_issue_history enable row level security;
alter table public.testing_github_connections enable row level security;

drop policy if exists "Team can view testing issues" on public.testing_issues;
create policy "Team can view testing issues" on public.testing_issues
  for select to authenticated using (true);

drop policy if exists "Team can create testing issues" on public.testing_issues;
create policy "Team can create testing issues" on public.testing_issues
  for insert to authenticated with check (true);

drop policy if exists "Team can update testing issues" on public.testing_issues;
create policy "Team can update testing issues" on public.testing_issues
  for update to authenticated using (true) with check (true);

drop policy if exists "Team can delete testing issues" on public.testing_issues;
create policy "Team can delete testing issues" on public.testing_issues
  for delete to authenticated using (true);

drop policy if exists "Team can view testing comments" on public.testing_issue_comments;
create policy "Team can view testing comments" on public.testing_issue_comments
  for select to authenticated using (true);

drop policy if exists "Team can create testing comments" on public.testing_issue_comments;
create policy "Team can create testing comments" on public.testing_issue_comments
  for insert to authenticated with check (true);

drop policy if exists "Team can view testing history" on public.testing_issue_history;
create policy "Team can view testing history" on public.testing_issue_history
  for select to authenticated using (true);

drop policy if exists "Team can create testing history" on public.testing_issue_history;
create policy "Team can create testing history" on public.testing_issue_history
  for insert to authenticated with check (true);

drop policy if exists "Team can manage github connections" on public.testing_github_connections;
create policy "Team can manage github connections" on public.testing_github_connections
  for all to authenticated using (true) with check (true);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.testing_issues;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.testing_issue_comments;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.testing_issue_history;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

notify pgrst, 'reload schema';
