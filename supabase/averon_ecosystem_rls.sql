-- =============================================================================
-- AVERON — OPERATIONAL MANAGEMENT, TEAM COLLABORATION & ACCOUNT SYSTEM
-- Production PostgreSQL / Supabase Schema Blueprint & Row-Level Security (RLS)
--
-- IMPORTANT ARCHITECTURE NOTE:
-- The current Averon client app runs locally with IndexedDB + localStorage +
-- BroadcastChannel (no live Supabase instance is attached to this repo yet).
-- Apply this migration when provisioning Supabase Postgres, Auth, Storage,
-- and Realtime in production.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. ENUMS & CORE HELPERS
-- -----------------------------------------------------------------------------

do $$ begin
  create type public.averon_role as enum ('owner', 'manager', 'cashier', 'bartender', 'staff');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.duty_status as enum ('On Duty', 'Off Duty');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.task_priority as enum ('Low', 'Medium', 'High', 'Urgent');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.task_status as enum ('Pending', 'In Progress', 'Completed', 'Cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.issue_status as enum ('Open', 'In Progress', 'Resolved', 'Closed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.space_access_level as enum ('public', 'vip', 'staff_only', 'restricted');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.space_route_type as enum ('guest_route', 'staff_corridor', 'supply_route', 'emergency_exit');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.conversation_type as enum ('direct', 'group', 'management');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.announcement_type as enum ('General', 'Operational', 'Urgent', 'Schedule Change');
exception when duplicate_object then null; end $$;

-- Generic updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. ORGANIZATIONS, EVENTS & USER PROFILES
-- -----------------------------------------------------------------------------

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_user_id uuid not null,
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  description text,
  venue text not null,
  location_address text,
  date_label text not null,
  status text not null default 'Active' check (status in ('Active', 'Closure Proposed', 'Closed')),
  floor_plan_image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null,
  active_event_id uuid references public.events(id) on delete set null,
  role public.averon_role not null default 'staff',
  full_name text not null,
  email text not null,
  phone text,
  avatar_url text,
  staff_categories text[] not null default '{}',
  duty_status public.duty_status not null default 'Off Duty',
  account_status text not null default 'Active' check (account_status in ('Active', 'Invited', 'Suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.event_manager_delegations (
  event_id uuid primary key references public.events(id) on delete cascade,
  can_create_edit_spaces boolean not null default false,
  can_assign_staff_to_spaces boolean not null default true,
  can_edit_task_deadlines boolean not null default true,
  can_delete_tasks boolean not null default false,
  can_view_cashier_bartender_profiles boolean not null default true,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

-- Security-definer helper functions for RLS (avoids recursive RLS lookups)
create or replace function public.current_app_role()
returns public.averon_role
language sql stable security definer
set search_path = public
as $$
  select role from public.user_profiles where user_id = auth.uid();
$$;

create or replace function public.current_org_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select organization_id from public.user_profiles where user_id = auth.uid();
$$;

create or replace function public.is_event_in_org(p_event_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.events e
    where e.id = p_event_id
      and e.organization_id = public.current_org_id()
  );
$$;

create or replace function public.manager_can_manage_spaces(p_event_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.event_manager_delegations d
    where d.event_id = p_event_id
      and d.can_create_edit_spaces = true
  );
$$;

create or replace function public.manager_can_assign_spaces(p_event_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.event_manager_delegations d
    where d.event_id = p_event_id
      and d.can_assign_staff_to_spaces = true
  );
$$;

-- -----------------------------------------------------------------------------
-- 3. EVENT SPACES, CONNECTIONS & ASSIGNMENTS
-- -----------------------------------------------------------------------------

create table if not exists public.event_spaces (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null,
  category text not null,
  custom_category text,
  description text not null default '',
  capacity integer,
  access_restriction public.space_access_level not null default 'public',
  operational_instructions text not null default '',
  equipment_notes text,
  reference_image_url text,
  is_active boolean not null default true,
  pos_x numeric(5,2) not null default 50 check (pos_x between 0 and 100),
  pos_y numeric(5,2) not null default 50 check (pos_y between 0 and 100),
  responsible_manager_id uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_event_spaces_event on public.event_spaces(event_id);

create table if not exists public.event_space_connections (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  from_space_id uuid not null references public.event_spaces(id) on delete cascade,
  to_space_id uuid not null references public.event_spaces(id) on delete cascade,
  route_type public.space_route_type not null default 'guest_route',
  label text,
  created_at timestamptz not null default now(),
  constraint no_self_connection check (from_space_id <> to_space_id)
);

create index if not exists idx_space_connections_event on public.event_space_connections(event_id);

create table if not exists public.event_space_assignments (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.event_spaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz not null default now(),
  unique (space_id, user_id)
);

create index if not exists idx_space_assignments_user on public.event_space_assignments(user_id);

-- -----------------------------------------------------------------------------
-- 4. TASKS & COMMENTS (SINGLE SHARED SYSTEM ACROSS OWNER, MANAGER & STAFF)
-- -----------------------------------------------------------------------------

create table if not exists public.event_tasks (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null,
  description text not null,
  category text not null,
  priority public.task_priority not null default 'Medium',
  status public.task_status not null default 'Pending',
  space_id uuid references public.event_spaces(id) on delete set null,
  location text,
  instructions text,
  attachment_url text,
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_by_role public.averon_role not null,
  start_date timestamptz,
  assigned_at timestamptz not null default now(),
  deadline timestamptz not null,
  completed_at timestamptz,
  requires_approval boolean not null default false,
  approval_status text not null default 'Not Required'
    check (approval_status in ('Not Required', 'Pending Review', 'Approved', 'Rejected')),
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_event_tasks_event on public.event_tasks(event_id);
create index if not exists idx_event_tasks_status on public.event_tasks(status);

create table if not exists public.event_task_assignees (
  task_id uuid not null references public.event_tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (task_id, user_id)
);

create index if not exists idx_task_assignees_user on public.event_task_assignees(user_id);

create table if not exists public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.event_tasks(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_task_comments_task on public.task_comments(task_id);

-- -----------------------------------------------------------------------------
-- 5. OPERATIONAL ISSUES & REPORTS
-- -----------------------------------------------------------------------------

create table if not exists public.operational_issues (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null,
  description text not null,
  category text not null,
  priority public.task_priority not null default 'Medium',
  status public.issue_status not null default 'Open',
  space_id uuid references public.event_spaces(id) on delete set null,
  related_task_id uuid references public.event_tasks(id) on delete set null,
  reported_by uuid not null references auth.users(id) on delete cascade,
  assigned_to uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_issues_event_status on public.operational_issues(event_id, status);

create table if not exists public.issue_comments (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.operational_issues(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  message text not null,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 6. TEAM COMMUNICATION & ANNOUNCEMENTS
-- -----------------------------------------------------------------------------

create table if not exists public.team_conversations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  type public.conversation_type not null default 'direct',
  title text not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.team_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.team_conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  attachment_url text,
  attachment_name text,
  read_by_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conversation on public.messages(conversation_id, created_at);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null,
  body text not null,
  type public.announcement_type not null default 'General',
  target_roles public.averon_role[] not null default array['staff','manager','cashier','bartender','owner']::public.averon_role[],
  published_by uuid references auth.users(id) on delete set null,
  read_by_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 7. GLOBAL NOTIFICATIONS, PREFERENCES & AUDIT LOG
-- -----------------------------------------------------------------------------

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events(id) on delete cascade,
  title text not null,
  message text not null,
  category text not null check (category in ('task','message','issue','venue','announcement','payment','stock','refund','system')),
  severity text not null default 'info' check (severity in ('info','warning','success','error')),
  target_roles public.averon_role[] not null default '{}',
  target_member_ids uuid[],
  read_by_ids uuid[] not null default '{}',
  entity_type text check (entity_type in ('task','issue','conversation','announcement','space','order','stock')),
  entity_id text,
  deep_link_tab text,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_created on public.notifications(created_at desc);

create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme_preference text not null default 'system' check (theme_preference in ('light','dark','system')),
  language text not null default 'en' check (language in ('en','fr')),
  notify_tasks boolean not null default true,
  notify_messages boolean not null default true,
  notify_announcements boolean not null default true,
  notify_issues boolean not null default true,
  notify_schedule_changes boolean not null default true,
  notify_venue_changes boolean not null default true,
  notify_pos_orders boolean not null default false,
  notify_stock_alerts boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events(id) on delete set null,
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text not null,
  actor_role public.averon_role not null,
  action text not null,
  entity text not null,
  detail text not null,
  created_at timestamptz not null default now()
);

-- Updated-at triggers
create or replace trigger trg_events_updated before update on public.events for each row execute function public.set_updated_at();
create or replace trigger trg_profiles_updated before update on public.user_profiles for each row execute function public.set_updated_at();
create or replace trigger trg_spaces_updated before update on public.event_spaces for each row execute function public.set_updated_at();
create or replace trigger trg_tasks_updated before update on public.event_tasks for each row execute function public.set_updated_at();
create or replace trigger trg_issues_updated before update on public.operational_issues for each row execute function public.set_updated_at();
create or replace trigger trg_conversations_updated before update on public.team_conversations for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 8. ROW-LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------

alter table public.organizations enable row level security;
alter table public.events enable row level security;
alter table public.user_profiles enable row level security;
alter table public.event_manager_delegations enable row level security;
alter table public.event_spaces enable row level security;
alter table public.event_space_connections enable row level security;
alter table public.event_space_assignments enable row level security;
alter table public.event_tasks enable row level security;
alter table public.event_task_assignees enable row level security;
alter table public.task_comments enable row level security;
alter table public.operational_issues enable row level security;
alter table public.issue_comments enable row level security;
alter table public.team_conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.announcements enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.audit_logs enable row level security;

-- User Profiles: self-read/whitelist update; Owner/Manager read org roster
create policy "profiles_select_org" on public.user_profiles
  for select using (user_id = auth.uid() or organization_id = public.current_org_id());

create policy "profiles_update_self_whitelist" on public.user_profiles
  for update using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and role = (select p.role from public.user_profiles p where p.user_id = auth.uid())
    and email = (select p.email from public.user_profiles p where p.user_id = auth.uid())
  );

-- Event Manager Delegations: Owner only write, org members read
create policy "delegations_read_org" on public.event_manager_delegations
  for select using (public.is_event_in_org(event_id));

create policy "delegations_owner_all" on public.event_manager_delegations
  for all using (public.is_event_in_org(event_id) and public.current_app_role() = 'owner')
  with check (public.is_event_in_org(event_id) and public.current_app_role() = 'owner');

-- Event Spaces: all org members view; Owner full CRUD; Manager only if delegated
create policy "spaces_select_org" on public.event_spaces
  for select using (public.is_event_in_org(event_id));

create policy "spaces_write_owner_or_delegated_manager" on public.event_spaces
  for all using (
    public.is_event_in_org(event_id) and (
      public.current_app_role() = 'owner'
      or (public.current_app_role() = 'manager' and public.manager_can_manage_spaces(event_id))
    )
  )
  with check (
    public.is_event_in_org(event_id) and (
      public.current_app_role() = 'owner'
      or (public.current_app_role() = 'manager' and public.manager_can_manage_spaces(event_id))
    )
  );

create policy "space_connections_select_org" on public.event_space_connections
  for select using (public.is_event_in_org(event_id));

create policy "space_connections_write_owner_or_delegated" on public.event_space_connections
  for all using (
    public.is_event_in_org(event_id) and (
      public.current_app_role() = 'owner'
      or (public.current_app_role() = 'manager' and public.manager_can_manage_spaces(event_id))
    )
  );

create policy "space_assignments_select_org" on public.event_space_assignments
  for select using (
    exists (select 1 from public.event_spaces s where s.id = space_id and public.is_event_in_org(s.event_id))
  );

create policy "space_assignments_write_owner_or_delegated" on public.event_space_assignments
  for all using (
    exists (
      select 1 from public.event_spaces s
      where s.id = space_id
        and public.is_event_in_org(s.event_id)
        and (
          public.current_app_role() = 'owner'
          or (public.current_app_role() = 'manager' and public.manager_can_assign_spaces(s.event_id))
        )
    )
  );

-- Event Tasks: Owner/Manager full management (with Staff restricted to assigned rows + status execution)
create policy "tasks_select_scoped" on public.event_tasks
  for select using (
    public.is_event_in_org(event_id) and (
      public.current_app_role() in ('owner', 'manager')
      or exists (
        select 1 from public.event_task_assignees a
        where a.task_id = id and a.user_id = auth.uid()
      )
    )
  );

create policy "tasks_insert_mgmt" on public.event_tasks
  for insert with check (
    public.is_event_in_org(event_id) and public.current_app_role() in ('owner', 'manager')
  );

create policy "tasks_update_mgmt_or_assignee_status" on public.event_tasks
  for update using (
    public.is_event_in_org(event_id) and (
      public.current_app_role() in ('owner', 'manager')
      or exists (
        select 1 from public.event_task_assignees a
        where a.task_id = id and a.user_id = auth.uid()
      )
    )
  );

create policy "tasks_delete_owner_or_delegated_manager" on public.event_tasks
  for delete using (
    public.is_event_in_org(event_id) and (
      public.current_app_role() = 'owner'
      or (
        public.current_app_role() = 'manager'
        and exists (
          select 1 from public.event_manager_delegations d
          where d.event_id = event_tasks.event_id and d.can_delete_tasks = true
        )
      )
    )
  );

-- Conversations & Messages: strictly participant-scoped; 'management' channel restricted to Owner & Manager
create policy "conversations_select_participant" on public.team_conversations
  for select using (
    public.is_event_in_org(event_id) and (
      public.current_app_role() = 'owner'
      or (
        (type <> 'management' or public.current_app_role() = 'manager')
        and exists (
          select 1 from public.conversation_members cm
          where cm.conversation_id = id and cm.user_id = auth.uid()
        )
      )
    )
  );

create policy "messages_select_participant" on public.messages
  for select using (
    exists (
      select 1 from public.team_conversations c
      where c.id = conversation_id
        and public.is_event_in_org(c.event_id)
        and (
          public.current_app_role() = 'owner'
          or (
            (c.type <> 'management' or public.current_app_role() = 'manager')
            and exists (
              select 1 from public.conversation_members cm
              where cm.conversation_id = c.id and cm.user_id = auth.uid()
            )
          )
        )
    )
  );

create policy "messages_insert_participant" on public.messages
  for insert with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = messages.conversation_id and cm.user_id = auth.uid()
    )
  );

-- Operational Issues: any authenticated org member can report; Owner/Manager manage status/assignment
create policy "issues_select_org" on public.operational_issues
  for select using (
    public.is_event_in_org(event_id) and (
      public.current_app_role() in ('owner', 'manager')
      or reported_by = auth.uid()
      or assigned_to = auth.uid()
    )
  );

create policy "issues_insert_org" on public.operational_issues
  for insert with check (
    public.is_event_in_org(event_id) and reported_by = auth.uid()
  );

create policy "issues_update_mgmt" on public.operational_issues
  for update using (
    public.is_event_in_org(event_id) and public.current_app_role() in ('owner', 'manager')
  );

-- Announcements: org members read role-targeted; Owner/Manager write
create policy "announcements_select_targeted" on public.announcements
  for select using (
    public.is_event_in_org(event_id)
    and public.current_app_role() = any(target_roles)
  );

create policy "announcements_write_mgmt" on public.announcements
  for all using (
    public.is_event_in_org(event_id) and public.current_app_role() in ('owner', 'manager')
  );

-- Notifications: participant & role scoped
create policy "notifications_select_scoped" on public.notifications
  for select using (
    public.current_app_role() = any(target_roles)
    and (target_member_ids is null or auth.uid() = any(target_member_ids))
  );

-- Preferences: private per user
create policy "prefs_self_all" on public.notification_preferences
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Audit logs: append by org members, read by Owner/Manager only
create policy "audit_select_mgmt" on public.audit_logs
  for select using (public.current_app_role() in ('owner', 'manager'));

create policy "audit_insert_self" on public.audit_logs
  for insert with check (actor_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 9. SUPABASE REALTIME SUBSCRIPTION PUBLICATIONS
-- -----------------------------------------------------------------------------
alter publication supabase_realtime add table
  public.event_tasks,
  public.task_comments,
  public.messages,
  public.announcements,
  public.operational_issues,
  public.event_spaces,
  public.event_space_assignments,
  public.notifications;
