-- P1: authenticated identity boundary + single-owner model (ADR-001).
-- * organizations.owner_member_id becomes the ownership source of truth
--   (backfilled from the oldest owner membership; transfer via RPC only).
-- * averon_actor_role asserts the caller-supplied actor matches the verified
--   session member whenever auth.uid() is present (direct PostgREST calls),
--   and no longer falls back to the global app_members.role (cross-tenant leak).
-- * event_role() likewise loses its global-role fallback.
-- * Internal averon_* helpers are revoked from `authenticated` (they remain
--   callable inside SECURITY DEFINER business RPCs and by service_role).
-- * link_member_for_auth_user() centralizes auth.users -> app_members linking
--   (called by the API layer after verifying the Supabase Auth session).
-- Service-role server calls (auth.uid() is null) are unaffected: the API layer
-- is now responsible for deriving the actor from the verified session.

alter table public.organizations
  add column if not exists owner_member_id uuid references public.app_members(id) on delete set null;

update public.organizations o
set owner_member_id = (
  select om.member_id from public.organization_memberships om
  where om.organization_id = o.id and om.role = 'owner'
  order by om.created_at asc limit 1
)
where o.owner_member_id is null
  and exists (select 1 from public.organization_memberships om
              where om.organization_id = o.id and om.role = 'owner');

create index if not exists idx_organizations_owner_member on public.organizations(owner_member_id);

-- ---------------------------------------------------------------- actor assertion
create or replace function public.averon_actor_role(p_event uuid, p_actor uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and p_actor is distinct from public.current_member_id() then
    raise exception 'actor mismatch: session member does not match p_actor' using errcode = '42501';
  end if;
  return coalesce(
    (select role::text from public.event_memberships em where em.event_id = p_event and em.member_id = p_actor limit 1),
    (select om.role::text from public.events e join public.organization_memberships om on om.organization_id = e.organization_id
       where e.id = p_event and om.member_id = p_actor limit 1));
end $$;

create or replace function public.event_role(p_event uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select role::text from public.event_memberships em where em.event_id = p_event and em.member_id = public.current_member_id() limit 1),
    (select om.role::text from public.events e join public.organization_memberships om on om.organization_id = e.organization_id
      where e.id = p_event and om.member_id = public.current_member_id() limit 1))
$$;

-- ---------------------------------------------------------------- identity linking
create or replace function public.link_member_for_auth_user(
  p_auth_user_id uuid, p_email text, p_full_name text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_auth_user_id is null then raise exception 'auth user id required' using errcode = '22023'; end if;
  select id into v_id from public.app_members where auth_user_id = p_auth_user_id;
  if v_id is not null then return v_id; end if;
  if p_email is not null and btrim(p_email) <> '' then
    select id into v_id from public.app_members
      where lower(email) = lower(btrim(p_email)) and auth_user_id is null limit 1;
    if v_id is not null then
      update public.app_members set auth_user_id = p_auth_user_id where id = v_id;
      return v_id;
    end if;
    if exists (select 1 from public.app_members where lower(email) = lower(btrim(p_email))) then
      raise exception 'email already linked to a different auth user' using errcode = '23505';
    end if;
  end if;
  insert into public.app_members(email, full_name, role, account_status, auth_user_id)
  values (nullif(btrim(p_email), ''), coalesce(nullif(btrim(p_full_name), ''), split_part(coalesce(p_email,''), '@', 1), 'Member'),
          'staff', 'Active', p_auth_user_id)
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------- ownership transfer
create or replace function public.transfer_ownership(
  p_actor_id uuid, p_org_id uuid, p_target_member_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_org record; v_current_owner uuid; v_actor_name text; v_target_name text;
begin
  if auth.uid() is not null and p_actor_id is distinct from public.current_member_id() then
    raise exception 'actor mismatch: session member does not match p_actor' using errcode = '42501';
  end if;
  select * into v_org from public.organizations where id = p_org_id for update;
  if v_org is null then raise exception 'organization not found' using errcode = '22023'; end if;
  v_current_owner := coalesce(v_org.owner_member_id, (
    select om.member_id from public.organization_memberships om
    where om.organization_id = p_org_id and om.role = 'owner' order by om.created_at asc limit 1));
  if v_current_owner is null or v_current_owner <> p_actor_id then
    raise exception 'only the current organization owner can transfer ownership' using errcode = '42501';
  end if;
  if p_target_member_id = p_actor_id then
    raise exception 'target is already the owner' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organization_memberships
                  where organization_id = p_org_id and member_id = p_target_member_id) then
    raise exception 'target is not a member of this organization' using errcode = '22023';
  end if;
  update public.organization_memberships set role = 'manager'
    where organization_id = p_org_id and member_id = v_current_owner;
  update public.organization_memberships set role = 'owner'
    where organization_id = p_org_id and member_id = p_target_member_id;
  update public.organizations set owner_member_id = p_target_member_id where id = p_org_id;
  select full_name into v_actor_name from public.app_members where id = p_actor_id;
  select full_name into v_target_name from public.app_members where id = p_target_member_id;
  perform public.averon_audit(p_org_id, null, p_actor_id, 'organization.ownership_transferred', 'organization', 'team',
    p_org_id::text, format('Ownership transferred from %s to %s', coalesce(v_actor_name, v_current_owner::text), coalesce(v_target_name, p_target_member_id::text)));
  return (select to_jsonb(o) from public.organizations o where o.id = p_org_id);
end $$;

-- ---------------------------------------------------------------- grants hardening
revoke execute on function public.averon_deduct_stock(uuid, uuid, text) from authenticated;
revoke execute on function public.averon_restore_stock(uuid, uuid, text) from authenticated;
revoke execute on function public.averon_audit(uuid, uuid, uuid, text, text, text, text, text) from authenticated;
revoke execute on function public.averon_notify(uuid, uuid, text, text, text, text, text[], uuid[], text, text, text) from authenticated;
revoke execute on function public.averon_require_role(uuid, uuid, text[]) from authenticated;
revoke execute on function public.averon_actor_role(uuid, uuid) from authenticated;
revoke execute on function public.averon_order_json(uuid) from authenticated;
grant execute on function public.transfer_ownership(uuid, uuid, uuid) to authenticated, service_role;
grant execute on function public.link_member_for_auth_user(uuid, text, text) to authenticated, service_role;

-- Tighten open authenticated inserts (app path uses service-role; direct access now requires identity)
drop policy if exists orgs_insert_authenticated on public.organizations;
create policy orgs_insert_authenticated on public.organizations for insert to authenticated
  with check (public.current_member_id() is not null
    and (owner_member_id is null or owner_member_id = public.current_member_id()));
drop policy if exists members_insert_authenticated on public.app_members;
create policy members_insert_authenticated on public.app_members for insert to authenticated
  with check (auth_user_id = auth.uid());
