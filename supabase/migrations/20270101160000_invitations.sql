-- P4 invitations: email invitations with hashed tokens, expiry and revocation.
-- The raw token is only ever sent by email (Resend); the DB stores sha256(token).

create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid references public.events(id) on delete cascade,
  email text not null,
  role averon_role not null,
  event_role averon_role,
  token_hash text not null unique,
  invited_by uuid not null references public.app_members(id),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  accepted_by uuid references public.app_members(id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One pending invitation per (org, email, event) at a time.
create unique index if not exists invitations_one_pending_per_email
  on public.invitations (organization_id, lower(email), coalesce(event_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where accepted_at is null and revoked_at is null;

drop trigger if exists trg_invitations_updated on public.invitations;
create trigger trg_invitations_updated before update on public.invitations
  for each row execute function public.set_updated_at();

alter table public.invitations enable row level security;

drop policy if exists invitations_select_mgmt on public.invitations;
create policy invitations_select_mgmt on public.invitations for select to authenticated
  using (public.is_org_member(organization_id) and public.org_role(organization_id) in ('owner','manager'));
drop policy if exists invitations_insert_mgmt on public.invitations;
create policy invitations_insert_mgmt on public.invitations for insert to authenticated
  with check (public.org_role(organization_id) in ('owner','manager') and invited_by = public.current_member_id());
drop policy if exists invitations_update_mgmt on public.invitations;
create policy invitations_update_mgmt on public.invitations for update to authenticated
  using (public.org_role(organization_id) in ('owner','manager'))
  with check (public.org_role(organization_id) in ('owner','manager'));
drop policy if exists invitations_delete_owner on public.invitations;
create policy invitations_delete_owner on public.invitations for delete to authenticated
  using (public.org_role(organization_id) = 'owner');

-- Accept an invitation with the verified session actor. Email must match the
-- invited address (checked against the linked app_members row, whose email
-- came from the verified auth identity at linking time).
create or replace function public.accept_invitation(p_token text, p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_inv record; v_actor record; v_hash text; v_existing_role text;
begin
  if auth.uid() is not null and p_actor_id is distinct from public.current_member_id() then
    raise exception 'actor mismatch: session member does not match p_actor' using errcode = '42501';
  end if;
  if p_token is null or btrim(p_token) = '' then
    raise exception 'invitation token required' using errcode = '22023';
  end if;
  v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  select * into v_inv from public.invitations where token_hash = v_hash for update;
  if v_inv is null then raise exception 'invalid invitation token' using errcode = '22023'; end if;
  if v_inv.revoked_at is not null then raise exception 'invitation revoked' using errcode = '22023'; end if;
  if v_inv.accepted_at is not null then raise exception 'invitation already accepted' using errcode = '22023'; end if;
  if v_inv.expires_at < now() then raise exception 'invitation expired' using errcode = '22023'; end if;
  select * into v_actor from public.app_members where id = p_actor_id;
  if v_actor is null then raise exception 'actor not found' using errcode = '22023'; end if;
  if v_actor.email is null or lower(btrim(v_actor.email)) <> lower(btrim(v_inv.email)) then
    raise exception 'invitation email does not match your account email' using errcode = '42501';
  end if;

  select role::text into v_existing_role from public.organization_memberships
    where organization_id = v_inv.organization_id and member_id = p_actor_id;
  if v_existing_role is null then
    insert into public.organization_memberships(member_id, organization_id, role)
    values (p_actor_id, v_inv.organization_id, v_inv.role);
  elsif v_existing_role <> 'owner' then
    update public.organization_memberships set role = v_inv.role
      where organization_id = v_inv.organization_id and member_id = p_actor_id;
  end if;

  if v_inv.event_id is not null then
    insert into public.event_memberships(event_id, member_id, role)
    values (v_inv.event_id, p_actor_id, coalesce(v_inv.event_role, v_inv.role))
    on conflict (event_id, member_id) do update set role = excluded.role;
  end if;

  if v_inv.role = 'owner' then
    update public.organizations set owner_member_id = p_actor_id
      where id = v_inv.organization_id and owner_member_id is null;
  end if;

  update public.invitations set accepted_at = now(), accepted_by = p_actor_id where id = v_inv.id;
  perform public.averon_audit(v_inv.organization_id, v_inv.event_id, p_actor_id, 'invitation.accepted', 'invitation', 'team',
    v_inv.id::text, format('Invitation accepted by %s (%s)', v_actor.full_name, v_inv.email));
  return jsonb_build_object(
    'organizationId', v_inv.organization_id,
    'eventId', v_inv.event_id,
    'role', v_inv.role);
end $$;

grant execute on function public.accept_invitation(text, uuid) to authenticated, service_role;
