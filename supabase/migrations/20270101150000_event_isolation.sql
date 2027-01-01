-- Ticket codes are numbered per event (ticket_counters), so uniqueness must be
-- per (event, ticket_code) — the original global unique constraint collides
-- on the first ticket of any second event.
alter table public.orders drop constraint if exists orders_ticket_code_key;
alter table public.orders add constraint orders_ticket_code_event_unique unique (event_id, ticket_code);

-- Event-level isolation for role derivation (P0 hardening):
-- A member who holds ANY event membership is event-scoped: their role for an
-- event comes only from that event's membership (plus org owner/manager,
-- who remain org-wide). Members with no event memberships keep the org-role
-- fallback (legacy/unassigned accounts). This prevents a cashier of event A
-- from acting in event B of the same organization via the org-role fallback.

create or replace function public.averon_actor_role(p_event uuid, p_actor uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_event_role text; v_org_role text;
begin
  if auth.uid() is not null and p_actor is distinct from public.current_member_id() then
    raise exception 'actor mismatch: session member does not match p_actor' using errcode = '42501';
  end if;
  select role::text into v_event_role from public.event_memberships
    where event_id = p_event and member_id = p_actor limit 1;
  if v_event_role is not null then return v_event_role; end if;
  select om.role::text into v_org_role
    from public.events e
    join public.organization_memberships om on om.organization_id = e.organization_id
    where e.id = p_event and om.member_id = p_actor limit 1;
  if v_org_role in ('owner','manager') then return v_org_role; end if;
  if exists (select 1 from public.event_memberships where member_id = p_actor) then
    return null; -- event-scoped member: no org-role fallback into other events
  end if;
  return v_org_role;
end $$;

create or replace function public.event_role(p_event uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_event_role text; v_org_role text; v_member uuid;
begin
  v_member := public.current_member_id();
  if v_member is null then return null; end if;
  select role::text into v_event_role from public.event_memberships
    where event_id = p_event and member_id = v_member limit 1;
  if v_event_role is not null then return v_event_role; end if;
  select om.role::text into v_org_role
    from public.events e
    join public.organization_memberships om on om.organization_id = e.organization_id
    where e.id = p_event and om.member_id = v_member limit 1;
  if v_org_role in ('owner','manager') then return v_org_role; end if;
  if exists (select 1 from public.event_memberships where member_id = v_member) then
    return null;
  end if;
  return v_org_role;
end $$;
