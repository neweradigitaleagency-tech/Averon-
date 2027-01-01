-- Stabilization foundation: org profile fields, onboarding status, payment
-- currency, atomic organization bootstrap, and member-escalation guard.
-- Additive only — no existing columns/tables are dropped or renamed.

alter table public.organizations
  add column if not exists organization_type text,
  add column if not exists country text,
  add column if not exists contact_email text,
  add column if not exists contact_phone text,
  add column if not exists timezone text not null default 'Africa/Dakar',
  add column if not exists onboarding_completed_at timestamptz;

alter table public.app_members
  add column if not exists onboarding_status text not null default 'pending'
    check (onboarding_status in ('pending','in_progress','completed','not_required'));

update public.app_members m
set onboarding_status = 'in_progress'
where m.onboarding_status = 'pending'
  and (exists (select 1 from public.organization_memberships om where om.member_id = m.id)
    or exists (select 1 from public.event_memberships em where em.member_id = m.id));

alter table public.orders add column if not exists currency text not null default 'XOF';
alter table public.payments add column if not exists currency text not null default 'XOF';

-- Atomic organization creation for the authenticated creator (single-owner
-- invariant ADR-001): org + owner_member_id + owner membership + onboarding
-- status, in one transaction. Replaces multi-insert service bootstraps.
create or replace function public.create_organization_atomic(
  p_actor_id uuid,
  p_name text,
  p_type text default null,
  p_country text default null,
  p_contact_email text default null,
  p_contact_phone text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_org record; v_actor_name text;
begin
  if auth.uid() is not null and p_actor_id is distinct from public.current_member_id() then
    raise exception 'actor mismatch: session member does not match p_actor' using errcode = '42501';
  end if;
  if p_name is null or btrim(p_name) = '' then
    raise exception 'organization name required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.app_members where id = p_actor_id and account_status <> 'Suspended') then
    raise exception 'actor member not found or suspended' using errcode = '42501';
  end if;
  insert into public.organizations(name, organization_type, country, contact_email, contact_phone, owner_member_id)
  values (btrim(p_name), nullif(p_type,''), nullif(p_country,''), nullif(p_contact_email,''), nullif(p_contact_phone,''), p_actor_id)
  returning * into v_org;
  insert into public.organization_memberships(member_id, organization_id, role)
  values (p_actor_id, v_org.id, 'owner');
  update public.app_members set onboarding_status = 'in_progress' where id = p_actor_id;
  select full_name into v_actor_name from public.app_members where id = p_actor_id;
  perform public.averon_audit(v_org.id, null, p_actor_id, 'organization.created', 'organization', 'team',
    v_org.id::text, format('Organization %s created by %s', btrim(p_name), coalesce(v_actor_name, p_actor_id::text)));
  return to_jsonb(v_org);
end $$;

grant execute on function public.create_organization_atomic(uuid, text, text, text, text, text) to authenticated, service_role;

-- Direct-PostgREST escalation guard: authenticated users cannot change their
-- own role/auth identity, and role/account changes on others require shared
-- organization ownership. Service-role path (auth.uid() null) is API-enforced.
create or replace function public.guard_member_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_actor uuid; v_shared_owner boolean;
begin
  if auth.uid() is null then return new; end if;
  v_actor := public.current_member_id();
  if v_actor is null then
    raise exception 'no member identity for this session' using errcode = '42501';
  end if;
  if new.role is distinct from old.role
     or new.auth_user_id is distinct from old.auth_user_id
     or new.account_status is distinct from old.account_status then
    if old.id = v_actor and (new.role is distinct from old.role or new.auth_user_id is distinct from old.auth_user_id) then
      raise exception 'cannot change your own role or auth identity' using errcode = '42501';
    end if;
    select exists (
      select 1 from public.organization_memberships om1
      join public.organization_memberships om2 on om1.organization_id = om2.organization_id
      where om1.member_id = v_actor and om1.role = 'owner' and om2.member_id = old.id
    ) into v_shared_owner;
    if not v_shared_owner then
      raise exception 'only an organization owner can change member roles or accounts' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_member_update on public.app_members;
create trigger trg_guard_member_update before update on public.app_members
  for each row execute function public.guard_member_update();
