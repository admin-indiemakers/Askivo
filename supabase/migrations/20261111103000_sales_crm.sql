-- Sales CRM module: Companies, Contacts, Pipeline Deals/Leads, and Activities/Reminders.
-- Reuses public.projects, public.members, public.user_roles, and existing RBAC helper functions.

-- 1. Companies
create table if not exists public.crm_companies (
  id text primary key default ('comp-' || substr(md5(random()::text), 1, 8)),
  name text not null,
  industry text not null default 'Technology',
  company_size text not null default '11-50',
  website text not null default '',
  project_id text references public.projects(id) on delete set null,
  owner_id text references public.members(id) on delete set null,
  primary_contact_id text,
  onboarding_status text not null default 'new_lead'
    check (onboarding_status in ('new_lead','in_progress','proposal','onboarding','closed_won','onboarded')),
  onboarding_progress integer not null default 0 check (onboarding_progress >= 0 and onboarding_progress <= 100),
  onboarding_checklist jsonb not null default '[]',
  notes text not null default '',
  last_activity_at timestamptz not null default now(),
  created_by text references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists crm_companies_name_project_uidx
  on public.crm_companies (lower(name), coalesce(project_id, ''));
create index if not exists crm_companies_project_idx on public.crm_companies(project_id);

-- 2. Contacts
create table if not exists public.crm_contacts (
  id text primary key default ('cnt-' || substr(md5(random()::text), 1, 8)),
  name text not null,
  company_id text references public.crm_companies(id) on delete set null,
  project_id text references public.projects(id) on delete set null,
  designation text not null default '',
  email text not null default '',
  phone text not null default '',
  status text not null default 'active' check (status in ('active','nurturing','customer','inactive')),
  owner_id text references public.members(id) on delete set null,
  last_contacted_at timestamptz,
  notes text not null default '',
  created_by text references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists crm_contacts_email_company_uidx
  on public.crm_contacts (lower(email), coalesce(company_id, '')) where email <> '';
create index if not exists crm_contacts_company_idx on public.crm_contacts(company_id);
create index if not exists crm_contacts_project_idx on public.crm_contacts(project_id);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'crm_companies_primary_contact_fkey'
  ) then
    alter table public.crm_companies
      add constraint crm_companies_primary_contact_fkey
      foreign key (primary_contact_id) references public.crm_contacts(id) on delete set null;
  end if;
end $$;

-- 3. Deals & Leads (Pipeline)
create table if not exists public.crm_deals (
  id text primary key default ('deal-' || substr(md5(random()::text), 1, 8)),
  title text not null,
  kind text not null default 'deal' check (kind in ('lead','deal')),
  stage text not null default 'new_lead'
    check (stage in ('new_lead','in_progress','proposal','closed_won','closed_lost')),
  value numeric(14,2) not null default 0 check (value >= 0),
  currency text not null default 'INR',
  company_id text references public.crm_companies(id) on delete set null,
  contact_id text references public.crm_contacts(id) on delete set null,
  project_id text references public.projects(id) on delete set null,
  assignee_id text references public.members(id) on delete set null,
  reporter_id text references public.members(id) on delete set null,
  follow_up_date date not null default (current_date + 3),
  priority text not null default 'medium' check (priority in ('low','medium','high','urgent')),
  source text not null default '',
  notes text not null default '',
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_deals_project_idx on public.crm_deals(project_id);
create index if not exists crm_deals_company_idx on public.crm_deals(company_id);
create index if not exists crm_deals_assignee_idx on public.crm_deals(assignee_id);

-- 4. Activities & Reminders
create table if not exists public.crm_activities (
  id text primary key default ('act-' || substr(md5(random()::text), 1, 8)),
  type text not null default 'call' check (type in ('call','meeting','email','follow_up')),
  title text not null,
  description text not null default '',
  project_id text references public.projects(id) on delete set null,
  company_id text references public.crm_companies(id) on delete set null,
  contact_id text references public.crm_contacts(id) on delete set null,
  deal_id text references public.crm_deals(id) on delete set null,
  owner_id text references public.members(id) on delete set null,
  activity_at timestamptz not null default now(),
  due_date timestamptz,
  reminder_at timestamptz,
  is_reminder boolean not null default false,
  completed boolean not null default false,
  completed_at timestamptz,
  outcome text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_activities_project_idx on public.crm_activities(project_id);
create index if not exists crm_activities_company_idx on public.crm_activities(company_id);
create index if not exists crm_activities_contact_idx on public.crm_activities(contact_id);
create index if not exists crm_activities_deal_idx on public.crm_activities(deal_id);

-- Updated-at triggers (reusing public.touch_updated_at from 0000_nexus_workspace.sql)
drop trigger if exists crm_companies_touch on public.crm_companies;
create trigger crm_companies_touch before update on public.crm_companies
  for each row execute function public.touch_updated_at();

drop trigger if exists crm_contacts_touch on public.crm_contacts;
create trigger crm_contacts_touch before update on public.crm_contacts
  for each row execute function public.touch_updated_at();

drop trigger if exists crm_deals_touch on public.crm_deals;
create trigger crm_deals_touch before update on public.crm_deals
  for each row execute function public.touch_updated_at();

drop trigger if exists crm_activities_touch on public.crm_activities;
create trigger crm_activities_touch before update on public.crm_activities
  for each row execute function public.touch_updated_at();

-- Grants & Row-Level Security
revoke all on public.crm_companies, public.crm_contacts, public.crm_deals, public.crm_activities from anon;
grant select, insert, update, delete on public.crm_companies, public.crm_contacts, public.crm_deals, public.crm_activities to authenticated;
grant all on public.crm_companies, public.crm_contacts, public.crm_deals, public.crm_activities to service_role;

alter table public.crm_companies enable row level security;
alter table public.crm_contacts enable row level security;
alter table public.crm_deals enable row level security;
alter table public.crm_activities enable row level security;

-- Companies RLS
drop policy if exists "Team can see CRM companies" on public.crm_companies;
create policy "Team can see CRM companies" on public.crm_companies
  for select to authenticated using (true);

drop policy if exists "Members create CRM companies" on public.crm_companies;
create policy "Members create CRM companies" on public.crm_companies
  for insert to authenticated with check (
    public.is_manager(auth.uid())
    or owner_id is null
    or owner_id = public.current_member_id()
    or created_by = public.current_member_id()
  );

drop policy if exists "Managers or owners update CRM companies" on public.crm_companies;
create policy "Managers or owners update CRM companies" on public.crm_companies
  for update to authenticated
  using (
    public.is_manager(auth.uid())
    or owner_id = public.current_member_id()
    or created_by = public.current_member_id()
  )
  with check (
    public.is_manager(auth.uid())
    or owner_id is null
    or owner_id = public.current_member_id()
    or created_by = public.current_member_id()
  );

drop policy if exists "Managers delete CRM companies" on public.crm_companies;
create policy "Managers delete CRM companies" on public.crm_companies
  for delete to authenticated using (public.is_manager(auth.uid()));

-- Contacts RLS
drop policy if exists "Team can see CRM contacts" on public.crm_contacts;
create policy "Team can see CRM contacts" on public.crm_contacts
  for select to authenticated using (true);

drop policy if exists "Members create CRM contacts" on public.crm_contacts;
create policy "Members create CRM contacts" on public.crm_contacts
  for insert to authenticated with check (
    public.is_manager(auth.uid())
    or owner_id is null
    or owner_id = public.current_member_id()
    or created_by = public.current_member_id()
  );

drop policy if exists "Managers or owners update CRM contacts" on public.crm_contacts;
create policy "Managers or owners update CRM contacts" on public.crm_contacts
  for update to authenticated
  using (
    public.is_manager(auth.uid())
    or owner_id = public.current_member_id()
    or created_by = public.current_member_id()
  )
  with check (
    public.is_manager(auth.uid())
    or owner_id is null
    or owner_id = public.current_member_id()
    or created_by = public.current_member_id()
  );

drop policy if exists "Managers delete CRM contacts" on public.crm_contacts;
create policy "Managers delete CRM contacts" on public.crm_contacts
  for delete to authenticated using (public.is_manager(auth.uid()));

-- Deals & Leads RLS
drop policy if exists "Team can see CRM deals" on public.crm_deals;
create policy "Team can see CRM deals" on public.crm_deals
  for select to authenticated using (true);

drop policy if exists "Managers or self create CRM deals" on public.crm_deals;
create policy "Managers or self create CRM deals" on public.crm_deals
  for insert to authenticated with check (
    public.is_manager(auth.uid())
    or assignee_id is null
    or assignee_id = public.current_member_id()
    or reporter_id = public.current_member_id()
  );

drop policy if exists "Managers or involved update CRM deals" on public.crm_deals;
create policy "Managers or involved update CRM deals" on public.crm_deals
  for update to authenticated
  using (
    public.is_manager(auth.uid())
    or assignee_id = public.current_member_id()
    or reporter_id = public.current_member_id()
  )
  with check (
    public.is_manager(auth.uid())
    or assignee_id is null
    or assignee_id = public.current_member_id()
    or reporter_id = public.current_member_id()
  );

drop policy if exists "Managers delete CRM deals" on public.crm_deals;
create policy "Managers delete CRM deals" on public.crm_deals
  for delete to authenticated using (public.is_manager(auth.uid()));

-- Activities & Reminders RLS
drop policy if exists "Team can see CRM activities" on public.crm_activities;
create policy "Team can see CRM activities" on public.crm_activities
  for select to authenticated using (true);

drop policy if exists "Members create CRM activities" on public.crm_activities;
create policy "Members create CRM activities" on public.crm_activities
  for insert to authenticated with check (
    public.is_manager(auth.uid())
    or owner_id is null
    or owner_id = public.current_member_id()
  );

drop policy if exists "Managers or owners update CRM activities" on public.crm_activities;
create policy "Managers or owners update CRM activities" on public.crm_activities
  for update to authenticated
  using (
    public.is_manager(auth.uid())
    or owner_id is null
    or owner_id = public.current_member_id()
  )
  with check (
    public.is_manager(auth.uid())
    or owner_id is null
    or owner_id = public.current_member_id()
  );

drop policy if exists "Managers or owners delete CRM activities" on public.crm_activities;
create policy "Managers or owners delete CRM activities" on public.crm_activities
  for delete to authenticated using (
    public.is_manager(auth.uid())
    or owner_id = public.current_member_id()
  );

-- Realtime sync
do $$
declare
  tbl text;
begin
  foreach tbl in array array['crm_companies','crm_contacts','crm_deals','crm_activities'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;

notify pgrst, 'reload schema';

