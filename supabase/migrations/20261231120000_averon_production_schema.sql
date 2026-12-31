-- Averon production schema (replaces averon_ecosystem_rls.sql + staff_rls.sql blueprints)
-- Design notes:
-- * Money/stock/cash/prep/closure mutations happen ONLY through the RPCs at the bottom
--   (SECURITY DEFINER, single-transaction, idempotent via client_op_id).
-- * app_members.auth_user_id links to Supabase Auth users later (P0-1 deferred by owner
--   decision): nullable, no FK yet, so the schema also runs on plain PostgreSQL.
-- * RLS policies target `authenticated` via current_member_id(); the Next.js server
--   (service-role key, server-only) bypasses RLS and re-checks actor role from DB rows.
-- * Card payments are intentionally absent: operational scope is Cash + Orange Money.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- legacy reconciliation
-- The deleted averon_ecosystem_rls.sql blueprint was applied MANUALLY to some
-- projects (verified live 2026-12-31: all 19 legacy tables exist, app_members
-- does not). If that legacy schema is present AND empty, drop it so the schema
-- below can be created cleanly. If any legacy table contains rows, abort loudly
-- instead of destroying data — reconcile manually first.
do $$
declare
  v_table text;
  v_count bigint;
  v_tables text[] := array[
    'organizations','app_members','organization_memberships','events','bars','event_memberships',
    'products','ticket_counters','orders','order_items','payments','stock_movements',
    'stock_adjustment_requests','cash_register_sessions','cash_movements','event_closures',
    'event_tasks','event_task_assignees','task_comments','task_reports','event_spaces',
    'space_connections','space_assignments','operational_issues','incident_reports','issue_comments',
    'team_conversations','conversation_members','messages','announcements','notifications',
    'notification_reads','member_preferences','manager_delegations','audit_logs',
    'user_profiles','event_manager_delegations','event_space_connections','event_space_assignments',
    'notification_preferences','message_reads','client_operations'
  ];
begin
  if to_regclass('public.user_profiles') is not null and to_regclass('public.app_members') is null then
    foreach v_table in array v_tables loop
      if to_regclass('public.' || v_table) is not null then
        execute format('select count(*) from public.%I', v_table) into v_count;
        if v_count > 0 then
          raise exception 'Legacy Averon table public.% contains % row(s); refusing to drop data. Reconcile or empty the legacy blueprint schema manually, then re-run migrations.', v_table, v_count;
        end if;
      end if;
    end loop;
    execute 'drop function if exists public.current_app_role() cascade';
    execute 'drop function if exists public.current_org_id() cascade';
    execute 'drop function if exists public.is_event_in_org(uuid) cascade';
    execute 'drop function if exists public.manager_can_manage_spaces(uuid) cascade';
    execute 'drop function if exists public.manager_can_assign_spaces(uuid) cascade';
    execute 'drop function if exists public.current_user_role(uuid) cascade';
    execute 'drop function if exists public.is_assigned_to_event(uuid) cascade';
    foreach v_table in array v_tables loop
      execute format('drop table if exists public.%I cascade', v_table);
    end loop;
    execute 'drop type if exists public.event_status cascade';
    execute 'drop type if exists public.task_priority cascade';
    execute 'drop type if exists public.task_status cascade';
    execute 'drop type if exists public.issue_status cascade';
    execute 'drop type if exists public.space_access_level cascade';
    execute 'drop type if exists public.space_route_type cascade';
    execute 'drop type if exists public.conversation_type cascade';
    execute 'drop type if exists public.announcement_type cascade';
    execute 'drop type if exists public.averon_role cascade';
    execute 'drop type if exists public.duty_status cascade';
  end if;
end $$;

-- ---------------------------------------------------------------- enums
do $$ begin create type averon_role as enum ('owner','manager','cashier','bartender','staff'); exception when duplicate_object then null; end $$;
do $$ begin create type duty_status as enum ('On Duty','Off Duty'); exception when duplicate_object then null; end $$;
do $$ begin create type account_status as enum ('Active','Invited','Suspended'); exception when duplicate_object then null; end $$;
do $$ begin create type event_status as enum ('Draft','Active','Closure Proposed','Closed'); exception when duplicate_object then null; end $$;
do $$ begin create type bar_status as enum ('Active','Paused','High Load'); exception when duplicate_object then null; end $$;
do $$ begin create type payment_method as enum ('Cash','Orange Money'); exception when duplicate_object then null; end $$;
do $$ begin create type payment_status as enum ('Completed','Pending','Failed','Cancelled','Refunded'); exception when duplicate_object then null; end $$;
do $$ begin create type fulfillment_status as enum ('Pending','Accepted','Preparing','Ready','Picked Up','Cancelled'); exception when duplicate_object then null; end $$;

create sequence if not exists averon_tx_seq;

-- ---------------------------------------------------------------- helpers
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

