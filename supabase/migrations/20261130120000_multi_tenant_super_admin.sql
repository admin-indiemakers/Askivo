-- ============================================================================
-- Askivo Multi-Tenant SaaS & Super Admin Platform Migration
-- Safely preserves existing workspace data under 'ws-default' while isolating
-- all tenants via workspace_id + strict RLS + Super Admin governance layer.
-- ============================================================================

create extension if not exists pgcrypto;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. Platform Admins (Strictly separated from Company Admins)
-- ----------------------------------------------------------------------------
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'super_admin' check (role in ('super_admin', 'support_admin')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  mfa_enabled boolean not null default false,
  last_login_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.platform_admins to authenticated;
grant all on public.platform_admins to service_role;
alter table public.platform_admins enable row level security;

create or replace function public.is_platform_staff(_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.platform_admins pa
    where pa.user_id = coalesce(_user_id, auth.uid())
      and pa.status = 'active'
  );
$$;

create or replace function public.is_super_admin(_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.platform_admins pa
    where pa.user_id = coalesce(_user_id, auth.uid())
      and pa.role = 'super_admin'
      and pa.status = 'active'
  );
$$;

drop policy if exists "Platform staff read platform_admins" on public.platform_admins;
create policy "Platform staff read platform_admins"
  on public.platform_admins for select to authenticated
  using (user_id = auth.uid() or public.is_platform_staff(auth.uid()));

drop policy if exists "Super admins manage platform_admins" on public.platform_admins;
create policy "Super admins manage platform_admins"
  on public.platform_admins for all to authenticated
  using (public.is_super_admin(auth.uid()))
  with check (public.is_super_admin(auth.uid()));

-- Secure bootstrap RPC callable ONLY from SQL Editor (postgres) or service_role
create or replace function public.bootstrap_super_admin(_email text)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid;
begin
  select id into v_uid
  from auth.users
  where lower(email) = lower(trim(_email))
  limit 1;

  if v_uid is null then
    raise exception 'Auth user with email % not found', _email;
  end if;

  insert into public.platform_admins (user_id, role, status)
  values (v_uid, 'super_admin', 'active')
  on conflict (user_id) do update
  set role = 'super_admin', status = 'active';

  return v_uid;
end;
$$;

revoke all on function public.bootstrap_super_admin(text) from public, anon, authenticated;
grant execute on function public.bootstrap_super_admin(text) to service_role;

-- ----------------------------------------------------------------------------
-- 2. Platform User Profiles (Account status, active tracking, session control)
-- ----------------------------------------------------------------------------
create table if not exists public.platform_user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  status text not null default 'active' check (status in ('active', 'suspended')),
  suspended_at timestamptz,
  suspension_reason text not null default '',
  last_active_at timestamptz,
  session_revoked_after timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select, insert, update on public.platform_user_profiles to authenticated;
grant all on public.platform_user_profiles to service_role;
alter table public.platform_user_profiles enable row level security;

drop trigger if exists platform_user_profiles_touch on public.platform_user_profiles;
create trigger platform_user_profiles_touch
  before update on public.platform_user_profiles
  for each row execute function public.touch_updated_at();

insert into public.platform_user_profiles (user_id, email, full_name, created_at)
select
  u.id,
  coalesce(u.email, ''),
  coalesce(u.raw_user_meta_data->>'full_name', split_part(coalesce(u.email, 'User'), '@', 1)),
  coalesce(u.created_at, now())
from auth.users u
on conflict (user_id) do update
set email = excluded.email;

create or replace function public.is_account_active(_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1
    from public.platform_user_profiles pup
    where pup.user_id = coalesce(_user_id, auth.uid())
      and pup.status <> 'active'
  );
$$;

-- ----------------------------------------------------------------------------
-- 3. SaaS Plans & Entitlements
-- ----------------------------------------------------------------------------
create table if not exists public.saas_plans (
  id text primary key,
  name text not null,
  slug text not null unique,
  description text not null default '',
  monthly_price_cents integer not null default 0,
  annual_price_cents integer not null default 0,
  is_active boolean not null default true,
  is_default boolean not null default false,
  sort_order integer not null default 0,
  max_members integer not null default 10,
  max_projects integer not null default 10,
  max_storage_mb integer not null default 1024,
  monthly_ai_requests integer not null default 500,
  monthly_ai_tokens integer not null default 500000,
  ai_spend_limit_cents integer not null default 0,
  entitlements jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.saas_plans to authenticated;
grant all on public.saas_plans to service_role;
alter table public.saas_plans enable row level security;

drop trigger if exists saas_plans_touch on public.saas_plans;
create trigger saas_plans_touch
  before update on public.saas_plans
  for each row execute function public.touch_updated_at();

drop policy if exists "Authenticated read saas_plans" on public.saas_plans;
create policy "Authenticated read saas_plans"
  on public.saas_plans for select to authenticated
  using (true);

drop policy if exists "Super admins manage saas_plans" on public.saas_plans;
create policy "Super admins manage saas_plans"
  on public.saas_plans for all to authenticated
  using (public.is_super_admin(auth.uid()))
  with check (public.is_super_admin(auth.uid()));

insert into public.saas_plans (
  id, name, slug, description, monthly_price_cents, annual_price_cents,
  is_active, is_default, sort_order, max_members, max_projects, max_storage_mb,
  monthly_ai_requests, monthly_ai_tokens, ai_spend_limit_cents, entitlements
) values
  (
    'free', 'Free', 'free', 'Core projects, tasks, and notes for small teams getting started.',
    0, 0, true, true, 1, 5, 3, 250, 100, 150000, 0,
    '{"projects":true,"tasks":true,"team":true,"salesCrm":false,"testing":false,"githubIntegration":false,"calendar":true,"timeline":false,"reports":false,"documents":true,"notes":true,"notifications":true,"aiAssistant":true,"voiceAssistant":false,"callAgent":false,"advancedCustomization":false,"customRoles":false,"automations":false,"aiPlatformApi":false,"aiCompanyApi":false,"aiPersonalApi":true,"attachments":false}'::jsonb
  ),
  (
    'starter', 'Starter', 'starter', 'Essential project tracking, calendar, documents, and team collaboration.',
    1900, 19000, true, false, 2, 15, 15, 2048, 1000, 1500000, 1000,
    '{"projects":true,"tasks":true,"team":true,"salesCrm":true,"testing":true,"githubIntegration":false,"calendar":true,"timeline":true,"reports":true,"documents":true,"notes":true,"notifications":true,"aiAssistant":true,"voiceAssistant":false,"callAgent":false,"advancedCustomization":false,"customRoles":false,"automations":false,"aiPlatformApi":true,"aiCompanyApi":true,"aiPersonalApi":true,"attachments":true}'::jsonb
  ),
  (
    'pro', 'Professional', 'pro', 'Full project suite with Sales CRM, Testing & QA, GitHub sync, and Company AI.',
    4900, 49000, true, false, 3, 50, 100, 10240, 5000, 8000000, 5000,
    '{"projects":true,"tasks":true,"team":true,"salesCrm":true,"testing":true,"githubIntegration":true,"calendar":true,"timeline":true,"reports":true,"documents":true,"notes":true,"notifications":true,"aiAssistant":true,"voiceAssistant":true,"callAgent":false,"advancedCustomization":true,"customRoles":true,"automations":true,"aiPlatformApi":true,"aiCompanyApi":true,"aiPersonalApi":true,"attachments":true}'::jsonb
  ),
  (
    'business', 'Business', 'business', 'Scale multi-team operations with voice AI, custom roles, and higher AI quotas.',
    9900, 99000, true, false, 4, 200, 500, 51200, 20000, 30000000, 20000,
    '{"projects":true,"tasks":true,"team":true,"salesCrm":true,"testing":true,"githubIntegration":true,"calendar":true,"timeline":true,"reports":true,"documents":true,"notes":true,"notifications":true,"aiAssistant":true,"voiceAssistant":true,"callAgent":true,"advancedCustomization":true,"customRoles":true,"automations":true,"aiPlatformApi":true,"aiCompanyApi":true,"aiPersonalApi":true,"attachments":true}'::jsonb
  ),
  (
    'enterprise', 'Enterprise', 'enterprise', 'Unrestricted Askivo SaaS capabilities with dedicated quotas and governance.',
    24900, 249000, true, false, 5, 10000, 10000, 512000, 200000, 300000000, 200000,
    '{"projects":true,"tasks":true,"team":true,"salesCrm":true,"testing":true,"githubIntegration":true,"calendar":true,"timeline":true,"reports":true,"documents":true,"notes":true,"notifications":true,"aiAssistant":true,"voiceAssistant":true,"callAgent":true,"advancedCustomization":true,"customRoles":true,"automations":true,"aiPlatformApi":true,"aiCompanyApi":true,"aiPersonalApi":true,"attachments":true}'::jsonb
  )
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 4. Workspaces (Company Tenants) & Subscriptions
-- ----------------------------------------------------------------------------
create table if not exists public.workspaces (
  id text primary key default ('ws-' || substr(md5(random()::text || clock_timestamp()::text), 1, 10)),
  name text not null,
  company_name text not null,
  slug text not null unique,
  logo_url text,
  company_email text not null default '',
  industry text not null default '',
  description text not null default '',
  country text not null default '',
  timezone text not null default 'UTC',
  status text not null default 'active' check (status in ('active', 'trial', 'suspended', 'archived', 'deleted')),
  plan_id text references public.saas_plans(id) on delete set null default 'free',
  feature_overrides jsonb not null default '{}'::jsonb,
  limit_overrides jsonb not null default '{}'::jsonb,
  ai_policy jsonb not null default '{}'::jsonb,
  storage_used_bytes bigint not null default 0,
  last_activity_at timestamptz not null default now(),
  archived_at timestamptz,
  suspended_at timestamptz,
  suspension_reason text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.workspaces to authenticated;
grant all on public.workspaces to service_role;
alter table public.workspaces enable row level security;

drop trigger if exists workspaces_touch on public.workspaces;
create trigger workspaces_touch
  before update on public.workspaces
  for each row execute function public.touch_updated_at();

insert into public.workspaces (id, name, company_name, slug, description, status, plan_id)
values (
  'ws-default',
  'Askivo Workspace',
  'Askivo Primary Company',
  'askivo',
  'Migrated primary Askivo company workspace.',
  'active',
  'enterprise'
)
on conflict (id) do nothing;

create table if not exists public.workspace_subscriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id text not null unique references public.workspaces(id) on delete cascade,
  plan_id text not null references public.saas_plans(id),
  status text not null default 'active' check (status in ('trialing', 'active', 'past_due', 'expired', 'canceled')),
  billing_cycle text not null default 'manual' check (billing_cycle in ('monthly', 'annual', 'manual', 'trial')),
  payment_status text not null default 'manual' check (payment_status in ('paid', 'pending', 'overdue', 'manual', 'none')),
  trial_ends_at timestamptz,
  started_at timestamptz not null default now(),
  renews_at timestamptz,
  canceled_at timestamptz,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.workspace_subscriptions to authenticated;
grant all on public.workspace_subscriptions to service_role;
alter table public.workspace_subscriptions enable row level security;

drop trigger if exists workspace_subscriptions_touch on public.workspace_subscriptions;
create trigger workspace_subscriptions_touch
  before update on public.workspace_subscriptions
  for each row execute function public.touch_updated_at();

insert into public.workspace_subscriptions (workspace_id, plan_id, status, billing_cycle, payment_status)
values ('ws-default', 'enterprise', 'active', 'manual', 'manual')
on conflict (workspace_id) do nothing;

create table if not exists public.workspace_subscription_history (
  id uuid primary key default gen_random_uuid(),
  workspace_id text not null references public.workspaces(id) on delete cascade,
  previous_plan_id text,
  new_plan_id text not null,
  previous_status text,
  new_status text not null,
  reason text not null default '',
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

grant select, insert on public.workspace_subscription_history to authenticated;
grant all on public.workspace_subscription_history to service_role;
alter table public.workspace_subscription_history enable row level security;

-- ----------------------------------------------------------------------------
-- 5. Workspace Memberships (Multi-Workspace Membership + Independent Roles)
-- ----------------------------------------------------------------------------
create table if not exists public.workspace_memberships (
  id uuid primary key default gen_random_uuid(),
  workspace_id text not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null default 'member',
  status text not null default 'active' check (status in ('active', 'suspended', 'removed')),
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create index if not exists workspace_memberships_user_idx on public.workspace_memberships(user_id);
create index if not exists workspace_memberships_ws_idx on public.workspace_memberships(workspace_id);

grant select, insert, update, delete on public.workspace_memberships to authenticated;
grant all on public.workspace_memberships to service_role;
alter table public.workspace_memberships enable row level security;

-- Migrate existing members/roles into ws-default memberships
insert into public.workspace_memberships (workspace_id, user_id, role, status)
select
  'ws-default',
  ur.user_id,
  ur.role,
  'active'
from public.user_roles ur
on conflict (workspace_id, user_id) do nothing;

insert into public.workspace_memberships (workspace_id, user_id, role, status)
select
  'ws-default',
  m.user_id,
  'member',
  'active'
from public.members m
where m.user_id is not null
  and exists (select 1 from auth.users u where u.id::text = m.user_id::text)
on conflict (workspace_id, user_id) do nothing;

-- ----------------------------------------------------------------------------
-- 6. Audited, Time-Limited Super Admin Support Access Sessions
-- ----------------------------------------------------------------------------
create table if not exists public.support_access_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id text not null references public.workspaces(id) on delete cascade,
  super_admin_user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null,
  ticket_id text,
  status text not null default 'active' check (status in ('active', 'revoked', 'expired')),
  expires_at timestamptz not null default (now() + interval '1 hour'),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists support_access_ws_user_idx
  on public.support_access_sessions(workspace_id, super_admin_user_id, expires_at);

grant select, insert, update on public.support_access_sessions to authenticated;
grant all on public.support_access_sessions to service_role;
alter table public.support_access_sessions enable row level security;

-- ----------------------------------------------------------------------------
-- 7. Tenant-Scoped Security Definer Helper Functions
-- ----------------------------------------------------------------------------
create or replace function public.is_workspace_member(_workspace_id text, _user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_account_active(coalesce(_user_id, auth.uid()))
    and exists (
      select 1
      from public.workspace_memberships wm
      join public.workspaces w on w.id = wm.workspace_id
      where wm.workspace_id = _workspace_id
        and wm.user_id = coalesce(_user_id, auth.uid())
        and wm.status = 'active'
        and w.status in ('active', 'trial')
    );
$$;

create or replace function public.workspace_role(_workspace_id text, _user_id uuid default auth.uid())
returns public.app_role
language sql
stable
security definer
set search_path = public
as $$
  select wm.role
  from public.workspace_memberships wm
  where wm.workspace_id = _workspace_id
    and wm.user_id = coalesce(_user_id, auth.uid())
    and wm.status = 'active'
  limit 1;
$$;

create or replace function public.is_workspace_admin(_workspace_id text, _user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_account_active(coalesce(_user_id, auth.uid()))
    and exists (
      select 1
      from public.workspace_memberships wm
      join public.workspaces w on w.id = wm.workspace_id
      where wm.workspace_id = _workspace_id
        and wm.user_id = coalesce(_user_id, auth.uid())
        and wm.status = 'active'
        and wm.role = 'admin'
        and w.status in ('active', 'trial')
    );
$$;

create or replace function public.is_workspace_manager(_workspace_id text, _user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_account_active(coalesce(_user_id, auth.uid()))
    and exists (
      select 1
      from public.workspace_memberships wm
      join public.workspaces w on w.id = wm.workspace_id
      where wm.workspace_id = _workspace_id
        and wm.user_id = coalesce(_user_id, auth.uid())
        and wm.status = 'active'
        and wm.role in ('admin', 'manager')
        and w.status in ('active', 'trial')
    );
$$;

create or replace function public.has_workspace_support_access(_workspace_id text, _user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_platform_staff(coalesce(_user_id, auth.uid()))
    and exists (
      select 1
      from public.support_access_sessions s
      where s.workspace_id = _workspace_id
        and s.super_admin_user_id = coalesce(_user_id, auth.uid())
        and s.status = 'active'
        and s.revoked_at is null
        and s.expires_at > now()
    );
$$;

create or replace function public.can_access_workspace(_workspace_id text, _user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_workspace_member(_workspace_id, _user_id)
    or public.has_workspace_support_access(_workspace_id, _user_id);
$$;

-- Policies for workspace_memberships, workspaces, subscriptions, profiles, support_access
drop policy if exists "Platform user profiles select" on public.platform_user_profiles;
create policy "Platform user profiles select"
  on public.platform_user_profiles for select to authenticated
  using (user_id = auth.uid() or public.is_platform_staff(auth.uid()));

drop policy if exists "Platform user profiles update" on public.platform_user_profiles;
create policy "Platform user profiles update"
  on public.platform_user_profiles for update to authenticated
  using (user_id = auth.uid() or public.is_super_admin(auth.uid()))
  with check (user_id = auth.uid() or public.is_super_admin(auth.uid()));

drop policy if exists "Platform staff or members view workspaces" on public.workspaces;
create policy "Platform staff or members view workspaces"
  on public.workspaces for select to authenticated
  using (
    public.is_platform_staff(auth.uid())
    or exists (
      select 1 from public.workspace_memberships wm
      where wm.workspace_id = workspaces.id
        and wm.user_id = auth.uid()
        and wm.status = 'active'
    )
  );

drop policy if exists "Super admins manage workspaces" on public.workspaces;
create policy "Super admins manage workspaces"
  on public.workspaces for all to authenticated
  using (public.is_super_admin(auth.uid()))
  with check (public.is_super_admin(auth.uid()));

drop policy if exists "Read workspace subscriptions" on public.workspace_subscriptions;
create policy "Read workspace subscriptions"
  on public.workspace_subscriptions for select to authenticated
  using (public.is_platform_staff(auth.uid()) or public.is_workspace_member(workspace_id, auth.uid()));

drop policy if exists "Super admins manage workspace subscriptions" on public.workspace_subscriptions;
create policy "Super admins manage workspace subscriptions"
  on public.workspace_subscriptions for all to authenticated
  using (public.is_super_admin(auth.uid()))
  with check (public.is_super_admin(auth.uid()));

drop policy if exists "Read subscription history" on public.workspace_subscription_history;
create policy "Read subscription history"
  on public.workspace_subscription_history for select to authenticated
  using (public.is_platform_staff(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()));

drop policy if exists "Super admins write subscription history" on public.workspace_subscription_history;
create policy "Super admins write subscription history"
  on public.workspace_subscription_history for insert to authenticated
  with check (public.is_super_admin(auth.uid()));

drop policy if exists "View workspace memberships" on public.workspace_memberships;
create policy "View workspace memberships"
  on public.workspace_memberships for select to authenticated
  using (
    public.is_platform_staff(auth.uid())
    or user_id = auth.uid()
    or public.can_access_workspace(workspace_id, auth.uid())
  );

drop policy if exists "Manage workspace memberships" on public.workspace_memberships;
create policy "Manage workspace memberships"
  on public.workspace_memberships for all to authenticated
  using (public.is_super_admin(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()))
  with check (public.is_super_admin(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()));

drop policy if exists "View support access sessions" on public.support_access_sessions;
create policy "View support access sessions"
  on public.support_access_sessions for select to authenticated
  using (public.is_platform_staff(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()));

drop policy if exists "Super admins manage support access sessions" on public.support_access_sessions;
create policy "Super admins manage support access sessions"
  on public.support_access_sessions for all to authenticated
  using (public.is_super_admin(auth.uid()))
  with check (public.is_super_admin(auth.uid()));

-- ----------------------------------------------------------------------------
-- 8. Invitations, Workspace Settings, Platform Settings, AI Secrets, Audit & Support
-- ----------------------------------------------------------------------------
create table if not exists public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id text not null references public.workspaces(id) on delete cascade,
  email text not null,
  name text not null default '',
  role public.app_role not null default 'member',
  token_hash text not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  invited_by uuid references auth.users(id) on delete set null,
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);

create index if not exists workspace_invitations_ws_idx on public.workspace_invitations(workspace_id, status);
grant select, insert, update, delete on public.workspace_invitations to authenticated;
grant all on public.workspace_invitations to service_role;
alter table public.workspace_invitations enable row level security;

drop policy if exists "Manage workspace invitations" on public.workspace_invitations;
create policy "Manage workspace invitations"
  on public.workspace_invitations for all to authenticated
  using (public.is_super_admin(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()))
  with check (public.is_super_admin(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()));

create table if not exists public.workspace_settings_store (
  workspace_id text primary key references public.workspaces(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.workspace_settings_store to authenticated;
grant all on public.workspace_settings_store to service_role;
alter table public.workspace_settings_store enable row level security;

drop trigger if exists workspace_settings_store_touch on public.workspace_settings_store;
create trigger workspace_settings_store_touch
  before update on public.workspace_settings_store
  for each row execute function public.touch_updated_at();

drop policy if exists "Read workspace settings store" on public.workspace_settings_store;
create policy "Read workspace settings store"
  on public.workspace_settings_store for select to authenticated
  using (public.can_access_workspace(workspace_id, auth.uid()) or public.is_platform_staff(auth.uid()));

drop policy if exists "Admin write workspace settings store" on public.workspace_settings_store;
create policy "Admin write workspace settings store"
  on public.workspace_settings_store for all to authenticated
  using (public.is_super_admin(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()))
  with check (public.is_super_admin(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()));

create table if not exists public.workspace_ai_secrets (
  workspace_id text primary key references public.workspaces(id) on delete cascade,
  provider text not null default 'gemini',
  default_model text not null default 'gemini-2.5-flash',
  encrypted_key text not null,
  masked_key text not null default '',
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.workspace_ai_secrets to authenticated;
grant all on public.workspace_ai_secrets to service_role;
alter table public.workspace_ai_secrets enable row level security;

drop policy if exists "Company or super admin manage workspace ai secrets" on public.workspace_ai_secrets;
create policy "Company or super admin manage workspace ai secrets"
  on public.workspace_ai_secrets for all to authenticated
  using (public.is_super_admin(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()))
  with check (public.is_super_admin(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()));

create table if not exists public.platform_settings (
  id boolean primary key default true check (id),
  settings jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

grant select, insert, update on public.platform_settings to authenticated;
grant all on public.platform_settings to service_role;
alter table public.platform_settings enable row level security;

drop trigger if exists platform_settings_touch on public.platform_settings;
create trigger platform_settings_touch
  before update on public.platform_settings
  for each row execute function public.touch_updated_at();

insert into public.platform_settings (id, settings)
values (true, '{}'::jsonb)
on conflict (id) do nothing;

drop policy if exists "Authenticated read platform_settings" on public.platform_settings;
create policy "Authenticated read platform_settings"
  on public.platform_settings for select to authenticated
  using (true);

drop policy if exists "Super admins manage platform_settings" on public.platform_settings;
create policy "Super admins manage platform_settings"
  on public.platform_settings for all to authenticated
  using (public.is_super_admin(auth.uid()))
  with check (public.is_super_admin(auth.uid()));

create table if not exists public.platform_ai_secrets (
  id uuid primary key default gen_random_uuid(),
  provider text not null unique check (provider in ('gemini', 'openai', 'openrouter')),
  encrypted_key text not null,
  masked_key text not null default '',
  default_model text not null default '',
  is_active boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.platform_ai_secrets to authenticated;
grant all on public.platform_ai_secrets to service_role;
alter table public.platform_ai_secrets enable row level security;

drop policy if exists "Super admins manage platform ai secrets" on public.platform_ai_secrets;
create policy "Super admins manage platform ai secrets"
  on public.platform_ai_secrets for all to authenticated
  using (public.is_super_admin(auth.uid()))
  with check (public.is_super_admin(auth.uid()));

create table if not exists public.platform_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_email text not null default '',
  actor_role text not null default '',
  workspace_id text references public.workspaces(id) on delete set null,
  category text not null default 'security',
  action text not null,
  status text not null default 'success' check (status in ('success', 'failed', 'denied')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists platform_audit_logs_created_idx on public.platform_audit_logs(created_at desc);
create index if not exists platform_audit_logs_ws_idx on public.platform_audit_logs(workspace_id, created_at desc);

grant select, insert on public.platform_audit_logs to authenticated;
grant all on public.platform_audit_logs to service_role;
alter table public.platform_audit_logs enable row level security;

drop policy if exists "Platform staff read audit logs" on public.platform_audit_logs;
create policy "Platform staff read audit logs"
  on public.platform_audit_logs for select to authenticated
  using (
    public.is_platform_staff(auth.uid())
    or (workspace_id is not null and public.is_workspace_admin(workspace_id, auth.uid()))
  );

drop policy if exists "Insert own audit log entry" on public.platform_audit_logs;
create policy "Insert own audit log entry"
  on public.platform_audit_logs for insert to authenticated
  with check (actor_user_id = auth.uid() or actor_user_id is null);

create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id text not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  model text not null,
  key_source text not null check (key_source in ('platform', 'company', 'personal')),
  prompt_tokens integer not null default 0,
  completion_tokens integer not null default 0,
  total_tokens integer not null default 0,
  estimated_cost_cents numeric(10, 4) not null default 0,
  status text not null default 'success' check (status in ('success', 'error', 'blocked')),
  error_code text,
  created_at timestamptz not null default now()
);

create index if not exists ai_usage_logs_ws_created_idx on public.ai_usage_logs(workspace_id, created_at desc);
grant select, insert on public.ai_usage_logs to authenticated;
grant all on public.ai_usage_logs to service_role;
alter table public.ai_usage_logs enable row level security;

drop policy if exists "Read ai usage logs" on public.ai_usage_logs;
create policy "Read ai usage logs"
  on public.ai_usage_logs for select to authenticated
  using (public.is_platform_staff(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()) or user_id = auth.uid());

drop policy if exists "Insert own ai usage logs" on public.ai_usage_logs;
create policy "Insert own ai usage logs"
  on public.ai_usage_logs for insert to authenticated
  with check (user_id = auth.uid() and public.can_access_workspace(workspace_id, auth.uid()));

create table if not exists public.platform_support_tickets (
  id text primary key default ('SUP-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6))),
  workspace_id text not null references public.workspaces(id) on delete cascade,
  created_by_user_id uuid not null references auth.users(id) on delete cascade,
  created_by_name text not null,
  created_by_email text not null,
  assigned_admin_user_id uuid references auth.users(id) on delete set null,
  subject text not null,
  category text not null default 'general',
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'waiting_on_customer', 'resolved', 'closed')),
  resolution_notes text not null default '',
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists platform_support_tickets_ws_idx on public.platform_support_tickets(workspace_id, updated_at desc);
grant select, insert, update on public.platform_support_tickets to authenticated;
grant all on public.platform_support_tickets to service_role;
alter table public.platform_support_tickets enable row level security;

drop trigger if exists platform_support_tickets_touch on public.platform_support_tickets;
create trigger platform_support_tickets_touch
  before update on public.platform_support_tickets
  for each row execute function public.touch_updated_at();

drop policy if exists "Read support tickets" on public.platform_support_tickets;
create policy "Read support tickets"
  on public.platform_support_tickets for select to authenticated
  using (
    public.is_platform_staff(auth.uid())
    or public.is_workspace_admin(workspace_id, auth.uid())
    or created_by_user_id = auth.uid()
  );

drop policy if exists "Create support tickets" on public.platform_support_tickets;
create policy "Create support tickets"
  on public.platform_support_tickets for insert to authenticated
  with check (
    created_by_user_id = auth.uid()
    and (public.is_workspace_admin(workspace_id, auth.uid()) or public.is_workspace_member(workspace_id, auth.uid()))
  );

drop policy if exists "Update support tickets" on public.platform_support_tickets;
create policy "Update support tickets"
  on public.platform_support_tickets for update to authenticated
  using (public.is_platform_staff(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()))
  with check (public.is_platform_staff(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()));

create table if not exists public.platform_support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id text not null references public.platform_support_tickets(id) on delete cascade,
  workspace_id text not null references public.workspaces(id) on delete cascade,
  sender_user_id uuid references auth.users(id) on delete set null,
  sender_name text not null,
  sender_role text not null check (sender_role in ('company_admin', 'super_admin')),
  body text not null,
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists platform_support_messages_ticket_idx on public.platform_support_messages(ticket_id, created_at);
grant select, insert on public.platform_support_messages to authenticated;
grant all on public.platform_support_messages to service_role;
alter table public.platform_support_messages enable row level security;

drop policy if exists "Read support messages" on public.platform_support_messages;
create policy "Read support messages"
  on public.platform_support_messages for select to authenticated
  using (public.is_platform_staff(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()));

drop policy if exists "Insert support messages" on public.platform_support_messages;
create policy "Insert support messages"
  on public.platform_support_messages for insert to authenticated
  with check (
    sender_user_id = auth.uid()
    and (public.is_platform_staff(auth.uid()) or public.is_workspace_admin(workspace_id, auth.uid()))
  );

-- ----------------------------------------------------------------------------
-- 9. Add workspace_id to All Existing Tables & Backfill 'ws-default'
-- ----------------------------------------------------------------------------
alter table public.user_roles add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
update public.user_roles set workspace_id = 'ws-default' where workspace_id is null;
alter table public.user_roles alter column workspace_id set default 'ws-default';
alter table public.user_roles alter column workspace_id set not null;
alter table public.user_roles drop constraint if exists user_roles_user_id_key;
drop index if exists user_roles_workspace_user_uidx;
create unique index user_roles_workspace_user_uidx on public.user_roles(workspace_id, user_id);

alter table public.members add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
update public.members set workspace_id = 'ws-default' where workspace_id is null;
alter table public.members alter column workspace_id set default 'ws-default';
alter table public.members alter column workspace_id set not null;
alter table public.members drop constraint if exists members_user_id_key;
drop index if exists members_workspace_user_uidx;
create unique index members_workspace_user_uidx on public.members(workspace_id, user_id) where user_id is not null;
create index if not exists members_workspace_idx on public.members(workspace_id);

alter table public.projects add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
update public.projects set workspace_id = 'ws-default' where workspace_id is null;
alter table public.projects alter column workspace_id set default 'ws-default';
alter table public.projects alter column workspace_id set not null;
create index if not exists projects_workspace_idx on public.projects(workspace_id);

alter table public.tasks add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
update public.tasks
set workspace_id = coalesce((select p.workspace_id from public.projects p where p.id::text = public.tasks.project_id::text), 'ws-default')
where workspace_id is null;
alter table public.tasks alter column workspace_id set default 'ws-default';
alter table public.tasks alter column workspace_id set not null;
create index if not exists tasks_workspace_idx on public.tasks(workspace_id, created_at desc);

alter table public.activity add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
update public.activity set workspace_id = 'ws-default' where workspace_id is null;
alter table public.activity alter column workspace_id set default 'ws-default';
alter table public.activity alter column workspace_id set not null;
create index if not exists activity_workspace_idx on public.activity(workspace_id, created_at desc);

alter table public.notifications add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
update public.notifications set workspace_id = 'ws-default' where workspace_id is null;
alter table public.notifications alter column workspace_id set default 'ws-default';
alter table public.notifications alter column workspace_id set not null;
create index if not exists notifications_workspace_idx on public.notifications(workspace_id, created_at desc);

alter table public.docs add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
update public.docs
set workspace_id = coalesce((select p.workspace_id from public.projects p where p.id::text = public.docs.project_id::text), 'ws-default')
where workspace_id is null;
alter table public.docs alter column workspace_id set default 'ws-default';
alter table public.docs alter column workspace_id set not null;
create index if not exists docs_workspace_idx on public.docs(workspace_id, updated_at desc);

alter table public.ai_threads add column if not exists workspace_id text;
alter table public.ai_threads drop constraint if exists ai_threads_workspace_id_fkey;
update public.ai_threads set workspace_id = 'ws-default' where workspace_id is null;
alter table public.ai_threads alter column workspace_id set default 'ws-default';
alter table public.ai_threads alter column workspace_id set not null;
create index if not exists ai_threads_ws_user_idx on public.ai_threads(workspace_id, user_id, updated_at desc);

alter table public.ai_messages add column if not exists workspace_id text;
alter table public.ai_messages drop constraint if exists ai_messages_workspace_id_fkey;
update public.ai_messages
set workspace_id = coalesce((select t.workspace_id from public.ai_threads t where t.id::text = public.ai_messages.thread_id::text), 'ws-default')
where workspace_id is null;
alter table public.ai_messages alter column workspace_id set default 'ws-default';
alter table public.ai_messages alter column workspace_id set not null;

alter table public.ai_actions add column if not exists workspace_id text;
alter table public.ai_actions drop constraint if exists ai_actions_workspace_id_fkey;
update public.ai_actions set workspace_id = 'ws-default' where workspace_id is null;
alter table public.ai_actions alter column workspace_id set default 'ws-default';
alter table public.ai_actions alter column workspace_id set not null;
create index if not exists ai_actions_ws_idx on public.ai_actions(workspace_id, created_at desc);

-- Optional module tables (safe when any migration wasn't run yet)
do $$
begin
  if to_regclass('public.crm_companies') is not null then
    alter table public.crm_companies add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
    update public.crm_companies set workspace_id = 'ws-default' where workspace_id is null;
    alter table public.crm_companies alter column workspace_id set default 'ws-default';
    alter table public.crm_companies alter column workspace_id set not null;
    drop index if exists crm_companies_name_project_uidx;
    create unique index if not exists crm_companies_ws_name_project_uidx
      on public.crm_companies (workspace_id, lower(name), coalesce(project_id::text, ''));
    create index if not exists crm_companies_ws_idx on public.crm_companies(workspace_id);
  end if;

  if to_regclass('public.crm_contacts') is not null then
    alter table public.crm_contacts add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
    update public.crm_contacts set workspace_id = 'ws-default' where workspace_id is null;
    alter table public.crm_contacts alter column workspace_id set default 'ws-default';
    alter table public.crm_contacts alter column workspace_id set not null;
    drop index if exists crm_contacts_email_company_uidx;
    create unique index if not exists crm_contacts_ws_email_company_uidx
      on public.crm_contacts (workspace_id, lower(email), coalesce(company_id::text, ''))
      where email <> '';
    create index if not exists crm_contacts_ws_idx on public.crm_contacts(workspace_id);
  end if;

  if to_regclass('public.crm_deals') is not null then
    alter table public.crm_deals add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
    update public.crm_deals set workspace_id = 'ws-default' where workspace_id is null;
    alter table public.crm_deals alter column workspace_id set default 'ws-default';
    alter table public.crm_deals alter column workspace_id set not null;
    create index if not exists crm_deals_ws_idx on public.crm_deals(workspace_id);
  end if;

  if to_regclass('public.crm_activities') is not null then
    alter table public.crm_activities add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
    update public.crm_activities set workspace_id = 'ws-default' where workspace_id is null;
    alter table public.crm_activities alter column workspace_id set default 'ws-default';
    alter table public.crm_activities alter column workspace_id set not null;
    create index if not exists crm_activities_ws_idx on public.crm_activities(workspace_id);
  end if;

  if to_regclass('public.notes') is not null then
    alter table public.notes add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
    update public.notes set workspace_id = 'ws-default' where workspace_id is null;
    alter table public.notes alter column workspace_id set default 'ws-default';
    alter table public.notes alter column workspace_id set not null;
    create index if not exists notes_ws_user_idx on public.notes(workspace_id, user_id);
  end if;

  if to_regclass('public.calendar_events') is not null then
    alter table public.calendar_events add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
    update public.calendar_events set workspace_id = 'ws-default' where workspace_id is null;
    alter table public.calendar_events alter column workspace_id set default 'ws-default';
    alter table public.calendar_events alter column workspace_id set not null;
    create index if not exists calendar_events_ws_idx on public.calendar_events(workspace_id, start_time);
  end if;

  if to_regclass('public.testing_issues') is not null then
    alter table public.testing_issues add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
    update public.testing_issues
    set workspace_id = coalesce((select p.workspace_id from public.projects p where p.id::text = public.testing_issues.project_id::text), 'ws-default')
    where workspace_id is null;
    alter table public.testing_issues alter column workspace_id set default 'ws-default';
    alter table public.testing_issues alter column workspace_id set not null;
    create index if not exists testing_issues_ws_idx on public.testing_issues(workspace_id, updated_at desc);
  end if;

  if to_regclass('public.testing_issue_comments') is not null then
    alter table public.testing_issue_comments add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
    update public.testing_issue_comments
    set workspace_id = coalesce((select i.workspace_id from public.testing_issues i where i.id::text = public.testing_issue_comments.issue_id::text), 'ws-default')
    where workspace_id is null;
    alter table public.testing_issue_comments alter column workspace_id set default 'ws-default';
    alter table public.testing_issue_comments alter column workspace_id set not null;
    create index if not exists testing_issue_comments_ws_idx on public.testing_issue_comments(workspace_id);
  end if;

  if to_regclass('public.testing_issue_history') is not null then
    alter table public.testing_issue_history add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
    update public.testing_issue_history
    set workspace_id = coalesce((select i.workspace_id from public.testing_issues i where i.id::text = public.testing_issue_history.issue_id::text), 'ws-default')
    where workspace_id is null;
    alter table public.testing_issue_history alter column workspace_id set default 'ws-default';
    alter table public.testing_issue_history alter column workspace_id set not null;
    create index if not exists testing_issue_history_ws_idx on public.testing_issue_history(workspace_id);
  end if;

  if to_regclass('public.testing_github_connections') is not null then
    alter table public.testing_github_connections add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
    update public.testing_github_connections
    set workspace_id = coalesce((select p.workspace_id from public.projects p where p.id::text = public.testing_github_connections.project_id::text), 'ws-default')
    where workspace_id is null;
    alter table public.testing_github_connections alter column workspace_id set default 'ws-default';
    alter table public.testing_github_connections alter column workspace_id set not null;
    create index if not exists testing_github_connections_ws_idx on public.testing_github_connections(workspace_id);
  end if;

  if to_regclass('public.beacon_connections') is not null then
    alter table public.beacon_connections add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
    update public.beacon_connections set workspace_id = 'ws-default' where workspace_id is null;
    alter table public.beacon_connections alter column workspace_id set default 'ws-default';
    alter table public.beacon_connections alter column workspace_id set not null;
    alter table public.beacon_connections drop constraint if exists beacon_connections_endpoint_key;
    drop index if exists beacon_connections_ws_endpoint_uidx;
    create unique index beacon_connections_ws_endpoint_uidx on public.beacon_connections(workspace_id, endpoint);
  end if;

  if to_regclass('public.beacon_connection') is not null then
    alter table public.beacon_connection add column if not exists workspace_id text references public.workspaces(id) on delete cascade;
    update public.beacon_connection set workspace_id = 'ws-default' where workspace_id is null;
    alter table public.beacon_connection alter column workspace_id set default 'ws-default';
    alter table public.beacon_connection alter column workspace_id set not null;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 10. Strict Tenant-Scoped RLS Policies (Eliminate all global using(true))
-- ----------------------------------------------------------------------------
create or replace function public.workspace_member_id(_workspace_id text, _user_id uuid default auth.uid())
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _id text;
begin
  select m.id::text
  into _id
  from public.members m
  where m.workspace_id = _workspace_id
    and m.user_id::text = coalesce(_user_id, auth.uid())::text
  limit 1;
  return _id;
end;
$$;

-- user_roles
drop policy if exists "Team can see roles" on public.user_roles;
drop policy if exists "Admins manage roles" on public.user_roles;
create policy "Workspace members see roles"
  on public.user_roles for select to authenticated
  using (public.can_access_workspace(workspace_id, auth.uid()) or public.is_platform_staff(auth.uid()));
create policy "Workspace or super admins manage roles"
  on public.user_roles for all to authenticated
  using (public.is_workspace_admin(workspace_id, auth.uid()) or public.is_super_admin(auth.uid()))
  with check (public.is_workspace_admin(workspace_id, auth.uid()) or public.is_super_admin(auth.uid()));

-- members
drop policy if exists "Team can see members" on public.members;
drop policy if exists "Self or admin update member" on public.members;
drop policy if exists "Admins add members" on public.members;
drop policy if exists "Admins remove members" on public.members;
create policy "Workspace members see members"
  on public.members for select to authenticated
  using (public.can_access_workspace(workspace_id, auth.uid()));
create policy "Self or workspace admin update member"
  on public.members for update to authenticated
  using (
    (user_id = auth.uid() and public.is_workspace_member(workspace_id, auth.uid()))
    or public.is_workspace_admin(workspace_id, auth.uid())
    or public.is_super_admin(auth.uid())
  )
  with check (
    (user_id = auth.uid() and public.is_workspace_member(workspace_id, auth.uid()))
    or public.is_workspace_admin(workspace_id, auth.uid())
    or public.is_super_admin(auth.uid())
  );
create policy "Workspace admins add members"
  on public.members for insert to authenticated
  with check (public.is_workspace_admin(workspace_id, auth.uid()) or public.is_super_admin(auth.uid()));
create policy "Workspace admins remove members"
  on public.members for delete to authenticated
  using (public.is_workspace_admin(workspace_id, auth.uid()) or public.is_super_admin(auth.uid()));

-- projects
drop policy if exists "Team can see projects" on public.projects;
drop policy if exists "Managers create projects" on public.projects;
drop policy if exists "Managers update projects" on public.projects;
drop policy if exists "Managers delete projects" on public.projects;
create policy "Workspace read projects"
  on public.projects for select to authenticated
  using (public.can_access_workspace(workspace_id, auth.uid()));
create policy "Workspace managers create projects"
  on public.projects for insert to authenticated
  with check (public.is_workspace_manager(workspace_id, auth.uid()));
create policy "Workspace managers update projects"
  on public.projects for update to authenticated
  using (public.is_workspace_manager(workspace_id, auth.uid()))
  with check (public.is_workspace_manager(workspace_id, auth.uid()));
create policy "Workspace managers delete projects"
  on public.projects for delete to authenticated
  using (public.is_workspace_manager(workspace_id, auth.uid()));

-- tasks
drop policy if exists "Team can see tasks" on public.tasks;
drop policy if exists "Managers or self create tasks" on public.tasks;
drop policy if exists "Managers or involved update tasks" on public.tasks;
drop policy if exists "Managers delete tasks" on public.tasks;
create policy "Workspace read tasks"
  on public.tasks for select to authenticated
  using (public.can_access_workspace(workspace_id, auth.uid()));
create policy "Workspace create tasks"
  on public.tasks for insert to authenticated
  with check (
    public.is_workspace_member(workspace_id, auth.uid())
    and (
      public.is_workspace_manager(workspace_id, auth.uid())
      or assignee_id is null
      or assignee_id::text = public.workspace_member_id(workspace_id, auth.uid())
    )
  );
create policy "Workspace update tasks"
  on public.tasks for update to authenticated
  using (
    public.is_workspace_member(workspace_id, auth.uid())
    and (
      public.is_workspace_manager(workspace_id, auth.uid())
      or assignee_id::text = public.workspace_member_id(workspace_id, auth.uid())
      or reporter_id::text = public.workspace_member_id(workspace_id, auth.uid())
    )
  )
  with check (
    public.is_workspace_member(workspace_id, auth.uid())
    and (
      public.is_workspace_manager(workspace_id, auth.uid())
      or assignee_id::text = public.workspace_member_id(workspace_id, auth.uid())
      or reporter_id::text = public.workspace_member_id(workspace_id, auth.uid())
      or assignee_id is null
    )
  );
create policy "Workspace managers delete tasks"
  on public.tasks for delete to authenticated
  using (public.is_workspace_manager(workspace_id, auth.uid()));

-- activity
drop policy if exists "Team can see activity" on public.activity;
drop policy if exists "Log own or AI-on-behalf activity" on public.activity;
create policy "Workspace read activity"
  on public.activity for select to authenticated
  using (public.can_access_workspace(workspace_id, auth.uid()));
create policy "Workspace log activity"
  on public.activity for insert to authenticated
  with check (
    public.is_workspace_member(workspace_id, auth.uid())
    and (
      actor_id::text = public.workspace_member_id(workspace_id, auth.uid())
      or (actor_id::text = 'ai' and on_behalf_of::text = public.workspace_member_id(workspace_id, auth.uid()))
    )
  );

-- notifications
drop policy if exists "See shared or own notifications" on public.notifications;
drop policy if exists "Mark shared or own notifications" on public.notifications;
drop policy if exists "Managers notify others" on public.notifications;
create policy "Workspace read notifications"
  on public.notifications for select to authenticated
  using (
    public.is_workspace_member(workspace_id, auth.uid())
    and (recipient_id is null or recipient_id::text = public.workspace_member_id(workspace_id, auth.uid()))
  );
create policy "Workspace update notifications"
  on public.notifications for update to authenticated
  using (
    public.is_workspace_member(workspace_id, auth.uid())
    and (recipient_id is null or recipient_id::text = public.workspace_member_id(workspace_id, auth.uid()))
  )
  with check (
    public.is_workspace_member(workspace_id, auth.uid())
    and (recipient_id is null or recipient_id::text = public.workspace_member_id(workspace_id, auth.uid()))
  );
create policy "Workspace create notifications"
  on public.notifications for insert to authenticated
  with check (
    public.is_workspace_member(workspace_id, auth.uid())
    and (
      public.is_workspace_manager(workspace_id, auth.uid())
      or recipient_id::text = public.workspace_member_id(workspace_id, auth.uid())
    )
  );

-- docs
drop policy if exists "Team can see docs" on public.docs;
drop policy if exists "Team can create docs" on public.docs;
drop policy if exists "Team can update docs" on public.docs;
drop policy if exists "Admins or authors delete docs" on public.docs;
drop policy if exists "Admins or authors can delete docs" on public.docs;
drop policy if exists "Managers or authors delete docs" on public.docs;
drop policy if exists "Managers or authors update docs" on public.docs;
drop policy if exists "Managers or self create docs" on public.docs;
create policy "Workspace read docs"
  on public.docs for select to authenticated
  using (public.can_access_workspace(workspace_id, auth.uid()));
create policy "Workspace create docs"
  on public.docs for insert to authenticated
  with check (public.is_workspace_member(workspace_id, auth.uid()));
create policy "Workspace update docs"
  on public.docs for update to authenticated
  using (public.is_workspace_member(workspace_id, auth.uid()))
  with check (public.is_workspace_member(workspace_id, auth.uid()));
create policy "Workspace delete docs"
  on public.docs for delete to authenticated
  using (
    public.is_workspace_member(workspace_id, auth.uid())
    and (
      public.is_workspace_admin(workspace_id, auth.uid())
      or author_id::text = public.workspace_member_id(workspace_id, auth.uid())
      or author_id is null
    )
  );

-- ai_threads, ai_messages, ai_actions
drop policy if exists "Own threads" on public.ai_threads;
drop policy if exists "Own workspace threads" on public.ai_threads;
create policy "Own workspace threads"
  on public.ai_threads for all to authenticated
  using (user_id::text = auth.uid()::text and (public.can_access_workspace(workspace_id, auth.uid()) or (workspace_id = 'ws-platform' and public.is_platform_staff(auth.uid()))))
  with check (user_id::text = auth.uid()::text and (public.can_access_workspace(workspace_id, auth.uid()) or (workspace_id = 'ws-platform' and public.is_platform_staff(auth.uid()))));

drop policy if exists "Own messages" on public.ai_messages;
drop policy if exists "Own workspace messages" on public.ai_messages;
create policy "Own workspace messages"
  on public.ai_messages for all to authenticated
  using (user_id::text = auth.uid()::text and (public.can_access_workspace(workspace_id, auth.uid()) or (workspace_id = 'ws-platform' and public.is_platform_staff(auth.uid()))))
  with check (user_id::text = auth.uid()::text and (public.can_access_workspace(workspace_id, auth.uid()) or (workspace_id = 'ws-platform' and public.is_platform_staff(auth.uid()))));

drop policy if exists "View own or admin actions" on public.ai_actions;
drop policy if exists "Write own actions" on public.ai_actions;
drop policy if exists "Update own actions" on public.ai_actions;
drop policy if exists "Record own AI actions" on public.ai_actions;
drop policy if exists "Resolve own AI actions" on public.ai_actions;
drop policy if exists "See own or admin sees all AI actions" on public.ai_actions;
drop policy if exists "Workspace read ai actions" on public.ai_actions;
drop policy if exists "Workspace write ai actions" on public.ai_actions;
drop policy if exists "Workspace update ai actions" on public.ai_actions;
create policy "Workspace read ai actions"
  on public.ai_actions for select to authenticated
  using ((user_id::text = auth.uid()::text and public.can_access_workspace(workspace_id, auth.uid())) or public.is_workspace_admin(workspace_id, auth.uid()) or (workspace_id = 'ws-platform' and public.is_platform_staff(auth.uid())));
create policy "Workspace write ai actions"
  on public.ai_actions for insert to authenticated
  with check (user_id::text = auth.uid()::text and (public.can_access_workspace(workspace_id, auth.uid()) or (workspace_id = 'ws-platform' and public.is_platform_staff(auth.uid()))));
create policy "Workspace update ai actions"
  on public.ai_actions for update to authenticated
  using (user_id::text = auth.uid()::text and (public.can_access_workspace(workspace_id, auth.uid()) or (workspace_id = 'ws-platform' and public.is_platform_staff(auth.uid()))))
  with check (user_id::text = auth.uid()::text and (public.can_access_workspace(workspace_id, auth.uid()) or (workspace_id = 'ws-platform' and public.is_platform_staff(auth.uid()))));

-- Optional modules RLS policies
do $$
begin
  if to_regclass('public.crm_companies') is not null then
    drop policy if exists "crm_companies_select" on public.crm_companies;
    drop policy if exists "crm_companies_insert" on public.crm_companies;
    drop policy if exists "crm_companies_update" on public.crm_companies;
    drop policy if exists "crm_companies_delete" on public.crm_companies;
    drop policy if exists "Team can see CRM companies" on public.crm_companies;
    drop policy if exists "Members create CRM companies" on public.crm_companies;
    drop policy if exists "Managers or owners update CRM companies" on public.crm_companies;
    drop policy if exists "Managers delete CRM companies" on public.crm_companies;
    create policy "Workspace read crm_companies" on public.crm_companies for select to authenticated
      using (public.can_access_workspace(workspace_id, auth.uid()));
    create policy "Workspace insert crm_companies" on public.crm_companies for insert to authenticated
      with check (
        public.is_workspace_member(workspace_id, auth.uid())
        and (public.is_workspace_manager(workspace_id, auth.uid()) or owner_id is null or owner_id::text = public.workspace_member_id(workspace_id, auth.uid()))
      );
    create policy "Workspace update crm_companies" on public.crm_companies for update to authenticated
      using (
        public.is_workspace_member(workspace_id, auth.uid())
        and (public.is_workspace_manager(workspace_id, auth.uid()) or owner_id::text = public.workspace_member_id(workspace_id, auth.uid()) or created_by::text = public.workspace_member_id(workspace_id, auth.uid()))
      )
      with check (public.is_workspace_member(workspace_id, auth.uid()));
    create policy "Workspace delete crm_companies" on public.crm_companies for delete to authenticated
      using (public.is_workspace_manager(workspace_id, auth.uid()));
  end if;

  if to_regclass('public.crm_contacts') is not null then
    drop policy if exists "crm_contacts_select" on public.crm_contacts;
    drop policy if exists "crm_contacts_insert" on public.crm_contacts;
    drop policy if exists "crm_contacts_update" on public.crm_contacts;
    drop policy if exists "crm_contacts_delete" on public.crm_contacts;
    drop policy if exists "Team can see CRM contacts" on public.crm_contacts;
    drop policy if exists "Members create CRM contacts" on public.crm_contacts;
    drop policy if exists "Managers or owners update CRM contacts" on public.crm_contacts;
    drop policy if exists "Managers delete CRM contacts" on public.crm_contacts;
    create policy "Workspace read crm_contacts" on public.crm_contacts for select to authenticated
      using (public.can_access_workspace(workspace_id, auth.uid()));
    create policy "Workspace insert crm_contacts" on public.crm_contacts for insert to authenticated
      with check (
        public.is_workspace_member(workspace_id, auth.uid())
        and (public.is_workspace_manager(workspace_id, auth.uid()) or owner_id is null or owner_id::text = public.workspace_member_id(workspace_id, auth.uid()))
      );
    create policy "Workspace update crm_contacts" on public.crm_contacts for update to authenticated
      using (
        public.is_workspace_member(workspace_id, auth.uid())
        and (public.is_workspace_manager(workspace_id, auth.uid()) or owner_id::text = public.workspace_member_id(workspace_id, auth.uid()) or created_by::text = public.workspace_member_id(workspace_id, auth.uid()))
      )
      with check (public.is_workspace_member(workspace_id, auth.uid()));
    create policy "Workspace delete crm_contacts" on public.crm_contacts for delete to authenticated
      using (public.is_workspace_manager(workspace_id, auth.uid()));
  end if;

  if to_regclass('public.crm_deals') is not null then
    drop policy if exists "crm_deals_select" on public.crm_deals;
    drop policy if exists "crm_deals_insert" on public.crm_deals;
    drop policy if exists "crm_deals_update" on public.crm_deals;
    drop policy if exists "crm_deals_delete" on public.crm_deals;
    drop policy if exists "Team can see CRM deals" on public.crm_deals;
    drop policy if exists "Managers or self create CRM deals" on public.crm_deals;
    drop policy if exists "Managers or involved update CRM deals" on public.crm_deals;
    drop policy if exists "Managers delete CRM deals" on public.crm_deals;
    create policy "Workspace read crm_deals" on public.crm_deals for select to authenticated
      using (public.can_access_workspace(workspace_id, auth.uid()));
    create policy "Workspace insert crm_deals" on public.crm_deals for insert to authenticated
      with check (
        public.is_workspace_member(workspace_id, auth.uid())
        and (public.is_workspace_manager(workspace_id, auth.uid()) or assignee_id is null or assignee_id::text = public.workspace_member_id(workspace_id, auth.uid()))
      );
    create policy "Workspace update crm_deals" on public.crm_deals for update to authenticated
      using (
        public.is_workspace_member(workspace_id, auth.uid())
        and (public.is_workspace_manager(workspace_id, auth.uid()) or assignee_id::text = public.workspace_member_id(workspace_id, auth.uid()) or reporter_id::text = public.workspace_member_id(workspace_id, auth.uid()))
      )
      with check (public.is_workspace_member(workspace_id, auth.uid()));
    create policy "Workspace delete crm_deals" on public.crm_deals for delete to authenticated
      using (public.is_workspace_manager(workspace_id, auth.uid()));
  end if;

  if to_regclass('public.crm_activities') is not null then
    drop policy if exists "crm_activities_select" on public.crm_activities;
    drop policy if exists "crm_activities_insert" on public.crm_activities;
    drop policy if exists "crm_activities_update" on public.crm_activities;
    drop policy if exists "crm_activities_delete" on public.crm_activities;
    drop policy if exists "Team can see CRM activities" on public.crm_activities;
    drop policy if exists "Members create CRM activities" on public.crm_activities;
    drop policy if exists "Managers or owners update CRM activities" on public.crm_activities;
    drop policy if exists "Managers or owners delete CRM activities" on public.crm_activities;
    create policy "Workspace read crm_activities" on public.crm_activities for select to authenticated
      using (public.can_access_workspace(workspace_id, auth.uid()));
    create policy "Workspace insert crm_activities" on public.crm_activities for insert to authenticated
      with check (
        public.is_workspace_member(workspace_id, auth.uid())
        and (public.is_workspace_manager(workspace_id, auth.uid()) or owner_id is null or owner_id::text = public.workspace_member_id(workspace_id, auth.uid()))
      );
    create policy "Workspace update crm_activities" on public.crm_activities for update to authenticated
      using (
        public.is_workspace_member(workspace_id, auth.uid())
        and (public.is_workspace_manager(workspace_id, auth.uid()) or owner_id is null or owner_id::text = public.workspace_member_id(workspace_id, auth.uid()))
      )
      with check (public.is_workspace_member(workspace_id, auth.uid()));
    create policy "Workspace delete crm_activities" on public.crm_activities for delete to authenticated
      using (public.is_workspace_manager(workspace_id, auth.uid()) or owner_id::text = public.workspace_member_id(workspace_id, auth.uid()));
  end if;

  if to_regclass('public.notes') is not null then
    drop policy if exists "Own notes only" on public.notes;
    create policy "Own workspace notes only" on public.notes for all to authenticated
      using (user_id::text = auth.uid()::text and public.can_access_workspace(workspace_id, auth.uid()))
      with check (user_id::text = auth.uid()::text and public.can_access_workspace(workspace_id, auth.uid()));
  end if;

  if to_regclass('public.calendar_events') is not null then
    drop policy if exists "Authenticated users view calendar events" on public.calendar_events;
    drop policy if exists "Authenticated users create calendar events" on public.calendar_events;
    drop policy if exists "Authenticated users update calendar events" on public.calendar_events;
    drop policy if exists "Authenticated users delete calendar events" on public.calendar_events;
    drop policy if exists "Team can create events" on public.calendar_events;
    drop policy if exists "Team can delete events" on public.calendar_events;
    drop policy if exists "Team can read events" on public.calendar_events;
    drop policy if exists "Team can update events" on public.calendar_events;
    create policy "Workspace read calendar_events" on public.calendar_events for select to authenticated
      using (public.can_access_workspace(workspace_id, auth.uid()));
    create policy "Workspace create calendar_events" on public.calendar_events for insert to authenticated
      with check (public.is_workspace_member(workspace_id, auth.uid()));
    create policy "Workspace update calendar_events" on public.calendar_events for update to authenticated
      using (public.is_workspace_member(workspace_id, auth.uid()))
      with check (public.is_workspace_member(workspace_id, auth.uid()));
    create policy "Workspace delete calendar_events" on public.calendar_events for delete to authenticated
      using (public.is_workspace_member(workspace_id, auth.uid()));
  end if;

  if to_regclass('public.testing_issues') is not null then
    drop policy if exists "Authenticated users view testing issues" on public.testing_issues;
    drop policy if exists "Authenticated users create testing issues" on public.testing_issues;
    drop policy if exists "Authenticated users update testing issues" on public.testing_issues;
    drop policy if exists "Authenticated users delete testing issues" on public.testing_issues;
    drop policy if exists "Team can create testing issues" on public.testing_issues;
    drop policy if exists "Team can delete testing issues" on public.testing_issues;
    drop policy if exists "Team can update testing issues" on public.testing_issues;
    drop policy if exists "Team can view testing issues" on public.testing_issues;
    create policy "Workspace read testing_issues" on public.testing_issues for select to authenticated
      using (public.can_access_workspace(workspace_id, auth.uid()));
    create policy "Workspace create testing_issues" on public.testing_issues for insert to authenticated
      with check (public.is_workspace_member(workspace_id, auth.uid()));
    create policy "Workspace update testing_issues" on public.testing_issues for update to authenticated
      using (public.is_workspace_member(workspace_id, auth.uid()))
      with check (public.is_workspace_member(workspace_id, auth.uid()));
    create policy "Workspace delete testing_issues" on public.testing_issues for delete to authenticated
      using (public.is_workspace_manager(workspace_id, auth.uid()));
  end if;

  if to_regclass('public.testing_issue_comments') is not null then
    drop policy if exists "Authenticated users view testing comments" on public.testing_issue_comments;
    drop policy if exists "Authenticated users create testing comments" on public.testing_issue_comments;
    drop policy if exists "Team can create testing comments" on public.testing_issue_comments;
    drop policy if exists "Team can view testing comments" on public.testing_issue_comments;
    create policy "Workspace read testing_comments" on public.testing_issue_comments for select to authenticated
      using (public.can_access_workspace(workspace_id, auth.uid()));
    create policy "Workspace create testing_comments" on public.testing_issue_comments for insert to authenticated
      with check (public.is_workspace_member(workspace_id, auth.uid()));
  end if;

  if to_regclass('public.testing_issue_history') is not null then
    drop policy if exists "Authenticated users view testing history" on public.testing_issue_history;
    drop policy if exists "Authenticated users create testing history" on public.testing_issue_history;
    drop policy if exists "Team can create testing history" on public.testing_issue_history;
    drop policy if exists "Team can view testing history" on public.testing_issue_history;
    create policy "Workspace read testing_history" on public.testing_issue_history for select to authenticated
      using (public.can_access_workspace(workspace_id, auth.uid()));
    create policy "Workspace create testing_history" on public.testing_issue_history for insert to authenticated
      with check (public.is_workspace_member(workspace_id, auth.uid()));
  end if;

  if to_regclass('public.testing_github_connections') is not null then
    drop policy if exists "Authenticated users manage github connections" on public.testing_github_connections;
    drop policy if exists "Team can manage github connections" on public.testing_github_connections;
    create policy "Workspace read github connections" on public.testing_github_connections for select to authenticated
      using (public.can_access_workspace(workspace_id, auth.uid()));
    create policy "Workspace managers manage github connections" on public.testing_github_connections for all to authenticated
      using (public.is_workspace_manager(workspace_id, auth.uid()))
      with check (public.is_workspace_manager(workspace_id, auth.uid()));
  end if;

  if to_regclass('public.beacon_connections') is not null then
    drop policy if exists "Authorized users view beacon connections" on public.beacon_connections;
    drop policy if exists "Admins insert beacon connections" on public.beacon_connections;
    drop policy if exists "Admins update beacon connections" on public.beacon_connections;
    drop policy if exists "Admins create Beacon connection" on public.beacon_connections;
    drop policy if exists "Admins update Beacon connection" on public.beacon_connections;
    drop policy if exists "Beacon viewers read encrypted connection" on public.beacon_connections;
    create policy "Workspace read beacon connections" on public.beacon_connections for select to authenticated
      using (
        public.can_access_workspace(workspace_id, auth.uid())
        and (public.is_workspace_admin(workspace_id, auth.uid()) or auth.uid()::text = any(allowed_user_ids::text[]))
      );
    create policy "Workspace admins manage beacon connections" on public.beacon_connections for all to authenticated
      using (public.is_workspace_admin(workspace_id, auth.uid()))
      with check (public.is_workspace_admin(workspace_id, auth.uid()) and updated_by::text = auth.uid()::text);
  end if;

  if to_regclass('public.beacon_connection') is not null then
    drop policy if exists "Admins create Beacon connection" on public.beacon_connection;
    drop policy if exists "Admins update Beacon connection" on public.beacon_connection;
    drop policy if exists "Beacon viewers read encrypted connection" on public.beacon_connection;
    create policy "Workspace read beacon connection" on public.beacon_connection for select to authenticated
      using (
        public.can_access_workspace(workspace_id, auth.uid())
        and (public.is_workspace_admin(workspace_id, auth.uid()) or auth.uid()::text = any(allowed_user_ids::text[]))
      );
    create policy "Workspace admins manage beacon connection" on public.beacon_connection for all to authenticated
      using (public.is_workspace_admin(workspace_id, auth.uid()))
      with check (public.is_workspace_admin(workspace_id, auth.uid()) and updated_by::text = auth.uid()::text);
  end if;
end $$;

-- Scope storage.objects (workspace-docs bucket) by workspace_id prefix
do $$
begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists "Authenticated read workspace docs" on storage.objects;
    drop policy if exists "Authenticated upload workspace docs" on storage.objects;
    drop policy if exists "Authenticated update workspace docs" on storage.objects;
    drop policy if exists "Authenticated delete workspace docs" on storage.objects;
    drop policy if exists "Authenticated users can delete workspace docs" on storage.objects;
    drop policy if exists "Authenticated users can read workspace docs" on storage.objects;
    drop policy if exists "Authenticated users can update workspace docs" on storage.objects;
    drop policy if exists "Authenticated users can upload workspace docs" on storage.objects;

    create policy "Workspace read workspace docs"
      on storage.objects for select to authenticated
      using (
        bucket_id = 'workspace-docs'
        and (
          public.can_access_workspace(split_part(name, '/', 1), auth.uid())
          or public.can_access_workspace('ws-default', auth.uid()) and position('/' in name) = 0
        )
      );

    create policy "Workspace upload workspace docs"
      on storage.objects for insert to authenticated
      with check (
        bucket_id = 'workspace-docs'
        and public.is_workspace_member(split_part(name, '/', 1), auth.uid())
      );

    create policy "Workspace update workspace docs"
      on storage.objects for update to authenticated
      using (
        bucket_id = 'workspace-docs'
        and public.is_workspace_member(split_part(name, '/', 1), auth.uid())
      )
      with check (
        bucket_id = 'workspace-docs'
        and public.is_workspace_member(split_part(name, '/', 1), auth.uid())
      );

    create policy "Workspace delete workspace docs"
      on storage.objects for delete to authenticated
      using (
        bucket_id = 'workspace-docs'
        and public.is_workspace_member(split_part(name, '/', 1), auth.uid())
      );
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 11. Auth Signup Trigger & Secure Workspace Provisioning / Invite RPCs
-- ----------------------------------------------------------------------------
-- IMPORTANT: Never automatically grant Super Admin or insert new signups into another company!
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    split_part(coalesce(new.email, 'User'), '@', 1),
    'User'
  );

  insert into public.platform_user_profiles (user_id, email, full_name, status)
  values (new.id, coalesce(new.email, ''), v_name, 'active')
  on conflict (user_id) do update
  set email = excluded.email,
      full_name = case when platform_user_profiles.full_name = '' then excluded.full_name else platform_user_profiles.full_name end;

  return new;
end;
$$;

-- Preview invitation safely by SHA-256 of raw token (no raw token stored in DB)
create or replace function public.get_invitation_preview(_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
  v_inv record;
begin
  if _token is null or length(trim(_token)) < 16 then
    return jsonb_build_object('valid', false, 'reason', 'Invalid invitation link.');
  end if;

  v_hash := encode(digest(trim(_token), 'sha256'), 'hex');

  select
    i.id, i.workspace_id, i.email, i.name, i.role, i.status, i.expires_at,
    w.company_name, w.name as workspace_name, w.slug as workspace_slug, w.logo_url
  into v_inv
  from public.workspace_invitations i
  join public.workspaces w on w.id = i.workspace_id
  where i.token_hash = v_hash
  limit 1;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'Invitation not found.');
  end if;

  if v_inv.status <> 'pending' then
    return jsonb_build_object('valid', false, 'reason', 'This invitation has already been ' || v_inv.status || '.');
  end if;

  if v_inv.expires_at <= now() then
    return jsonb_build_object('valid', false, 'reason', 'This invitation has expired.');
  end if;

  return jsonb_build_object(
    'valid', true,
    'workspaceId', v_inv.workspace_id,
    'workspaceName', v_inv.workspace_name,
    'companyName', v_inv.company_name,
    'workspaceSlug', v_inv.workspace_slug,
    'logoUrl', v_inv.logo_url,
    'email', v_inv.email,
    'name', v_inv.name,
    'role', v_inv.role,
    'expiresAt', v_inv.expires_at
  );
end;
$$;

grant execute on function public.get_invitation_preview(text) to anon, authenticated;

-- Accept workspace invitation as the signed-in user
create or replace function public.accept_workspace_invitation(_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_full_name text;
  v_hash text;
  v_inv record;
  v_initials text;
  v_member_id text;
begin
  if v_uid is null then
    raise exception 'Authentication required to accept invitation.';
  end if;

  select email, coalesce(nullif(trim(raw_user_meta_data->>'full_name'), ''), split_part(email, '@', 1))
  into v_email, v_full_name
  from auth.users
  where id = v_uid;

  if not public.is_account_active(v_uid) then
    raise exception 'Your account is currently suspended.';
  end if;

  v_hash := encode(digest(trim(_token), 'sha256'), 'hex');

  select * into v_inv
  from public.workspace_invitations
  where token_hash = v_hash
  for update;

  if not found then
    raise exception 'Invitation not found.';
  end if;

  if v_inv.status <> 'pending' then
    raise exception 'Invitation is no longer active (%).', v_inv.status;
  end if;

  if v_inv.expires_at <= now() then
    update public.workspace_invitations set status = 'expired' where id = v_inv.id;
    raise exception 'Invitation has expired.';
  end if;

  if lower(coalesce(v_email, '')) <> lower(v_inv.email) then
    raise exception 'Please sign in with % to accept this invitation.', v_inv.email;
  end if;

  v_full_name := coalesce(nullif(trim(v_inv.name), ''), v_full_name);
  v_initials := upper(substr(regexp_replace(v_full_name, '[^a-zA-Z0-9]', '', 'g'), 1, 2));
  if v_initials = '' then v_initials := 'US'; end if;

  insert into public.workspace_memberships (workspace_id, user_id, role, status)
  values (v_inv.workspace_id, v_uid, v_inv.role, 'active')
  on conflict (workspace_id, user_id) do update
  set role = excluded.role, status = 'active';

  insert into public.user_roles (workspace_id, user_id, role)
  values (v_inv.workspace_id, v_uid, v_inv.role)
  on conflict (workspace_id, user_id) do update
  set role = excluded.role;

  select id::text into v_member_id
  from public.members
  where workspace_id = v_inv.workspace_id
    and (user_id = v_uid or lower(coalesce(email, '')) = lower(v_inv.email))
  limit 1;

  if v_member_id is null then
    insert into public.members (workspace_id, user_id, email, name, role, initials, color, availability)
    values (
      v_inv.workspace_id,
      v_uid,
      lower(v_email),
      v_full_name,
      case when v_inv.role = 'admin' then 'Company Admin' when v_inv.role = 'manager' then 'Project Manager' else 'Team Member' end,
      v_initials,
      'teal',
      'available'
    );
  else
    update public.members
    set user_id = v_uid,
        email = lower(v_email),
        name = coalesce(nullif(name, ''), v_full_name)
    where id::text = v_member_id;
  end if;

  update public.workspace_invitations
  set status = 'accepted',
      accepted_by = v_uid,
      accepted_at = now()
  where id = v_inv.id;

  insert into public.platform_audit_logs (actor_user_id, actor_email, actor_role, workspace_id, category, action, details)
  values (v_uid, v_email, v_inv.role::text, v_inv.workspace_id, 'user', 'Accepted workspace invitation', jsonb_build_object('role', v_inv.role));

  return jsonb_build_object('workspaceId', v_inv.workspace_id, 'role', v_inv.role);
end;
$$;

grant execute on function public.accept_workspace_invitation(text) to authenticated;

-- Self-serve workspace creation (only when enabled in platform_settings or called by Super Admin)
create or replace function public.create_self_serve_workspace(_company_name text, _workspace_name text, _slug text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_name text;
  v_initials text;
  v_ps jsonb;
  v_allow boolean;
  v_default_plan text;
  v_ws_id text;
  v_clean_slug text;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  if not public.is_account_active(v_uid) then
    raise exception 'Your account is suspended.';
  end if;

  select settings into v_ps from public.platform_settings where id = true;
  v_allow := coalesce((v_ps->'policies'->>'allowSelfServeWorkspaces')::boolean, false);
  v_default_plan := coalesce(nullif(v_ps->'defaults'->>'defaultPlanId', ''), 'free');

  if not v_allow and not public.is_super_admin(v_uid) then
    raise exception 'Self-serve workspace registration is disabled. Please ask a Super Admin or accept a company invitation.';
  end if;

  v_clean_slug := lower(regexp_replace(trim(_slug), '[^a-z0-9-]+', '-', 'g'));
  v_clean_slug := trim(both '-' from v_clean_slug);
  if v_clean_slug = '' then
    raise exception 'Invalid workspace slug.';
  end if;

  if exists (select 1 from public.workspaces where slug = v_clean_slug) then
    raise exception 'Workspace slug "%" is already taken.', v_clean_slug;
  end if;

  select email, coalesce(nullif(trim(raw_user_meta_data->>'full_name'), ''), split_part(email, '@', 1))
  into v_email, v_name
  from auth.users
  where id = v_uid;

  v_initials := upper(substr(regexp_replace(v_name, '[^a-zA-Z0-9]', '', 'g'), 1, 2));
  if v_initials = '' then v_initials := 'AD'; end if;

  v_ws_id := 'ws-' || substr(md5(random()::text || clock_timestamp()::text), 1, 10);

  insert into public.workspaces (id, name, company_name, slug, company_email, status, plan_id, created_by)
  values (v_ws_id, trim(_workspace_name), trim(_company_name), v_clean_slug, coalesce(v_email, ''), 'active', v_default_plan, v_uid);

  insert into public.workspace_subscriptions (workspace_id, plan_id, status, billing_cycle, payment_status)
  values (v_ws_id, v_default_plan, 'active', 'manual', 'none');

  insert into public.workspace_memberships (workspace_id, user_id, role, status)
  values (v_ws_id, v_uid, 'admin', 'active');

  insert into public.user_roles (workspace_id, user_id, role)
  values (v_ws_id, v_uid, 'admin');

  insert into public.members (workspace_id, user_id, email, name, role, initials, color, availability)
  values (v_ws_id, v_uid, coalesce(v_email, ''), v_name, 'Company Admin', v_initials, 'teal', 'available');

  insert into public.platform_audit_logs (actor_user_id, actor_email, actor_role, workspace_id, category, action, details)
  values (v_uid, coalesce(v_email, ''), 'admin', v_ws_id, 'workspace', 'Created workspace', jsonb_build_object('slug', v_clean_slug, 'planId', v_default_plan));

  return jsonb_build_object('workspaceId', v_ws_id, 'slug', v_clean_slug);
end;
$$;

grant execute on function public.create_self_serve_workspace(text, text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 12. Realtime Publication for SaaS Tables
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.workspaces; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.workspace_memberships; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.workspace_settings_store; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.platform_support_tickets; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.platform_support_messages; exception when duplicate_object then null; end;
  end if;
end $$;