-- ---------------------------------------------------------------- organizations & members
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_members (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  email text,
  full_name text not null,
  phone text,
  avatar_url text,
  role averon_role not null default 'staff',
  duty_status duty_status not null default 'Off Duty',
  account_status account_status not null default 'Active',
  staff_categories text[] not null default '{}',
  orders_handled int not null default 0,
  avg_speed_seconds numeric not null default 0,
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists app_members_email_unique on public.app_members (lower(email)) where email is not null;

create table if not exists public.organization_memberships (
  member_id uuid not null references public.app_members(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  role averon_role not null,
  created_at timestamptz not null default now(),
  primary key (member_id, organization_id)
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  venue text not null default '',
  date_label text not null default '',
  status event_status not null default 'Draft',
  target_revenue numeric not null default 0,
  description text,
  location_address text,
  floor_plan_image_url text,
  schedule jsonb not null default '[]'::jsonb,
  zones jsonb not null default '[]'::jsonb,
  contacts jsonb not null default '[]'::jsonb,
  guidelines text[] not null default '{}',
  proposed_by uuid references public.app_members(id) on delete set null,
  proposed_at timestamptz,
  closed_by uuid references public.app_members(id) on delete set null,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_events_org on public.events(organization_id);

create table if not exists public.bars (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  zone text not null default '',
  status bar_status not null default 'Active',
  capacity_per_hour int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_bars_event on public.bars(event_id);

create table if not exists public.event_memberships (
  event_id uuid not null references public.events(id) on delete cascade,
  member_id uuid not null references public.app_members(id) on delete cascade,
  role averon_role not null,
  assigned_bar_id uuid references public.bars(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (event_id, member_id)
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  bar_id uuid not null references public.bars(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  category text not null default 'General',
  price numeric(12,2) not null check (price >= 0),
  stock int not null default 0 check (stock >= 0),
  low_stock_threshold int not null default 5,
  is_out_of_stock boolean not null default false,
  prep_seconds_estimate int not null default 60,
  image_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_products_bar on public.products(bar_id);
create index if not exists idx_products_event on public.products(event_id);

-- ---------------------------------------------------------------- commerce
create table if not exists public.ticket_counters (
  event_id uuid primary key references public.events(id) on delete cascade,
  next_number int not null default 1
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  bar_id uuid not null references public.bars(id) on delete cascade,
  cashier_id uuid not null references public.app_members(id),
  session_id uuid,
  client_op_id uuid unique,
  reference text not null unique,
  ticket_code text not null unique,
  subtotal numeric(12,2) not null check (subtotal >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  discount_reason text,
  total numeric(12,2) not null check (total >= 0),
  payment_method payment_method not null,
  payment_status payment_status not null,
  fulfillment_status fulfillment_status not null default 'Pending',
  bartender_id uuid references public.app_members(id) on delete set null,
  om_reference text,
  refund_requested boolean not null default false,
  refund_requested_by uuid references public.app_members(id) on delete set null,
  refund_requested_at timestamptz,
  refund_reason text,
  refund_authorized_by uuid references public.app_members(id) on delete set null,
  refund_authorizer_name text,
  refund_authorized_at timestamptz,
  accepted_at timestamptz,
  prep_started_at timestamptz,
  ready_at timestamptz,
  picked_up_at timestamptz,
  offline_created boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_discount_le_total check (discount_amount <= subtotal)
);
create index if not exists idx_orders_event_created on public.orders(event_id, created_at desc);
create index if not exists idx_orders_bar_status on public.orders(bar_id, fulfillment_status);
create index if not exists idx_orders_cashier on public.orders(cashier_id);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  name text not null,
  unit_price numeric(12,2) not null,
  qty int not null check (qty > 0),
  line_total numeric(12,2) not null
);
create index if not exists idx_order_items_order on public.order_items(order_id);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  kind text not null check (kind in ('Sale','Refund','Cancellation')),
  method payment_method not null,
  amount numeric(12,2) not null,
  status text not null check (status in ('Completed','Pending','Failed','Reversed')),
  provider_reference text,
  actor_id uuid references public.app_members(id) on delete set null,
  client_op_id uuid unique,
  created_at timestamptz not null default now()
);
create index if not exists idx_payments_order on public.payments(order_id);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  actor_id uuid references public.app_members(id) on delete set null,
  kind text not null check (kind in ('sale','restock','adjustment','rupture','transfer','correction','refund_restore','cancel_restore')),
  qty_delta int not null,
  stock_before int not null,
  stock_after int not null,
  reason text,
  ref_order_id uuid references public.orders(id) on delete set null,
  client_op_id uuid unique,
  created_at timestamptz not null default now()
);
create index if not exists idx_stock_movements_product on public.stock_movements(product_id, created_at desc);

create table if not exists public.stock_adjustment_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  requester_id uuid not null references public.app_members(id),
  current_qty int not null,
  proposed_qty int not null,
  reason text not null default '',
  type text not null check (type in ('adjustment','rupture','anomaly')),
  requires_owner boolean not null default false,
  status text not null default 'Pending' check (status in ('Pending','Approved','Rejected')),
  reviewer_id uuid references public.app_members(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.cash_register_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  cashier_id uuid not null references public.app_members(id),
  status text not null default 'open' check (status in ('open','closed')),
  initial_float numeric(12,2) not null default 0 check (initial_float >= 0),
  counted_cash numeric(12,2),
  variance numeric(12,2),
  notes text,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references public.app_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists cash_sessions_one_open_per_cashier
  on public.cash_register_sessions(event_id, cashier_id) where status = 'open';

create table if not exists public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.cash_register_sessions(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid not null references public.app_members(id),
  approver_id uuid references public.app_members(id) on delete set null,
  type text not null check (type in ('in','out')),
  amount numeric(12,2) not null check (amount > 0),
  reason text not null default '',
  client_op_id uuid unique,
  created_at timestamptz not null default now()
);
create index if not exists idx_cash_movements_session on public.cash_movements(session_id);

alter table public.orders add constraint orders_session_fk
  foreign key (session_id) references public.cash_register_sessions(id) on delete set null;

create table if not exists public.event_closures (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  proposed_by uuid references public.app_members(id) on delete set null,
  proposed_at timestamptz,
  confirmed_by uuid references public.app_members(id) on delete set null,
  confirmed_at timestamptz,
  snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- operations (tasks/issues/comms/spaces)
create table if not exists public.event_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null,
  description text not null default '',
  category text not null default 'General Operations',
  priority text not null default 'Medium' check (priority in ('Low','Medium','High','Urgent')),
  status text not null default 'Pending' check (status in ('Pending','In Progress','Completed','Cancelled')),
  space_id uuid,
  assigned_by uuid references public.app_members(id) on delete set null,
  assigned_by_role text not null default 'manager',
  deadline timestamptz not null default now(),
  start_date timestamptz,
  instructions text,
  location text,
  attachment_url text,
  requires_approval boolean not null default false,
  approval_status text not null default 'Not Required' check (approval_status in ('Not Required','Pending Review','Approved','Changes Requested')),
  approved_by uuid references public.app_members(id) on delete set null,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_event_tasks_event_status on public.event_tasks(event_id, status);

create table if not exists public.event_task_assignees (
  task_id uuid not null references public.event_tasks(id) on delete cascade,
  member_id uuid not null references public.app_members(id) on delete cascade,
  primary key (task_id, member_id)
);

create table if not exists public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.event_tasks(id) on delete cascade,
  author_id uuid not null references public.app_members(id),
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.task_reports (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.event_tasks(id) on delete cascade,
  type text not null check (type in ('problem','assistance')),
  message text not null,
  reported_by_id uuid not null references public.app_members(id),
  created_at timestamptz not null default now()
);

create table if not exists public.event_spaces (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null,
  description text not null default '',
  category text not null default 'Custom',
  location text not null default '',
  image_url text,
  capacity int,
  access_restriction text not null default 'public',
  instructions text not null default '',
  responsible_manager_id uuid references public.app_members(id) on delete set null,
  equipment text[] not null default '{}',
  is_active boolean not null default true,
  map_x numeric,
  map_y numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_event_spaces_event on public.event_spaces(event_id);

create table if not exists public.space_connections (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  from_space_id uuid not null references public.event_spaces(id) on delete cascade,
  to_space_id uuid not null references public.event_spaces(id) on delete cascade,
  route_type text not null default 'guest_route',
  label text,
  created_at timestamptz not null default now(),
  constraint space_connections_not_self check (from_space_id <> to_space_id)
);

create table if not exists public.space_assignments (
  space_id uuid not null references public.event_spaces(id) on delete cascade,
  member_id uuid not null references public.app_members(id) on delete cascade,
  primary key (space_id, member_id)
);

create table if not exists public.operational_issues (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null,
  description text not null default '',
  category text not null default 'Operational Difficulty',
  priority text not null default 'Medium',
  status text not null default 'Open' check (status in ('Open','In Progress','Resolved','Closed')),
  space_id uuid references public.event_spaces(id) on delete set null,
  location text,
  linked_task_id uuid references public.event_tasks(id) on delete set null,
  reported_by uuid not null references public.app_members(id),
  assigned_to uuid references public.app_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.incident_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  bar_id uuid references public.bars(id) on delete set null,
  title text not null,
  severity text not null default 'Low' check (severity in ('Low','Medium','High')),
  status text not null default 'Open' check (status in ('Open','Resolved')),
  reported_by uuid not null references public.app_members(id),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.issue_comments (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.operational_issues(id) on delete cascade,
  author_id uuid not null references public.app_members(id),
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.team_conversations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  type text not null default 'group' check (type in ('direct','group','management')),
  title text not null,
  created_by uuid references public.app_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.team_conversations(id) on delete cascade,
  member_id uuid not null references public.app_members(id) on delete cascade,
  primary key (conversation_id, member_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.team_conversations(id) on delete cascade,
  sender_id uuid not null references public.app_members(id),
  body text not null,
  attachment_url text,
  attachment_name text,
  created_at timestamptz not null default now()
);
create index if not exists idx_messages_conversation on public.messages(conversation_id, created_at);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null,
  body text not null,
  type text not null default 'General',
  target_roles text[] not null default '{}',
  published_by uuid not null references public.app_members(id),
  read_by_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid references public.events(id) on delete cascade,
  category text not null default 'system',
  severity text not null default 'info',
  title text not null,
  message text not null default '',
  target_roles text[] not null default '{}',
  target_member_ids uuid[] not null default '{}',
  entity_type text,
  entity_id text,
  deep_link_tab text,
  created_at timestamptz not null default now()
);
create index if not exists idx_notifications_org_created on public.notifications(organization_id, created_at desc);

create table if not exists public.notification_reads (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  member_id uuid not null references public.app_members(id) on delete cascade,
  primary key (notification_id, member_id)
);

create table if not exists public.member_preferences (
  member_id uuid primary key references public.app_members(id) on delete cascade,
  prefs jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.manager_delegations (
  event_id uuid primary key references public.events(id) on delete cascade,
  member_id uuid not null references public.app_members(id) on delete cascade,
  can_manage_space_assignments boolean not null default true,
  can_edit_event_spaces boolean not null default false,
  can_manage_staff_categories boolean not null default false,
  can_approve_tasks boolean not null default false,
  updated_by uuid references public.app_members(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.message_reads (
  conversation_id uuid not null references public.team_conversations(id) on delete cascade,
  member_id uuid not null references public.app_members(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, member_id)
);

create table if not exists public.client_operations (
  op_id uuid primary key,
  actor_id uuid references public.app_members(id) on delete set null,
  type text not null,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid references public.events(id) on delete set null,
  actor_id uuid references public.app_members(id) on delete set null,
  actor_name text not null,
  actor_role text,
  action text not null,
  entity text not null,
  entity_type text,
  entity_id text,
  summary text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_audit_logs_event_created on public.audit_logs(event_id, created_at desc);
create index if not exists idx_audit_logs_org_created on public.audit_logs(organization_id, created_at desc);

-- space_id on tasks now that spaces exist
alter table public.event_tasks add constraint event_tasks_space_fk
  foreign key (space_id) references public.event_spaces(id) on delete set null;

-- ---------------------------------------------------------------- updated_at triggers
do $$ declare t text; begin
  foreach t in array array[
    'organizations','app_members','events','bars','products','orders','cash_register_sessions',
    'event_tasks','event_spaces','operational_issues','incident_reports','team_conversations',
    'announcements','manager_delegations'] loop
    execute format('drop trigger if exists trg_%s_updated on public.%I', t, t);
    execute format('create trigger trg_%s_updated before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- RLS helpers (authenticated path; service-role bypasses)
create or replace function public.current_member_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.app_members where auth_user_id = auth.uid() limit 1
$$;

create or replace function public.is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.organization_memberships om
    where om.organization_id = p_org and om.member_id = public.current_member_id())
$$;

create or replace function public.org_role(p_org uuid) returns text
language sql stable security definer set search_path = public as $$
  select role::text from public.organization_memberships om
    where om.organization_id = p_org and om.member_id = public.current_member_id() limit 1
$$;

create or replace function public.is_event_member(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.event_memberships em
    where em.event_id = p_event and em.member_id = public.current_member_id())
    or exists (select 1 from public.events e join public.organization_memberships om
      on om.organization_id = e.organization_id
      where e.id = p_event and om.member_id = public.current_member_id() and om.role in ('owner','manager'))
$$;

create or replace function public.event_role(p_event uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select role::text from public.event_memberships em where em.event_id = p_event and em.member_id = public.current_member_id() limit 1),
    (select om.role::text from public.events e join public.organization_memberships om on om.organization_id = e.organization_id
      where e.id = p_event and om.member_id = public.current_member_id() limit 1),
    (select role::text from public.app_members where id = public.current_member_id() limit 1))
$$;

-- ---------------------------------------------------------------- RLS enable + policies
do $$ declare t text; begin
  foreach t in array array[
    'organizations','app_members','organization_memberships','events','bars','event_memberships',
    'products','orders','order_items','payments','stock_movements','stock_adjustment_requests',
    'cash_register_sessions','cash_movements','event_closures','event_tasks','event_task_assignees',
    'task_comments','task_reports','event_spaces','space_connections','space_assignments',
    'operational_issues','incident_reports','issue_comments','team_conversations','conversation_members',
    'messages','announcements','notifications','notification_reads','member_preferences',
    'manager_delegations','audit_logs','ticket_counters','message_reads','client_operations'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- organizations
drop policy if exists orgs_select_member on public.organizations;
create policy orgs_select_member on public.organizations for select to authenticated using (public.is_org_member(id));
drop policy if exists orgs_insert_authenticated on public.organizations;
create policy orgs_insert_authenticated on public.organizations for insert to authenticated with check (true);
drop policy if exists orgs_update_owner on public.organizations;
create policy orgs_update_owner on public.organizations for update to authenticated
  using (public.org_role(id) = 'owner') with check (public.org_role(id) = 'owner');

-- app_members
drop policy if exists members_select_org_or_self on public.app_members;
create policy members_select_org_or_self on public.app_members for select to authenticated using (
  id = public.current_member_id()
  or exists (select 1 from public.organization_memberships om1 join public.organization_memberships om2
    on om1.organization_id = om2.organization_id
    where om1.member_id = public.current_member_id() and om2.member_id = app_members.id));
drop policy if exists members_insert_authenticated on public.app_members;
create policy members_insert_authenticated on public.app_members for insert to authenticated with check (true);
drop policy if exists members_update_self_or_admin on public.app_members;
create policy members_update_self_or_admin on public.app_members for update to authenticated
  using (id = public.current_member_id()
    or exists (select 1 from public.organization_memberships om
      where om.member_id = app_members.id and om.role in ('owner','manager')
        and public.is_org_member(om.organization_id)))
  with check (id = public.current_member_id()
    or exists (select 1 from public.organization_memberships om
      where om.member_id = app_members.id and om.role in ('owner','manager')
        and public.is_org_member(om.organization_id)));

drop policy if exists org_members_select on public.organization_memberships;
create policy org_members_select on public.organization_memberships for select to authenticated
  using (public.is_org_member(organization_id));
drop policy if exists org_members_write_owner on public.organization_memberships;
create policy org_members_write_owner on public.organization_memberships for all to authenticated
  using (public.org_role(organization_id) = 'owner') with check (public.org_role(organization_id) = 'owner');

-- events / bars / products
drop policy if exists events_select_member on public.events;
create policy events_select_member on public.events for select to authenticated using (public.is_org_member(organization_id));
drop policy if exists events_insert_owner on public.events;
create policy events_insert_owner on public.events for insert to authenticated with check (public.org_role(organization_id) = 'owner');
drop policy if exists events_update_owner on public.events;
create policy events_update_owner on public.events for update to authenticated
  using (public.org_role(organization_id) = 'owner') with check (public.org_role(organization_id) = 'owner');

drop policy if exists bars_select_member on public.bars;
create policy bars_select_member on public.bars for select to authenticated using (public.is_event_member(event_id));
drop policy if exists bars_write_owner on public.bars;
create policy bars_write_owner on public.bars for all to authenticated
  using (public.org_role(organization_id) = 'owner') with check (public.org_role(organization_id) = 'owner');

drop policy if exists event_members_select on public.event_memberships;
create policy event_members_select on public.event_memberships for select to authenticated using (public.is_event_member(event_id));
drop policy if exists event_members_write_owner on public.event_memberships;
create policy event_members_write_owner on public.event_memberships for all to authenticated
  using (public.org_role((select organization_id from public.events e where e.id = event_memberships.event_id)) = 'owner')
  with check (public.org_role((select organization_id from public.events e where e.id = event_memberships.event_id)) = 'owner');

drop policy if exists products_select_member on public.products;
create policy products_select_member on public.products for select to authenticated using (public.is_event_member(event_id));
drop policy if exists products_write_owner on public.products;
create policy products_write_owner on public.products for all to authenticated
  using (public.org_role(organization_id) = 'owner') with check (public.org_role(organization_id) = 'owner');

-- commerce: reads for event members; writes only via RPC (security definer) / service role
drop policy if exists orders_select_member on public.orders;
create policy orders_select_member on public.orders for select to authenticated using (public.is_event_member(event_id));
drop policy if exists order_items_select_member on public.order_items;
create policy order_items_select_member on public.order_items for select to authenticated
  using (public.is_event_member((select event_id from public.orders o where o.id = order_items.order_id)));
drop policy if exists payments_select_mgmt_cashier on public.payments;
create policy payments_select_mgmt_cashier on public.payments for select to authenticated
  using (public.event_role(event_id) in ('owner','manager','cashier'));
drop policy if exists stock_movements_select_mgmt on public.stock_movements;
create policy stock_movements_select_mgmt on public.stock_movements for select to authenticated
  using (public.event_role(event_id) in ('owner','manager','bartender'));
drop policy if exists stock_adj_select on public.stock_adjustment_requests;
create policy stock_adj_select on public.stock_adjustment_requests for select to authenticated using (public.is_event_member(event_id));
drop policy if exists cash_sessions_select on public.cash_register_sessions;
create policy cash_sessions_select on public.cash_register_sessions for select to authenticated
  using (public.event_role(event_id) in ('owner','manager') or cashier_id = public.current_member_id());
drop policy if exists cash_movements_select on public.cash_movements;
create policy cash_movements_select on public.cash_movements for select to authenticated
  using (public.event_role((select event_id from public.cash_register_sessions s where s.id = cash_movements.session_id)) in ('owner','manager')
    or exists (select 1 from public.cash_register_sessions s where s.id = cash_movements.session_id and s.cashier_id = public.current_member_id()));
drop policy if exists closures_select on public.event_closures;
create policy closures_select on public.event_closures for select to authenticated using (public.is_event_member(event_id));
drop policy if exists ticket_counters_none on public.ticket_counters;
create policy ticket_counters_none on public.ticket_counters for select to authenticated using (false);

-- tasks (corrected vs blueprint: assignees table has a policy; approval guarded by trigger below)
drop policy if exists tasks_select_scoped on public.event_tasks;
create policy tasks_select_scoped on public.event_tasks for select to authenticated using (
  public.is_event_member(event_id)
  and (public.event_role(event_id) in ('owner','manager')
    or exists (select 1 from public.event_task_assignees a where a.task_id = event_tasks.id and a.member_id = public.current_member_id())));
drop policy if exists tasks_insert_mgmt on public.event_tasks;
create policy tasks_insert_mgmt on public.event_tasks for insert to authenticated
  with check (public.event_role(event_id) in ('owner','manager'));
drop policy if exists tasks_update_scoped on public.event_tasks;
create policy tasks_update_scoped on public.event_tasks for update to authenticated
  using (public.event_role(event_id) in ('owner','manager')
    or exists (select 1 from public.event_task_assignees a where a.task_id = event_tasks.id and a.member_id = public.current_member_id()))
  with check (public.is_event_member(event_id));
drop policy if exists tasks_delete_owner on public.event_tasks;
create policy tasks_delete_owner on public.event_tasks for delete to authenticated
  using (public.event_role(event_id) = 'owner');
drop policy if exists assignees_select on public.event_task_assignees;
create policy assignees_select on public.event_task_assignees for select to authenticated
  using (public.is_event_member((select event_id from public.event_tasks t where t.id = event_task_assignees.task_id)));
drop policy if exists assignees_insert_mgmt on public.event_task_assignees;
create policy assignees_insert_mgmt on public.event_task_assignees for insert to authenticated
  with check (public.event_role((select event_id from public.event_tasks t where t.id = event_task_assignees.task_id)) in ('owner','manager'));
drop policy if exists assignees_delete_mgmt on public.event_task_assignees;
create policy assignees_delete_mgmt on public.event_task_assignees for delete to authenticated
  using (public.event_role((select event_id from public.event_tasks t where t.id = event_task_assignees.task_id)) in ('owner','manager'));
drop policy if exists task_comments_select on public.task_comments;
create policy task_comments_select on public.task_comments for select to authenticated
  using (public.is_event_member((select event_id from public.event_tasks t where t.id = task_comments.task_id)));
drop policy if exists task_comments_insert on public.task_comments;
create policy task_comments_insert on public.task_comments for insert to authenticated
  with check (author_id = public.current_member_id()
    and public.is_event_member((select event_id from public.event_tasks t where t.id = task_comments.task_id)));
drop policy if exists task_reports_select on public.task_reports;
create policy task_reports_select on public.task_reports for select to authenticated
  using (public.is_event_member((select event_id from public.event_tasks t where t.id = task_reports.task_id)));
drop policy if exists task_reports_insert on public.task_reports;
create policy task_reports_insert on public.task_reports for insert to authenticated
  with check (reported_by_id = public.current_member_id());

-- assignee column guard: assignees may only change status/started/completed (authenticated path)
create or replace function public.guard_task_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_role text;
begin
  if auth.uid() is null then return new; end if; -- service-role path enforces in API layer
  v_role := public.event_role(old.event_id);
  if v_role in ('owner','manager') then return new; end if;
  if new.title is distinct from old.title or new.description is distinct from old.description
     or new.category is distinct from old.category or new.priority is distinct from old.priority
     or new.event_id is distinct from old.event_id or new.organization_id is distinct from old.organization_id
     or new.deadline is distinct from old.deadline or new.requires_approval is distinct from old.requires_approval
     or new.approval_status is distinct from old.approval_status or new.approved_by is distinct from old.approved_by
     or new.assigned_by is distinct from old.assigned_by or new.assigned_by_role is distinct from old.assigned_by_role then
    raise exception 'assignees may only update task status fields' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_task_update on public.event_tasks;
create trigger trg_guard_task_update before update on public.event_tasks for each row execute function public.guard_task_update();

-- spaces / delegations
drop policy if exists spaces_select on public.event_spaces;
create policy spaces_select on public.event_spaces for select to authenticated using (public.is_event_member(event_id));
drop policy if exists spaces_write on public.event_spaces;
create policy spaces_write on public.event_spaces for all to authenticated
  using (public.event_role(event_id) = 'owner' or (public.event_role(event_id) = 'manager'
    and exists (select 1 from public.manager_delegations d where d.event_id = event_spaces.event_id and d.member_id = public.current_member_id() and d.can_edit_event_spaces)))
  with check (public.event_role(event_id) = 'owner' or (public.event_role(event_id) = 'manager'
    and exists (select 1 from public.manager_delegations d where d.event_id = event_spaces.event_id and d.member_id = public.current_member_id() and d.can_edit_event_spaces)));
drop policy if exists space_conn_select on public.space_connections;
create policy space_conn_select on public.space_connections for select to authenticated using (public.is_event_member(event_id));
drop policy if exists space_conn_write on public.space_connections;
create policy space_conn_write on public.space_connections for all to authenticated
  using (public.event_role(event_id) in ('owner','manager')) with check (public.event_role(event_id) in ('owner','manager'));
drop policy if exists space_assign_select on public.space_assignments;
create policy space_assign_select on public.space_assignments for select to authenticated
  using (public.is_event_member((select event_id from public.event_spaces s where s.id = space_assignments.space_id)));
drop policy if exists space_assign_insert on public.space_assignments;
create policy space_assign_insert on public.space_assignments for insert to authenticated
  with check (public.event_role((select event_id from public.event_spaces s where s.id = space_assignments.space_id)) in ('owner','manager'));
drop policy if exists space_assign_delete on public.space_assignments;
create policy space_assign_delete on public.space_assignments for delete to authenticated
  using (public.event_role((select event_id from public.event_spaces s where s.id = space_assignments.space_id)) in ('owner','manager'));
drop policy if exists delegations_select on public.manager_delegations;
create policy delegations_select on public.manager_delegations for select to authenticated using (public.is_event_member(event_id));
drop policy if exists delegations_write_owner on public.manager_delegations;
create policy delegations_write_owner on public.manager_delegations for all to authenticated
  using (public.is_org_member((select organization_id from public.events e where e.id = manager_delegations.event_id))
    and public.org_role((select organization_id from public.events e where e.id = manager_delegations.event_id)) = 'owner')
  with check (public.is_org_member((select organization_id from public.events e where e.id = manager_delegations.event_id))
    and public.org_role((select organization_id from public.events e where e.id = manager_delegations.event_id)) = 'owner');

-- issues / incidents
drop policy if exists issues_select on public.operational_issues;
create policy issues_select on public.operational_issues for select to authenticated
  using (public.is_event_member(event_id)
    and (public.event_role(event_id) in ('owner','manager') or reported_by = public.current_member_id() or assigned_to = public.current_member_id()));
drop policy if exists issues_insert on public.operational_issues;
create policy issues_insert on public.operational_issues for insert to authenticated
  with check (reported_by = public.current_member_id() and public.is_event_member(event_id));
drop policy if exists issues_update_mgmt on public.operational_issues;
create policy issues_update_mgmt on public.operational_issues for update to authenticated
  using (public.event_role(event_id) in ('owner','manager')) with check (public.event_role(event_id) in ('owner','manager'));
drop policy if exists issue_comments_select on public.issue_comments;
create policy issue_comments_select on public.issue_comments for select to authenticated
  using (public.is_event_member((select event_id from public.operational_issues i where i.id = issue_comments.issue_id)));
drop policy if exists issue_comments_insert on public.issue_comments;
create policy issue_comments_insert on public.issue_comments for insert to authenticated
  with check (author_id = public.current_member_id());
drop policy if exists incidents_select on public.incident_reports;
create policy incidents_select on public.incident_reports for select to authenticated using (public.is_event_member(event_id));
drop policy if exists incidents_insert on public.incident_reports;
create policy incidents_insert on public.incident_reports for insert to authenticated
  with check (reported_by = public.current_member_id() and public.is_event_member(event_id));
drop policy if exists incidents_update_mgmt on public.incident_reports;
create policy incidents_update_mgmt on public.incident_reports for update to authenticated
  using (public.event_role(event_id) in ('owner','manager')) with check (public.event_role(event_id) in ('owner','manager'));

-- conversations / messages
drop policy if exists conv_members_select on public.conversation_members;
create policy conv_members_select on public.conversation_members for select to authenticated
  using (member_id = public.current_member_id()
    or exists (select 1 from public.conversation_members cm where cm.conversation_id = conversation_members.conversation_id and cm.member_id = public.current_member_id()));
drop policy if exists conv_select on public.team_conversations;
create policy conv_select on public.team_conversations for select to authenticated
  using (public.is_event_member(event_id) and (public.event_role(event_id) = 'owner'
    or (type <> 'management' or public.event_role(event_id) = 'manager')
    and exists (select 1 from public.conversation_members cm where cm.conversation_id = team_conversations.id and cm.member_id = public.current_member_id())));
drop policy if exists conv_insert on public.team_conversations;
create policy conv_insert on public.team_conversations for insert to authenticated
  with check (public.is_event_member(event_id) and (type <> 'management' or public.event_role(event_id) in ('owner','manager')));
drop policy if exists conv_members_insert on public.conversation_members;
create policy conv_members_insert on public.conversation_members for insert to authenticated
  with check (public.is_event_member((select event_id from public.team_conversations c where c.id = conversation_members.conversation_id)));
drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages for select to authenticated
  using (exists (select 1 from public.conversation_members cm where cm.conversation_id = messages.conversation_id and cm.member_id = public.current_member_id())
    or public.event_role((select event_id from public.team_conversations c where c.id = messages.conversation_id)) = 'owner');
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = public.current_member_id()
    and exists (select 1 from public.conversation_members cm where cm.conversation_id = messages.conversation_id and cm.member_id = public.current_member_id()));

-- announcements / notifications / prefs / audit (ORG-SCOPED, fixing blueprint holes)
drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements for select to authenticated
  using (public.is_org_member(organization_id) and public.is_event_member(event_id)
    and (cardinality(target_roles) = 0 or public.event_role(event_id) = any(target_roles) or public.current_member_id() = any(read_by_ids)));
drop policy if exists announcements_insert_mgmt on public.announcements;
create policy announcements_insert_mgmt on public.announcements for insert to authenticated
  with check (public.event_role(event_id) in ('owner','manager'));
drop policy if exists announcements_update_mgmt on public.announcements;
create policy announcements_update_mgmt on public.announcements for update to authenticated
  using (public.event_role(event_id) in ('owner','manager')) with check (public.event_role(event_id) in ('owner','manager'));
drop policy if exists announcements_delete_owner on public.announcements;
create policy announcements_delete_owner on public.announcements for delete to authenticated
  using (public.event_role(event_id) = 'owner');
drop policy if exists notifications_select_scoped on public.notifications;
create policy notifications_select_scoped on public.notifications for select to authenticated
  using (public.is_org_member(organization_id)
    and (public.current_member_id() = any(target_member_ids) or cardinality(target_member_ids) = 0)
    and (cardinality(target_roles) = 0 or public.org_role(organization_id) = any(target_roles)
      or exists (select 1 from public.event_memberships em where em.member_id = public.current_member_id() and em.event_id = notifications.event_id and em.role::text = any(target_roles))));
drop policy if exists notif_reads_select_own on public.notification_reads;
create policy notif_reads_select_own on public.notification_reads for select to authenticated using (member_id = public.current_member_id());
drop policy if exists notif_reads_insert_own on public.notification_reads;
create policy notif_reads_insert_own on public.notification_reads for insert to authenticated with check (member_id = public.current_member_id());
drop policy if exists prefs_self on public.member_preferences;
create policy prefs_self on public.member_preferences for all to authenticated
  using (member_id = public.current_member_id()) with check (member_id = public.current_member_id());
drop policy if exists audit_select_mgmt_org on public.audit_logs;
create policy audit_select_mgmt_org on public.audit_logs for select to authenticated
  using (public.is_org_member(organization_id) and public.org_role(organization_id) in ('owner','manager'));
drop policy if exists message_reads_own on public.message_reads;
create policy message_reads_own on public.message_reads for all to authenticated
  using (member_id = public.current_member_id()) with check (member_id = public.current_member_id());
-- client_operations: intentionally no policies (service-role only, dedup ledger for /api/ops)
drop policy if exists audit_insert_actor on public.audit_logs;
create policy audit_insert_actor on public.audit_logs for insert to authenticated
  with check (actor_id = public.current_member_id() and public.is_org_member(organization_id));

-- ---------------------------------------------------------------- internal RPC helpers
create or replace function public.averon_actor_role(p_event uuid, p_actor uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select role::text from public.event_memberships em where em.event_id = p_event and em.member_id = p_actor limit 1),
    (select om.role::text from public.events e join public.organization_memberships om on om.organization_id = e.organization_id
       where e.id = p_event and om.member_id = p_actor limit 1),
    (select role::text from public.app_members m where m.id = p_actor limit 1))
$$;

create or replace function public.averon_require_role(p_event uuid, p_actor uuid, p_roles text[]) returns text
language plpgsql security definer set search_path = public as $$
declare v_role text;
begin
  v_role := public.averon_actor_role(p_event, p_actor);
  if v_role is null or not (v_role = any(p_roles)) then
    raise exception 'actor % with role % cannot perform this action (requires %)', p_actor, coalesce(v_role,'<none>'), array_to_string(p_roles, ',') using errcode = '42501';
  end if;
  return v_role;
end $$;

create or replace function public.averon_audit(p_org uuid, p_event uuid, p_actor uuid, p_action text, p_entity text, p_entity_type text, p_entity_id text, p_summary text) returns void
language plpgsql security definer set search_path = public as $$
declare v_name text; v_role text;
begin
  select full_name, role::text into v_name, v_role from public.app_members where id = p_actor;
  insert into public.audit_logs(organization_id, event_id, actor_id, actor_name, actor_role, action, entity, entity_type, entity_id, summary)
  values (p_org, p_event, p_actor, coalesce(v_name,'system'), v_role, p_action, p_entity, p_entity_type, p_entity_id, p_summary);
end $$;

create or replace function public.averon_notify(p_org uuid, p_event uuid, p_title text, p_message text, p_category text, p_severity text, p_target_roles text[], p_target_members uuid[], p_entity_type text, p_entity_id text, p_deep_link text) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications(organization_id, event_id, title, message, category, severity, target_roles, target_member_ids, entity_type, entity_id, deep_link_tab)
  values (p_org, p_event, p_title, p_message, p_category, coalesce(p_severity,'info'), coalesce(p_target_roles,'{}'), coalesce(p_target_members,'{}'), p_entity_type, p_entity_id, p_deep_link)
$$;

create or replace function public.averon_order_json(p_order uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select to_jsonb(o) || jsonb_build_object('items',
    coalesce((select jsonb_agg(to_jsonb(i) order by i.id) from public.order_items i where i.order_id = o.id), '[]'::jsonb))
    from public.orders o where o.id = p_order), '{}'::jsonb)
$$;

create or replace function public.averon_deduct_stock(p_order uuid, p_actor uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_before int; v_after int;
begin
  for r in select oi.product_id, oi.qty, o.event_id, o.organization_id
             from public.order_items oi join public.orders o on o.id = oi.order_id
             where oi.order_id = p_order order by oi.product_id loop
    select stock into v_before from public.products where id = r.product_id for update;
    if v_before is null then raise exception 'product % not found', r.product_id using errcode='22023'; end if;
    if v_before < r.qty then
      raise exception 'insufficient stock for product % (have %, need %)', r.product_id, v_before, r.qty using errcode='22023';
    end if;
    v_after := v_before - r.qty;
    update public.products set stock = v_after, is_out_of_stock = (v_after = 0) where id = r.product_id;
    insert into public.stock_movements(organization_id, event_id, product_id, actor_id, kind, qty_delta, stock_before, stock_after, ref_order_id)
    values (r.organization_id, r.event_id, r.product_id, p_actor, p_kind, -r.qty, v_before, v_after, p_order);
  end loop;
end $$;

create or replace function public.averon_restore_stock(p_order uuid, p_actor uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_before int; v_after int;
begin
  for r in select oi.product_id, oi.qty, o.event_id, o.organization_id
             from public.order_items oi join public.orders o on o.id = oi.order_id
             where oi.order_id = p_order order by oi.product_id loop
    select stock into v_before from public.products where id = r.product_id for update;
    v_after := v_before + r.qty;
    update public.products set stock = v_after, is_out_of_stock = false where id = r.product_id;
    insert into public.stock_movements(organization_id, event_id, product_id, actor_id, kind, qty_delta, stock_before, stock_after, ref_order_id)
    values (r.organization_id, r.event_id, r.product_id, p_actor, p_kind, r.qty, v_before, v_after, p_order);
  end loop;
end $$;

-- ---------------------------------------------------------------- commerce RPCs
create or replace function public.create_order(
  p_actor_id uuid, p_client_op_id uuid, p_event_id uuid, p_items jsonb,
  p_discount_amount numeric default 0, p_discount_reason text default null,
  p_payment_method text default 'Cash', p_om_reference text default null,
  p_cash_session_id uuid default null, p_offline_created boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_event record; v_item jsonb; v_product record; v_bar_id uuid; v_subtotal numeric := 0;
  v_order_id uuid; v_ticket_no int; v_total numeric; v_actor_name text;
begin
  if p_client_op_id is not null then
    select id into v_order_id from public.orders where client_op_id = p_client_op_id;
    if v_order_id is not null then return public.averon_order_json(v_order_id); end if;
  end if;
  perform public.averon_require_role(p_event_id, p_actor_id, array['cashier','owner']);
  select * into v_event from public.events where id = p_event_id for update;
  if v_event is null then raise exception 'event not found' using errcode='22023'; end if;
  if v_event.status <> 'Active' then raise exception 'event % is not Active (status %)', p_event_id, v_event.status using errcode='22023'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'order must contain at least one item' using errcode='22023';
  end if;
  if p_payment_method not in ('Cash','Orange Money') then raise exception 'unsupported payment method %', p_payment_method using errcode='22023'; end if;

  -- validate + lock products (deterministic order to avoid deadlocks)
  for v_item in select value from jsonb_array_elements(p_items) order by (value->>'productId'), (value->>'product_id') loop
    if coalesce((v_item->>'qty')::int, 0) <= 0 then raise exception 'invalid quantity' using errcode='22023'; end if;
    select * into v_product from public.products
      where id = coalesce((v_item->>'product_id')::uuid, (v_item->>'productId')::uuid) for update;
    if v_product is null then raise exception 'product not found: %', coalesce(v_item->>'product_id', v_item->>'productId') using errcode='22023'; end if;
    if v_product.event_id <> p_event_id or not v_product.is_active then raise exception 'product % is not sellable in this event', v_product.id using errcode='22023'; end if;
    if v_bar_id is null then v_bar_id := v_product.bar_id;
    elsif v_bar_id <> v_product.bar_id then raise exception 'multi-bar carts are not supported: create one order per bar' using errcode='22023'; end if;
    v_subtotal := v_subtotal + v_product.price * (v_item->>'qty')::int;
  end loop;

  if coalesce(p_discount_amount,0) < 0 or p_discount_amount > v_subtotal then
    raise exception 'discount % out of range (subtotal %)', p_discount_amount, v_subtotal using errcode='22023';
  end if;
  if p_discount_amount > 0 and coalesce(btrim(p_discount_reason),'') = '' then
    raise exception 'discount requires a reason' using errcode='22023';
  end if;
  v_total := v_subtotal - coalesce(p_discount_amount,0);

  insert into public.ticket_counters(event_id, next_number) values (p_event_id, 2)
    on conflict (event_id) do update set next_number = public.ticket_counters.next_number + 1
    returning next_number - 1 into v_ticket_no;

  if p_payment_method = 'Cash' and p_cash_session_id is not null then
    if not exists (select 1 from public.cash_register_sessions s
      where s.id = p_cash_session_id and s.status = 'open' and s.event_id = p_event_id and s.cashier_id = p_actor_id) then
      raise exception 'cash session is not open for this cashier/event' using errcode='22023';
    end if;
  end if;

  insert into public.orders(organization_id, event_id, bar_id, cashier_id, session_id, client_op_id,
      reference, ticket_code, subtotal, discount_amount, discount_reason, total,
      payment_method, payment_status, om_reference, offline_created)
  values (v_event.organization_id, p_event_id, v_bar_id, p_actor_id,
      case when p_payment_method = 'Cash' then p_cash_session_id end,
      p_client_op_id,
      'TX-' || nextval('public.averon_tx_seq'),
      '#AV-' || v_ticket_no,
      v_subtotal, coalesce(p_discount_amount,0), nullif(p_discount_reason,''), v_total,
      p_payment_method::payment_method,
      case when p_payment_method = 'Cash' then 'Completed'::payment_status else 'Pending'::payment_status end,
      nullif(p_om_reference,''), coalesce(p_offline_created,false))
  returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    select * into v_product from public.products where id = coalesce((v_item->>'product_id')::uuid, (v_item->>'productId')::uuid);
    insert into public.order_items(order_id, product_id, name, unit_price, qty, line_total)
    values (v_order_id, v_product.id, v_product.name, v_product.price, (v_item->>'qty')::int, v_product.price * (v_item->>'qty')::int);
  end loop;

  if p_payment_method = 'Cash' then
    perform public.averon_deduct_stock(v_order_id, p_actor_id, 'sale');
    insert into public.payments(order_id, organization_id, event_id, kind, method, amount, status, actor_id, client_op_id)
    values (v_order_id, v_event.organization_id, p_event_id, 'Sale', 'Cash', v_total, 'Completed', p_actor_id, p_client_op_id);
  else
    insert into public.payments(order_id, organization_id, event_id, kind, method, amount, status, provider_reference, actor_id)
    values (v_order_id, v_event.organization_id, p_event_id, 'Sale', 'Orange Money', v_total, 'Pending', nullif(p_om_reference,''), p_actor_id);
  end if;

  select full_name into v_actor_name from public.app_members where id = p_actor_id;
  perform public.averon_audit(v_event.organization_id, p_event_id, p_actor_id, 'order.created', 'order',
    'order', v_order_id::text, format('%s created order %s total %s (%s)', coalesce(v_actor_name,'Cashier'), '#AV-' || v_ticket_no, v_total, p_payment_method));
  perform public.averon_notify(v_event.organization_id, p_event_id, 'New Incoming Order #' || v_ticket_no,
    format('Total %s via %s sent to bar.', v_total, p_payment_method), 'order', 'info',
    array['bartender'], '{}', 'order', v_order_id::text, 'queue');
  return public.averon_order_json(v_order_id);
end $$;

create or replace function public.confirm_payment(
  p_actor_id uuid, p_order_id uuid, p_method text default null, p_reference text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_order record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order is null then raise exception 'order not found' using errcode='22023'; end if;
  if v_order.payment_status = 'Completed' then return public.averon_order_json(p_order_id); end if;
  if v_order.payment_status in ('Refunded','Cancelled') then raise exception 'order is % and cannot be paid', v_order.payment_status using errcode='22023'; end if;
  perform public.averon_require_role(v_order.event_id, p_actor_id, array['cashier','owner']);
  if p_method is not null and p_method not in ('Cash','Orange Money') then raise exception 'unsupported payment method %', p_method using errcode='22023'; end if;
  if coalesce(p_method, v_order.payment_method::text) = 'Orange Money' and coalesce(nullif(p_reference,''), v_order.om_reference, '') = '' then
    raise exception 'Orange Money confirmation requires a provider reference' using errcode='22023';
  end if;
  perform public.averon_deduct_stock(p_order_id, p_actor_id, 'sale');
  if exists (select 1 from public.payments where order_id = p_order_id and kind='Sale' and status='Pending') then
    update public.payments set status='Completed', method=coalesce(p_method::payment_method, method),
      provider_reference=coalesce(nullif(p_reference,''), provider_reference), actor_id=p_actor_id
      where order_id = p_order_id and kind='Sale' and status='Pending';
  else
    insert into public.payments(order_id, organization_id, event_id, kind, method, amount, status, provider_reference, actor_id)
    values (p_order_id, v_order.organization_id, v_order.event_id, 'Sale',
      coalesce(p_method::payment_method, v_order.payment_method), v_order.total, 'Completed', nullif(p_reference,''), p_actor_id);
  end if;
  update public.orders set payment_status='Completed', payment_method=coalesce(p_method::payment_method, payment_method),
    om_reference=coalesce(nullif(p_reference,''), om_reference) where id = p_order_id;
  perform public.averon_audit(v_order.organization_id, v_order.event_id, p_actor_id, 'payment.completed', 'payment',
    'payment', p_order_id::text, format('Payment confirmed for %s (%s)', v_order.ticket_code, coalesce(p_method, v_order.payment_method::text)));
  return public.averon_order_json(p_order_id);
end $$;

create or replace function public.fail_payment(p_actor_id uuid, p_order_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_order record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order is null then raise exception 'order not found' using errcode='22023'; end if;
  perform public.averon_require_role(v_order.event_id, p_actor_id, array['cashier','owner','manager']);
  if v_order.payment_status = 'Completed' then raise exception 'completed payment cannot be marked failed' using errcode='22023'; end if;
  update public.payments set status='Failed' where order_id = p_order_id and kind='Sale' and status='Pending';
  update public.orders set payment_status='Failed' where id = p_order_id;
  perform public.averon_audit(v_order.organization_id, v_order.event_id, p_actor_id, 'payment.failed', 'payment',
    'payment', p_order_id::text, format('Payment failed for %s %s', v_order.ticket_code, coalesce(p_reason,'')));
  perform public.averon_notify(v_order.organization_id, v_order.event_id, 'Payment Failed ' || v_order.ticket_code,
    coalesce(p_reason,'Payment could not be confirmed.'), 'payment', 'error', array['cashier','manager','owner'], '{}', 'order', p_order_id::text, 'orders_refunds');
  return public.averon_order_json(p_order_id);
end $$;

create or replace function public.request_refund(p_actor_id uuid, p_order_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_order record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order is null then raise exception 'order not found' using errcode='22023'; end if;
  perform public.averon_require_role(v_order.event_id, p_actor_id, array['cashier','owner']);
  if v_order.payment_status <> 'Completed' then raise exception 'only completed payments can be refunded' using errcode='22023'; end if;
  if v_order.refund_requested then return public.averon_order_json(p_order_id); end if;
  update public.orders set refund_requested=true, refund_requested_by=p_actor_id, refund_requested_at=now(),
    refund_reason=nullif(p_reason,'') where id=p_order_id;
  perform public.averon_audit(v_order.organization_id, v_order.event_id, p_actor_id, 'refund.requested', 'order',
    'order', p_order_id::text, format('Refund requested for %s %s', v_order.ticket_code, coalesce(p_reason,'')));
  perform public.averon_notify(v_order.organization_id, v_order.event_id, 'Refund Requested ' || v_order.ticket_code,
    coalesce(nullif(p_reason,''),'Refund authorization required.'), 'payment', 'warning', array['manager','owner'], '{}', 'order', p_order_id::text, 'orders_refunds');
  return public.averon_order_json(p_order_id);
end $$;

create or replace function public.authorize_refund(p_actor_id uuid, p_order_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_order record; v_name text;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order is null then raise exception 'order not found' using errcode='22023'; end if;
  perform public.averon_require_role(v_order.event_id, p_actor_id, array['owner','manager']);
  if v_order.payment_status <> 'Completed' then raise exception 'order is not in a refundable state (%)', v_order.payment_status using errcode='22023'; end if;
  if not v_order.refund_requested then raise exception 'refund must be requested before authorization' using errcode='22023'; end if;
  perform public.averon_restore_stock(p_order_id, p_actor_id, 'refund_restore');
  insert into public.payments(order_id, organization_id, event_id, kind, method, amount, status, provider_reference, actor_id)
  values (p_order_id, v_order.organization_id, v_order.event_id, 'Refund', v_order.payment_method, -v_order.total, 'Completed', v_order.om_reference, p_actor_id);
  select full_name into v_name from public.app_members where id = p_actor_id;
  if v_order.fulfillment_status <> 'Picked Up' then
    update public.orders set payment_status='Refunded', fulfillment_status='Cancelled',
      refund_authorized_by=p_actor_id, refund_authorizer_name=v_name, refund_authorized_at=now(),
      refund_reason=coalesce(nullif(p_reason,''), refund_reason) where id=p_order_id;
  else
    update public.orders set payment_status='Refunded',
      refund_authorized_by=p_actor_id, refund_authorizer_name=v_name, refund_authorized_at=now(),
      refund_reason=coalesce(nullif(p_reason,''), refund_reason) where id=p_order_id;
  end if;
  perform public.averon_audit(v_order.organization_id, v_order.event_id, p_actor_id, 'refund.authorized', 'order',
    'payment', p_order_id::text, format('Refund authorized for %s by %s; stock restored', v_order.ticket_code, coalesce(v_name,'manager')));
  perform public.averon_notify(v_order.organization_id, v_order.event_id, 'Refund Processed ' || v_order.ticket_code,
    format('Refund of %s authorized.', v_order.total), 'payment', 'info', array['cashier','bartender'], '{}', 'order', p_order_id::text, 'orders_refunds');
  return public.averon_order_json(p_order_id);
end $$;

create or replace function public.cancel_order(p_actor_id uuid, p_order_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_order record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order is null then raise exception 'order not found' using errcode='22023'; end if;
  perform public.averon_require_role(v_order.event_id, p_actor_id, array['cashier','owner','manager']);
  if v_order.fulfillment_status = 'Picked Up' then raise exception 'picked-up orders cannot be cancelled' using errcode='22023'; end if;
  if v_order.payment_status = 'Cancelled' then return public.averon_order_json(p_order_id); end if;
  if v_order.payment_status = 'Completed' then
    perform public.averon_restore_stock(p_order_id, p_actor_id, 'cancel_restore');
    insert into public.payments(order_id, organization_id, event_id, kind, method, amount, status, actor_id)
    values (p_order_id, v_order.organization_id, v_order.event_id, 'Cancellation', v_order.payment_method, -v_order.total, 'Completed', p_actor_id);
  end if;
  update public.payments set status='Failed' where order_id=p_order_id and kind='Sale' and status='Pending';
  update public.orders set payment_status='Cancelled', fulfillment_status='Cancelled' where id=p_order_id;
  perform public.averon_audit(v_order.organization_id, v_order.event_id, p_actor_id, 'order.cancelled', 'order',
    'order', p_order_id::text, format('Order %s cancelled. %s', v_order.ticket_code, coalesce(p_reason,'')));
  return public.averon_order_json(p_order_id);
end $$;

create or replace function public.ticket_pickup(p_actor_id uuid, p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_order record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order is null then raise exception 'order not found' using errcode='22023'; end if;
  perform public.averon_require_role(v_order.event_id, p_actor_id, array['cashier','staff','owner','manager']);
  if v_order.fulfillment_status <> 'Ready' then raise exception 'only Ready orders can be picked up (current: %)', v_order.fulfillment_status using errcode='22023'; end if;
  update public.orders set fulfillment_status='Picked Up', picked_up_at=now() where id=p_order_id;
  perform public.averon_audit(v_order.organization_id, v_order.event_id, p_actor_id, 'order.picked_up', 'order',
    'order', p_order_id::text, format('Ticket %s picked up', v_order.ticket_code));
  return public.averon_order_json(p_order_id);
end $$;

create or replace function public.prep_transition(p_actor_id uuid, p_order_id uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_order record; v_assigned uuid;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order is null then raise exception 'order not found' using errcode='22023'; end if;
  perform public.averon_require_role(v_order.event_id, p_actor_id, array['bartender','owner']);
  select assigned_bar_id into v_assigned from public.event_memberships
    where event_id = v_order.event_id and member_id = p_actor_id;
  if v_assigned is not null and v_assigned <> v_order.bar_id
     and public.averon_actor_role(v_order.event_id, p_actor_id) <> 'owner' then
    raise exception 'bartender is assigned to another bar' using errcode='42501';
  end if;
  if v_order.payment_status <> 'Completed' then raise exception 'only paid orders enter preparation' using errcode='22023'; end if;

  if p_action = 'accept' then
    if v_order.fulfillment_status = 'Pending' then
      update public.orders set fulfillment_status='Accepted', bartender_id=p_actor_id, accepted_at=now() where id=p_order_id;
    elsif v_order.fulfillment_status in ('Accepted','Preparing','Ready') and v_order.bartender_id = p_actor_id then
      return public.averon_order_json(p_order_id);
    else raise exception 'order cannot be accepted from state %', v_order.fulfillment_status using errcode='22023'; end if;
  elsif p_action = 'prepare' then
    if v_order.fulfillment_status <> 'Accepted' then raise exception 'order must be Accepted before Preparing (current: %)', v_order.fulfillment_status using errcode='22023'; end if;
    if v_order.bartender_id is not null and v_order.bartender_id <> p_actor_id
       and public.averon_actor_role(v_order.event_id, p_actor_id) <> 'owner' then
      raise exception 'order already claimed by another bartender' using errcode='42501';
    end if;
    update public.orders set fulfillment_status='Preparing', bartender_id=coalesce(v_order.bartender_id, p_actor_id), prep_started_at=now() where id=p_order_id;
  elsif p_action = 'ready' then
    if v_order.fulfillment_status <> 'Preparing' then raise exception 'order must be Preparing before Ready (current: %)', v_order.fulfillment_status using errcode='22023'; end if;
    update public.orders set fulfillment_status='Ready', ready_at=now() where id=p_order_id;
    update public.app_members set orders_handled = orders_handled + 1 where id = coalesce(v_order.bartender_id, p_actor_id);
  else raise exception 'unknown prep action %', p_action using errcode='22023'; end if;

  perform public.averon_audit(v_order.organization_id, v_order.event_id, p_actor_id, 'order.prep_' || p_action, 'order',
    'order', p_order_id::text, format('Order %s -> %s', v_order.ticket_code, p_action));
  return public.averon_order_json(p_order_id);
end $$;

-- ---------------------------------------------------------------- cash RPCs
create or replace function public.open_cash_session(p_actor_id uuid, p_event_id uuid, p_float numeric, p_client_op_id uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_event record; v_id uuid;
begin
  perform public.averon_require_role(p_event_id, p_actor_id, array['cashier','owner']);
  select * into v_event from public.events where id = p_event_id;
  if v_event is null then raise exception 'event not found' using errcode='22023'; end if;
  if coalesce(p_float,0) < 0 then raise exception 'invalid opening float' using errcode='22023'; end if;
  if exists (select 1 from public.cash_register_sessions where event_id=p_event_id and cashier_id=p_actor_id and status='open') then
    raise exception 'an open cash session already exists for this cashier' using errcode='23505';
  end if;
  insert into public.cash_register_sessions(organization_id, event_id, cashier_id, initial_float)
  values (v_event.organization_id, p_event_id, p_actor_id, p_float) returning id into v_id;
  perform public.averon_audit(v_event.organization_id, p_event_id, p_actor_id, 'cash.opened', 'cash_session',
    'cash', v_id::text, format('Cash session opened with float %s', p_float));
  return (select to_jsonb(s) from public.cash_register_sessions s where s.id = v_id);
end $$;

create or replace function public.record_cash_movement(
  p_actor_id uuid, p_session_id uuid, p_type text, p_amount numeric, p_reason text,
  p_approver_id uuid default null, p_client_op_id uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_session record; v_id uuid;
begin
  if p_client_op_id is not null then
    select id into v_id from public.cash_movements where client_op_id = p_client_op_id;
    if v_id is not null then return (select to_jsonb(m) from public.cash_movements m where m.id = v_id); end if;
  end if;
  select * into v_session from public.cash_register_sessions where id = p_session_id for update;
  if v_session is null then raise exception 'cash session not found' using errcode='22023'; end if;
  if v_session.status <> 'open' then raise exception 'cash session is closed' using errcode='22023'; end if;
  if v_session.cashier_id <> p_actor_id and public.averon_actor_role(v_session.event_id, p_actor_id) <> 'owner' then
    raise exception 'only the session cashier (or owner) can record movements' using errcode='42501';
  end if;
  if p_type not in ('in','out') then raise exception 'invalid movement type %', p_type using errcode='22023'; end if;
  if coalesce(p_amount,0) <= 0 then raise exception 'movement amount must be positive' using errcode='22023'; end if;
  if p_type = 'out' then
    if p_approver_id is null then raise exception 'cash-out requires an approver' using errcode='22023'; end if;
    if p_approver_id = p_actor_id then raise exception 'cash-out approver must be a different person (dual control)' using errcode='42501'; end if;
    perform public.averon_require_role(v_session.event_id, p_approver_id, array['owner','manager']);
  end if;
  insert into public.cash_movements(session_id, organization_id, actor_id, approver_id, type, amount, reason, client_op_id)
  values (p_session_id, v_session.organization_id, p_actor_id, p_approver_id, p_type, p_amount, coalesce(p_reason,''), p_client_op_id)
  returning id into v_id;
  perform public.averon_audit(v_session.organization_id, v_session.event_id, p_actor_id, 'cash.movement', 'cash_movement',
    'cash', v_id::text, format('Cash %s %s recorded', p_type, p_amount));
  return (select to_jsonb(m) from public.cash_movements m where m.id = v_id);
end $$;

create or replace function public.close_cash_session(p_actor_id uuid, p_session_id uuid, p_counted numeric, p_notes text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_session record; v_theoretical numeric; v_variance numeric;
begin
  select * into v_session from public.cash_register_sessions where id = p_session_id for update;
  if v_session is null then raise exception 'cash session not found' using errcode='22023'; end if;
  if v_session.status <> 'open' then raise exception 'cash session already closed' using errcode='22023'; end if;
  if v_session.cashier_id <> p_actor_id and public.averon_actor_role(v_session.event_id, p_actor_id) <> 'owner' then
    raise exception 'only the session cashier (or owner) can close this session' using errcode='42501';
  end if;
  select v_session.initial_float
    + coalesce((select sum(amount) from public.cash_movements where session_id = p_session_id and type='in'),0)
    - coalesce((select sum(amount) from public.cash_movements where session_id = p_session_id and type='out'),0)
    + coalesce((select sum(total) from public.orders where session_id = p_session_id and payment_method='Cash' and payment_status='Completed'),0)
    - coalesce((select sum(total) from public.orders where session_id = p_session_id and payment_method='Cash' and payment_status='Refunded'),0)
    into v_theoretical;
  v_variance := coalesce(p_counted,0) - v_theoretical;
  update public.cash_register_sessions
    set status='closed', counted_cash=p_counted, variance=v_variance, notes=p_notes,
        closed_at=now(), closed_by=p_actor_id
    where id=p_session_id;
  perform public.averon_audit(v_session.organization_id, v_session.event_id, p_actor_id, 'cash.closed', 'cash_session',
    'cash', p_session_id::text, format('Cash session closed. Theoretical %s, counted %s, variance %s', v_theoretical, p_counted, v_variance));
  if v_variance <> 0 then
    perform public.averon_notify(v_session.organization_id, v_session.event_id, 'Cash Variance ' || v_variance::text,
      format('Variance of %s recorded at cash close.', v_variance), 'cash', 'warning', array['owner','manager'], '{}', 'cash', p_session_id::text, 'reports');
  end if;
  return (select to_jsonb(s) || jsonb_build_object('theoretical_balance', v_theoretical)
    from public.cash_register_sessions s where s.id = p_session_id);
end $$;

-- ---------------------------------------------------------------- stock RPCs
create or replace function public.report_stock(
  p_actor_id uuid, p_product_id uuid, p_proposed_qty int, p_reason text, p_type text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_product record; v_id uuid; v_requires_owner boolean;
begin
  select * into v_product from public.products where id = p_product_id for update;
  if v_product is null then raise exception 'product not found' using errcode='22023'; end if;
  perform public.averon_require_role(v_product.event_id, p_actor_id, array['bartender','owner','manager']);
  if p_type not in ('adjustment','rupture','anomaly') then raise exception 'invalid stock report type %', p_type using errcode='22023'; end if;
  if p_proposed_qty < 0 then raise exception 'proposed quantity cannot be negative' using errcode='22023'; end if;
  v_requires_owner := abs(p_proposed_qty - v_product.stock) >= 15 or v_product.price >= 50000;
  if p_type = 'rupture' then
    update public.products set is_out_of_stock = true where id = p_product_id;
    insert into public.stock_movements(organization_id, event_id, product_id, actor_id, kind, qty_delta, stock_before, stock_after, reason)
    values (v_product.organization_id, v_product.event_id, p_product_id, p_actor_id, 'rupture', 0, v_product.stock, v_product.stock, coalesce(p_reason,'rupture reported'));
  end if;
  insert into public.stock_adjustment_requests(organization_id, event_id, product_id, requester_id, current_qty, proposed_qty, reason, type, requires_owner)
  values (v_product.organization_id, v_product.event_id, p_product_id, p_actor_id, v_product.stock, p_proposed_qty, coalesce(p_reason,''), p_type, v_requires_owner)
  returning id into v_id;
  perform public.averon_audit(v_product.organization_id, v_product.event_id, p_actor_id, 'stock.reported', 'stock_adjustment',
    'stock', v_id::text, format('Stock %s reported for %s: %s -> %s', p_type, v_product.name, v_product.stock, p_proposed_qty));
  return (select to_jsonb(r) from public.stock_adjustment_requests r where r.id = v_id);
end $$;

create or replace function public.review_stock_adjustment(p_actor_id uuid, p_request_id uuid, p_decision text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_req record; v_product record; v_role text; v_delta int; v_before int; v_after int;
begin
  select * into v_req from public.stock_adjustment_requests where id = p_request_id for update;
  if v_req is null then raise exception 'stock adjustment request not found' using errcode='22023'; end if;
  v_role := public.averon_actor_role(v_req.event_id, p_actor_id);
  if v_role is null or not (v_role = any(array['owner','manager'])) then
    raise exception 'only owner/manager can review stock adjustments' using errcode='42501';
  end if;
  -- Owner-gating applies to APPROVAL (the privileged direction); managers may reject any request.
  if v_req.requires_owner and v_role <> 'owner' and p_decision = 'Approved' then
    raise exception 'this adjustment requires the owner' using errcode='42501';
  end if;
  if v_req.status <> 'Pending' then raise exception 'request already %', v_req.status using errcode='22023'; end if;
  if p_decision not in ('Approved','Rejected') then raise exception 'invalid decision %', p_decision using errcode='22023'; end if;

  if p_decision = 'Approved' and v_req.type in ('adjustment','anomaly') then
    select * into v_product from public.products where id = v_req.product_id for update;
    v_delta := v_req.proposed_qty - v_req.current_qty;
    v_before := v_product.stock;
    v_after := v_before + v_delta;
    if v_after < 0 then raise exception 'adjustment would drive stock negative' using errcode='22023'; end if;
    update public.products set stock = v_after, is_out_of_stock = (v_after = 0) where id = v_req.product_id;
    insert into public.stock_movements(organization_id, event_id, product_id, actor_id, kind, qty_delta, stock_before, stock_after, reason)
    values (v_req.organization_id, v_req.event_id, v_req.product_id, p_actor_id, 'correction', v_delta, v_before, v_after, v_req.reason);
  elsif p_decision = 'Rejected' and v_req.type = 'rupture' then
    update public.products set is_out_of_stock = false where id = v_req.product_id;
  end if;
  update public.stock_adjustment_requests set status = p_decision, reviewer_id = p_actor_id, reviewed_at = now() where id = p_request_id;
  perform public.averon_audit(v_req.organization_id, v_req.event_id, p_actor_id, 'stock.reviewed', 'stock_adjustment',
    'stock', p_request_id::text, format('Stock adjustment %s (%s)', p_decision, v_req.type));
  return (select to_jsonb(r) from public.stock_adjustment_requests r where r.id = p_request_id);
end $$;

-- ---------------------------------------------------------------- closure RPCs
create or replace function public.activate_event(p_actor_id uuid, p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_event record;
begin
  select * into v_event from public.events where id = p_event_id for update;
  if v_event is null then raise exception 'event not found' using errcode='22023'; end if;
  perform public.averon_require_role(p_event_id, p_actor_id, array['owner']);
  if v_event.status <> 'Draft' then raise exception 'only Draft events can be activated (current: %)', v_event.status using errcode='22023'; end if;
  update public.events set status='Active' where id=p_event_id;
  perform public.averon_audit(v_event.organization_id, p_event_id, p_actor_id, 'event.activated', 'event', 'event', p_event_id::text, 'Event activated');
  return (select to_jsonb(e) from public.events e where e.id = p_event_id);
end $$;

create or replace function public.propose_closure(p_actor_id uuid, p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_event record;
begin
  select * into v_event from public.events where id = p_event_id for update;
  if v_event is null then raise exception 'event not found' using errcode='22023'; end if;
  perform public.averon_require_role(p_event_id, p_actor_id, array['manager','owner']);
  if v_event.status <> 'Active' then raise exception 'only Active events can be proposed for closure (current: %)', v_event.status using errcode='22023'; end if;
  update public.events set status='Closure Proposed', proposed_by=p_actor_id, proposed_at=now() where id=p_event_id;
  insert into public.event_closures(organization_id, event_id, proposed_by, proposed_at)
  values (v_event.organization_id, p_event_id, p_actor_id, now());
  perform public.averon_audit(v_event.organization_id, p_event_id, p_actor_id, 'event.closure_proposed', 'event', 'closure', p_event_id::text, 'Event closure proposed');
  perform public.averon_notify(v_event.organization_id, p_event_id, 'Event Closure Proposed',
    format('Manager proposed closing %s.', v_event.name), 'system', 'warning', array['owner'], '{}', 'event', p_event_id::text, 'reports');
  return (select to_jsonb(e) from public.events e where e.id = p_event_id);
end $$;

create or replace function public.confirm_closure(p_actor_id uuid, p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_event record; v_open_orders int; v_open_sessions int; v_snapshot jsonb;
begin
  select * into v_event from public.events where id = p_event_id for update;
  if v_event is null then raise exception 'event not found' using errcode='22023'; end if;
  perform public.averon_require_role(p_event_id, p_actor_id, array['owner']);
  if v_event.status <> 'Closure Proposed' then raise exception 'event must be Closure Proposed before confirmation (current: %)', v_event.status using errcode='22023'; end if;
  select count(*) into v_open_orders from public.orders
    where event_id = p_event_id and fulfillment_status not in ('Picked Up','Cancelled');
  if v_open_orders > 0 then raise exception 'cannot close: % orders still in preparation/pickup', v_open_orders using errcode='22023'; end if;
  select count(*) into v_open_sessions from public.cash_register_sessions where event_id = p_event_id and status='open';
  if v_open_sessions > 0 then raise exception 'cannot close: % cash sessions still open', v_open_sessions using errcode='22023'; end if;
  select jsonb_build_object(
    'completed_revenue', coalesce((select sum(total) from public.orders where event_id=p_event_id and payment_status='Completed'),0),
    'refunded', coalesce((select sum(total) from public.orders where event_id=p_event_id and payment_status='Refunded'),0),
    'orders', (select count(*) from public.orders where event_id=p_event_id),
    'closed_at', now()) into v_snapshot;
  update public.events set status='Closed', closed_by=p_actor_id, closed_at=now() where id=p_event_id;
  update public.event_closures set confirmed_by=p_actor_id, confirmed_at=now(), snapshot=v_snapshot
    where event_id=p_event_id and confirmed_at is null;
  if not found then
    insert into public.event_closures(organization_id, event_id, confirmed_by, confirmed_at, snapshot)
    values (v_event.organization_id, p_event_id, p_actor_id, now(), v_snapshot);
  end if;
  perform public.averon_audit(v_event.organization_id, p_event_id, p_actor_id, 'event.closed', 'event', 'closure', p_event_id::text, 'Event closed with snapshot');
  return (select to_jsonb(e) from public.events e where e.id = p_event_id);
end $$;

-- ---------------------------------------------------------------- grants (Supabase roles; harness creates stubs for plain PG tests)
do $$ begin
  execute 'grant usage on schema public to authenticated, service_role';
  execute 'grant select, insert, update, delete on all tables in schema public to authenticated';
  execute 'grant all on all tables in schema public to service_role';
  execute 'grant execute on all functions in schema public to authenticated, service_role';
  execute 'grant usage, select on all sequences in schema public to authenticated, service_role';
exception when undefined_object then null; end $$;

-- ---------------------------------------------------------------- realtime publication
do $$ declare t text; begin
  foreach t in array array['event_tasks','task_comments','messages','announcements','operational_issues','orders','payments','products','stock_adjustment_requests','notifications','event_spaces','space_assignments'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object or undefined_object then null; end;
  end loop;
end $$;
