import { createHash, randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ApiError,
  badRequest,
  conflict,
  forbidden,
  isUuid,
  money,
  notFound,
  optBool,
  optString,
  optUuid,
  reqEnum,
  reqInt,
  reqNumber,
  reqString,
  reqUuid,
  toApiError,
} from '@/lib/server/http';
import { demoModeEnabled, type SessionActor } from '@/lib/server/session';

/**
 * Server-side operation dispatch (P1 identity boundary):
 * the actor is derived from the verified Supabase session (see
 * lib/server/session.ts) — the client-supplied actorId is never trusted as
 * identity. ALLOW_DEMO_ACTOR=true (local/trusted envs only) re-enables the
 * legacy body-actor path for demo flows. Roles are always re-derived from DB
 * memberships. Money/stock/cash/prep/closure delegate to transactional RPCs.
 */

export interface ClientOp {
  id: string;
  type: string;
  actorId?: string | null;
  payload?: Record<string, unknown>;
}

type Row = Record<string, unknown>;
const str = (r: Row, k: string) => (r[k] == null ? '' : String(r[k]));

const ROLES = ['owner', 'manager', 'cashier', 'bartender', 'staff'] as const;
type Role = (typeof ROLES)[number];

async function one(db: SupabaseClient, table: string, id: string): Promise<Row> {
  const { data, error } = await db.from(table).select('*').eq('id', id).maybeSingle();
  if (error) throw toApiError(error);
  if (!data) throw notFound(`${table} ${id} not found`);
  return data as Row;
}

async function rpc(db: SupabaseClient, name: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw toApiError(error);
  return data;
}

async function insertRow(db: SupabaseClient, table: string, row: Record<string, unknown>): Promise<Row> {
  const { data, error } = await db.from(table).insert(row).select().single();
  if (error) throw toApiError(error);
  return data as Row;
}

async function patchRow(db: SupabaseClient, table: string, id: string, patch: Record<string, unknown>): Promise<Row> {
  const { data, error } = await db.from(table).update(patch).eq('id', id).select().single();
  if (error) throw toApiError(error);
  return data as Row;
}

async function audit(
  db: SupabaseClient,
  orgId: string,
  eventId: string | null,
  actorId: string | null,
  actorName: string,
  actorRole: string | null,
  action: string,
  entity: string,
  entityType: string,
  entityId: string,
  summary: string,
) {
  const { error } = await db.from('audit_logs').insert({
    organization_id: orgId,
    event_id: eventId,
    actor_id: actorId,
    actor_name: actorName,
    actor_role: actorRole,
    action,
    entity,
    entity_type: entityType,
    entity_id: entityId,
    summary,
  });
  if (error) throw toApiError(error);
}

async function notify(
  db: SupabaseClient,
  orgId: string,
  eventId: string | null,
  title: string,
  message: string,
  category: string,
  severity: string,
  targetRoles: string[],
  targetMemberIds: string[],
  entityType: string | null,
  entityId: string | null,
  deepLinkTab: string | null,
) {
  const { error } = await db.from('notifications').insert({
    organization_id: orgId,
    event_id: eventId,
    title,
    message,
    category,
    severity,
    target_roles: targetRoles,
    target_member_ids: targetMemberIds,
    entity_type: entityType,
    entity_id: entityId,
    deep_link_tab: deepLinkTab,
  });
  if (error) throw toApiError(error);
}

/** Role of a member in an event: event membership → org membership (mirrors SQL). */
async function roleForEvent(db: SupabaseClient, eventId: string, memberId: string): Promise<Role | null> {
  const { data: em } = await db
    .from('event_memberships')
    .select('role')
    .eq('event_id', eventId)
    .eq('member_id', memberId)
    .maybeSingle();
  if (em) return (em as Row).role as Role;
  const ev = await one(db, 'events', eventId);
  return roleForOrg(db, str(ev, 'organization_id'), memberId);
}

async function roleForOrg(db: SupabaseClient, orgId: string, memberId: string): Promise<Role | null> {
  const { data } = await db
    .from('organization_memberships')
    .select('role')
    .eq('organization_id', orgId)
    .eq('member_id', memberId)
    .maybeSingle();
  return data ? ((data as Row).role as Role) : null;
}

async function requireEventRole(
  db: SupabaseClient,
  eventId: string,
  memberId: string,
  roles: readonly string[],
): Promise<Role> {
  const role = await roleForEvent(db, eventId, memberId);
  if (!role || !roles.includes(role)) throw forbidden(`requires role: ${roles.join(' or ')}`);
  return role;
}

async function requireOrgRole(
  db: SupabaseClient,
  orgId: string,
  memberId: string,
  roles: readonly string[],
): Promise<Role> {
  const role = await roleForOrg(db, orgId, memberId);
  if (!role || !roles.includes(role)) throw forbidden(`requires org role: ${roles.join(' or ')}`);
  return role;
}

async function delegationFlag(
  db: SupabaseClient,
  eventId: string,
  memberId: string,
  flag: 'can_manage_space_assignments' | 'can_edit_event_spaces' | 'can_manage_staff_categories' | 'can_approve_tasks',
): Promise<boolean> {
  const { data } = await db
    .from('manager_delegations')
    .select(flag)
    .eq('event_id', eventId)
    .eq('member_id', memberId)
    .maybeSingle();
  return data ? (data as Row)[flag] === true : false;
}

async function canManageSpaces(
  db: SupabaseClient,
  eventId: string,
  memberId: string,
  flag: 'can_manage_space_assignments' | 'can_edit_event_spaces' | 'can_manage_staff_categories',
): Promise<boolean> {
  const role = await roleForEvent(db, eventId, memberId);
  if (role === 'owner') return true;
  if (role === 'manager') return delegationFlag(db, eventId, memberId, flag);
  return false;
}

interface Actor {
  id: string;
  name: string;
  role: string;
}

async function loadDemoActor(db: SupabaseClient, actorId: unknown): Promise<Actor> {
  const id = reqUuid(actorId, 'actorId');
  const member = await one(db, 'app_members', id);
  if (str(member, 'account_status') === 'Suspended') throw forbidden('suspended member');
  return { id, name: str(member, 'full_name'), role: str(member, 'role') };
}

async function resolveActor(
  db: SupabaseClient,
  op: ClientOp,
  sessionActor: SessionActor | null,
): Promise<Actor> {
  if (sessionActor) {
    return { id: sessionActor.id, name: sessionActor.name, role: sessionActor.role };
  }
  if (demoModeEnabled()) return loadDemoActor(db, op.actorId);
  throw new ApiError(401, 'unauthorized: verified session required', 'unauthorized');
}

function uuidArray(v: unknown, field: string): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => reqUuid(x, field));
}

function dateString(v: unknown, field: string, required = true): string | null {
  if (v == null || v === '') {
    if (required) throw badRequest(`${field} is required`);
    return null;
  }
  if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) throw badRequest(`${field} must be a date`);
  return v;
}

const escapeHtml = (v: string) => v.replace(/[<>&"]/g, '');

/** Send an invitation email via Supabase Auth Admin API (service-role). */
async function sendInvitationEmail(
  db: SupabaseClient,
  input: {
    to: string;
    organizationName: string;
    inviterName: string;
    token: string;
    appUrl: string;
    lang: 'en' | 'fr';
  },
): Promise<void> {
  const redirectTo = `${input.appUrl.replace(/\/+$/, '')}/join?token=${input.token}`;
  const { error } = await db.auth.admin.inviteUserByEmail(input.to, {
    redirectTo,
    data: {
      organization_name: input.organizationName,
      inviter_name: input.inviterName,
      lang: input.lang,
    },
  });
  if (error) {
    throw new ApiError(502, `Invitation email failed: ${error.message}`, 'email_failed');
  }
}

export async function dispatchOperation(
  db: SupabaseClient,
  op: ClientOp,
  sessionActor: SessionActor | null = null,
): Promise<unknown> {
  const p: Record<string, unknown> = op.payload ?? {};
  const type = op.type;

  // ----- bootstrap: authenticated org creation (P1), gated open-demo fallback -----
  if (type === 'bootstrapOrganization') {
    const orgName = reqString(p.organizationName, 'organizationName', 200);
    let ownerMemberId: string;
    let ownerName: string;
    let org: Row;
    if (sessionActor) {
      ownerMemberId = sessionActor.id;
      ownerName = sessionActor.name;
      // Atomic bootstrap (stabilization foundation): org + owner + membership
      // in one transaction; the RPC also writes the creation audit row.
      org = (await rpc(db, 'create_organization_atomic', {
        p_actor_id: sessionActor.id,
        p_name: orgName,
        p_type: optString(p.organizationType, 80),
        p_country: optString(p.country, 80),
        p_contact_email: optString(p.contactEmail, 200),
        p_contact_phone: optString(p.contactPhone, 40),
      })) as Row;
    } else {
      // P0 containment retained for demo mode: open org creation stays disabled
      // unless the deployment explicitly opts in (local dev / first-org setup).
      if (process.env.ALLOW_OPEN_BOOTSTRAP !== 'true') {
        throw forbidden('Open bootstrap disabled (set ALLOW_OPEN_BOOTSTRAP=true only for trusted first-org setup)');
      }
      ownerName = reqString(p.ownerName, 'ownerName', 120);
      const ownerEmail = reqString(p.ownerEmail, 'ownerEmail', 200);
      org = await insertRow(db, 'organizations', {
        name: orgName,
        organization_type: optString(p.organizationType, 80),
        country: optString(p.country, 80),
        contact_email: optString(p.contactEmail, 200),
        contact_phone: optString(p.contactPhone, 40),
      });
      const { data: existing } = await db.from('app_members').select('*').eq('email', ownerEmail).maybeSingle();
      const member = existing
        ? (existing as Row)
        : await insertRow(db, 'app_members', {
            email: ownerEmail,
            full_name: ownerName,
            phone: optString(p.ownerPhone, 40),
            role: 'owner',
            duty_status: 'On Duty',
            onboarding_status: 'in_progress',
          });
      ownerMemberId = str(member, 'id');
      ownerName = str(member, 'full_name') || ownerName;
      await patchRow(db, 'organizations', str(org, 'id'), { owner_member_id: ownerMemberId });
    }
    await db.from('organization_memberships').upsert(
      { member_id: ownerMemberId, organization_id: org.id, role: 'owner' },
      { onConflict: 'member_id,organization_id' },
    );
    let eventId: string | null = null;
    if (typeof p.eventName === 'string' && p.eventName.trim()) {
      const ev = await insertRow(db, 'events', {
        organization_id: org.id,
        name: reqString(p.eventName, 'eventName', 200),
        venue: optString(p.venue, 200) ?? '',
        date_label: optString(p.dateLabel, 200) ?? '',
        target_revenue: p.targetRevenue != null ? money(p.targetRevenue, 'targetRevenue') : 0,
        status: 'Active',
      });
      eventId = str(ev, 'id');
      await db
        .from('event_memberships')
        .upsert({ event_id: eventId, member_id: ownerMemberId, role: 'owner' }, { onConflict: 'event_id,member_id' });
    }
    if (!sessionActor) {
      // Session path is audited inside create_organization_atomic.
      await audit(db, str(org, 'id'), eventId, ownerMemberId, ownerName, 'owner',
        'organization.created', 'organization', 'team', str(org, 'id'), `Organization ${orgName} created by ${ownerName}`);
    }
    return { organizationId: org.id, eventId, memberId: ownerMemberId };
  }

  const actor = await resolveActor(db, op, sessionActor);
  const evId = (field = 'eventId') => reqUuid(p[field], field);
  const orgOfEvent = async (eventId: string) => str(await one(db, 'events', eventId), 'organization_id');

  // ----- transactional RPC operations -----
  switch (type) {
    case 'createOrder': {
      const itemsRaw = p.items;
      if (!Array.isArray(itemsRaw) || itemsRaw.length === 0) throw badRequest('items must be a non-empty array');
      const items = itemsRaw.map((it) => {
        const o = it as Record<string, unknown>;
        return { product_id: reqUuid(o.productId ?? o.product_id, 'items.productId'), qty: reqInt(o.qty, 'items.qty', 1) };
      });
      return rpc(db, 'create_order', {
        p_actor_id: actor.id,
        p_client_op_id: op.id,
        p_event_id: evId(),
        p_items: items,
        p_discount_amount: p.discountAmount != null ? money(p.discountAmount, 'discountAmount') : 0,
        p_discount_reason: optString(p.discountReason, 500),
        p_payment_method: reqEnum(p.paymentMethod, ['Cash', 'Orange Money', 'Wave', 'MTN Money'], 'paymentMethod'),
        p_om_reference: optString(p.omReference, 120),
        p_cash_session_id: optUuid(p.cashSessionId),
        p_offline_created: optBool(p.offlineCreated, false),
      });
    }
    case 'confirmPayment':
    case 'retryPayment':
      return rpc(db, 'confirm_payment', {
        p_actor_id: actor.id,
        p_order_id: reqUuid(p.orderId, 'orderId'),
        p_method: p.method != null ? reqEnum(p.method, ['Cash', 'Orange Money', 'Wave', 'MTN Money'], 'method') : null,
        p_reference: optString(p.reference, 120),
      });
    case 'failPayment':
      return rpc(db, 'fail_payment', {
        p_actor_id: actor.id, p_order_id: reqUuid(p.orderId, 'orderId'), p_reason: optString(p.reason, 500),
      });
    case 'requestRefund':
      return rpc(db, 'request_refund', {
        p_actor_id: actor.id, p_order_id: reqUuid(p.orderId, 'orderId'), p_reason: optString(p.reason, 500),
      });
    case 'authorizeRefund':
      return rpc(db, 'authorize_refund', {
        p_actor_id: actor.id, p_order_id: reqUuid(p.orderId, 'orderId'), p_reason: optString(p.reason, 500),
      });
    case 'cancelOrder':
      return rpc(db, 'cancel_order', {
        p_actor_id: actor.id, p_order_id: reqUuid(p.orderId, 'orderId'), p_reason: optString(p.reason, 500),
      });
    case 'ticketPickup':
      return rpc(db, 'ticket_pickup', { p_actor_id: actor.id, p_order_id: reqUuid(p.orderId, 'orderId') });
    case 'prepTransition':
      return rpc(db, 'prep_transition', {
        p_actor_id: actor.id,
        p_order_id: reqUuid(p.orderId, 'orderId'),
        p_action: reqEnum(p.action, ['accept', 'prepare', 'ready'], 'action'),
      });
    case 'openCashSession':
      return rpc(db, 'open_cash_session', {
        p_actor_id: actor.id, p_event_id: evId(), p_float: money(p.initialFloat, 'initialFloat'), p_client_op_id: op.id,
      });
    case 'recordCashMovement':
      return rpc(db, 'record_cash_movement', {
        p_actor_id: actor.id,
        p_session_id: reqUuid(p.sessionId, 'sessionId'),
        p_type: reqEnum(p.type, ['in', 'out'], 'type'),
        p_amount: money(p.amount, 'amount', { min: 0.01 }),
        p_reason: optString(p.reason, 500),
        p_approver_id: optUuid(p.approverId),
        p_client_op_id: op.id,
      });
    case 'closeCashSession':
      return rpc(db, 'close_cash_session', {
        p_actor_id: actor.id,
        p_session_id: reqUuid(p.sessionId, 'sessionId'),
        p_counted: money(p.countedCash, 'countedCash'),
        p_notes: optString(p.notes, 500),
      });
    case 'reportStock':
      return rpc(db, 'report_stock', {
        p_actor_id: actor.id,
        p_product_id: reqUuid(p.productId, 'productId'),
        p_proposed_qty: reqInt(p.proposedQty, 'proposedQty'),
        p_reason: optString(p.reason, 500),
        p_type: reqEnum(p.type, ['adjustment', 'rupture', 'anomaly'], 'type'),
      });
    case 'reviewStockAdjustment':
      return rpc(db, 'review_stock_adjustment', {
        p_actor_id: actor.id,
        p_request_id: reqUuid(p.requestId, 'requestId'),
        p_decision: reqEnum(p.decision, ['Approved', 'Rejected'], 'decision'),
      });
    case 'activateEvent':
      return rpc(db, 'activate_event', { p_actor_id: actor.id, p_event_id: evId() });
    case 'proposeClosure':
      return rpc(db, 'propose_closure', { p_actor_id: actor.id, p_event_id: evId() });
    case 'confirmClosure':
      return rpc(db, 'confirm_closure', { p_actor_id: actor.id, p_event_id: evId() });
    case 'transferOwnership':
      return rpc(db, 'transfer_ownership', {
        p_actor_id: actor.id,
        p_org_id: reqUuid(p.organizationId, 'organizationId'),
        p_target_member_id: reqUuid(p.targetMemberId, 'targetMemberId'),
      });
    case 'acceptInvitation':
      return rpc(db, 'accept_invitation', {
        p_token: reqString(p.token, 'token', 300),
        p_actor_id: actor.id,
      });
  }

  // ----- CRUD / service operations -----
  switch (type) {
    case 'createEvent': {
      const orgId = reqUuid(p.organizationId, 'organizationId');
      await requireOrgRole(db, orgId, actor.id, ['owner']);
      const ev = await insertRow(db, 'events', {
        organization_id: orgId,
        name: reqString(p.name, 'name', 200),
        venue: optString(p.venue, 200) ?? '',
        date_label: optString(p.dateLabel, 200) ?? '',
        target_revenue: p.targetRevenue != null ? money(p.targetRevenue, 'targetRevenue') : 0,
        status: 'Draft',
      });
      await db.from('event_memberships').insert({ event_id: ev.id, member_id: actor.id, role: 'owner' });
      await audit(db, orgId, str(ev, 'id'), actor.id, actor.name, 'owner', 'event.created', 'event', 'event', str(ev, 'id'), `Event ${str(ev, 'name')} created (Draft)`);
      return ev;
    }
    case 'addBar': {
      const eventId = evId();
      const orgId = await orgOfEvent(eventId);
      await requireOrgRole(db, orgId, actor.id, ['owner']);
      const bar = await insertRow(db, 'bars', {
        event_id: eventId,
        organization_id: orgId,
        name: reqString(p.name, 'name', 120),
        zone: optString(p.zone, 120) ?? '',
        capacity_per_hour: p.capacityPerHour != null ? reqInt(p.capacityPerHour, 'capacityPerHour') : 0,
      });
      await audit(db, orgId, eventId, actor.id, actor.name, 'owner', 'bar.created', 'bar', 'bar', str(bar, 'id'), `Bar ${str(bar, 'name')} created`);
      return bar;
    }
    case 'upsertProduct': {
      const barId = reqUuid(p.barId, 'barId');
      const bar = await one(db, 'bars', barId);
      const orgId = str(bar, 'organization_id');
      await requireOrgRole(db, orgId, actor.id, ['owner']);
      const fields = {
        name: reqString(p.name, 'name', 160),
        category: optString(p.category, 80) ?? 'General',
        price: money(p.price, 'price'),
        bar_id: barId,
        event_id: str(bar, 'event_id'),
        organization_id: orgId,
        low_stock_threshold: p.lowStockThreshold != null ? reqInt(p.lowStockThreshold, 'lowStockThreshold') : 5,
        prep_seconds_estimate: p.prepSecondsEstimate != null ? reqInt(p.prepSecondsEstimate, 'prepSecondsEstimate') : 60,
        image_url: optString(p.imageUrl, 4000),
      };
      if (isUuid(p.id)) {
        const existing = await one(db, 'products', p.id);
        const updated = await patchRow(db, 'products', p.id, fields); // stock intentionally untouched
        if (Number(existing.price) !== fields.price) {
          await audit(db, orgId, str(bar, 'event_id'), actor.id, actor.name, 'owner', 'product.price_changed', 'product', 'product', p.id,
            `Price of ${fields.name} changed ${existing.price} -> ${fields.price}`);
        }
        return updated;
      }
      const stock = p.stock != null ? reqInt(p.stock, 'stock') : 0;
      const created = await insertRow(db, 'products', { ...fields, stock, is_out_of_stock: stock === 0 });
      if (stock > 0) {
        await db.from('stock_movements').insert({
          organization_id: orgId, event_id: str(bar, 'event_id'), product_id: created.id,
          actor_id: actor.id, kind: 'restock', qty_delta: stock, stock_before: 0, stock_after: stock,
          reason: 'initial stock',
        });
      }
      await audit(db, orgId, str(bar, 'event_id'), actor.id, actor.name, 'owner', 'product.created', 'product', 'product', str(created, 'id'), `Product ${fields.name} created`);
      return created;
    }
    case 'addTeamMember': {
      const orgId = reqUuid(p.organizationId, 'organizationId');
      await requireOrgRole(db, orgId, actor.id, ['owner']);
      const role = reqEnum(p.role, ROLES, 'role');
      const email = reqString(p.email, 'email', 200);
      const name = reqString(p.name, 'name', 120);
      let member: Row;
      const { data: existing } = await db.from('app_members').select('*').eq('email', email).maybeSingle();
      member = existing
        ? (existing as Row)
        : await insertRow(db, 'app_members', {
            email, full_name: name, phone: optString(p.phone, 40), role, account_status: 'Active',
          });
      await db.from('organization_memberships').upsert(
        { member_id: member.id, organization_id: orgId, role }, { onConflict: 'member_id,organization_id' });
      if (isUuid(p.eventId)) {
        const ev = await one(db, 'events', p.eventId);
        if (str(ev, 'organization_id') !== orgId) throw badRequest('event does not belong to organization');
        await db.from('event_memberships').upsert(
          { event_id: p.eventId, member_id: member.id, role, assigned_bar_id: optUuid(p.barId) },
          { onConflict: 'event_id,member_id' });
      }
      await audit(db, orgId, isUuid(p.eventId) ? p.eventId : null, actor.id, actor.name, 'owner', 'team.added', 'member', 'team', str(member, 'id'), `${name} added as ${role}`);
      return member;
    }
    case 'updateTeamMemberRole': {
      const orgId = reqUuid(p.organizationId, 'organizationId');
      await requireOrgRole(db, orgId, actor.id, ['owner']);
      const memberId = reqUuid(p.memberId, 'memberId');
      const role = reqEnum(p.role, ROLES, 'role');
      // Single-owner invariant (ADR-001): promoting a member demotes other
      // owners; demoting the current owner must go through transferOwnership.
      const orgRow = await one(db, 'organizations', orgId);
      if (role === 'owner') {
        const { data: otherOwners } = await db
          .from('organization_memberships')
          .select('member_id')
          .eq('organization_id', orgId)
          .eq('role', 'owner')
          .neq('member_id', memberId);
        for (const other of (otherOwners ?? []) as Row[]) {
          await db.from('organization_memberships').update({ role: 'manager' })
            .eq('organization_id', orgId).eq('member_id', str(other, 'member_id'));
        }
        await patchRow(db, 'organizations', orgId, { owner_member_id: memberId });
      } else if (str(orgRow, 'owner_member_id') === memberId) {
        throw conflict('target is the organization owner; transfer ownership first (transferOwnership)');
      }
      await db.from('organization_memberships').update({ role }).eq('organization_id', orgId).eq('member_id', memberId);
      await db.from('event_memberships').update({ role, assigned_bar_id: optUuid(p.barId) })
        .eq('member_id', memberId)
        .in('event_id', (await allEventIds(db, orgId)));
      await audit(db, orgId, isUuid(p.eventId) ? p.eventId : null, actor.id, actor.name, 'owner', 'team.role_changed', 'member', 'team', memberId, `Role changed to ${role}`);
      return { ok: true };
    }
    case 'removeTeamMember': {
      const orgId = reqUuid(p.organizationId, 'organizationId');
      await requireOrgRole(db, orgId, actor.id, ['owner']);
      const memberId = reqUuid(p.memberId, 'memberId');
      if (memberId === actor.id) throw badRequest('you cannot remove yourself');
      const orgRow = await one(db, 'organizations', orgId);
      if (str(orgRow, 'owner_member_id') === memberId) {
        throw conflict('organization owner cannot be removed; transfer ownership first (transferOwnership)');
      }
      const eventIds = await allEventIds(db, orgId);
      if (eventIds.length) await db.from('event_memberships').delete().eq('member_id', memberId).in('event_id', eventIds);
      await db.from('organization_memberships').delete().eq('organization_id', orgId).eq('member_id', memberId);
      await patchRow(db, 'app_members', memberId, { account_status: 'Suspended' });
      await audit(db, orgId, null, actor.id, actor.name, 'owner', 'team.removed', 'member', 'team', memberId, 'Member removed from organization');
      return { ok: true };
    }
    case 'createInvitation': {
      const orgId = reqUuid(p.organizationId, 'organizationId');
      const actorOrgRole = await requireOrgRole(db, orgId, actor.id, ['owner', 'manager']);
      const role = reqEnum(p.role, ROLES, 'role');
      if (role === 'owner' && actorOrgRole !== 'owner') throw forbidden('only owners can invite owners');
      const email = reqString(p.email, 'email', 200).toLowerCase();
      if (!email.includes('@')) throw badRequest('invalid email');
      const eventId = optUuid(p.eventId);
      let eventRole: Role | null = null;
      if (p.eventRole != null) eventRole = reqEnum(p.eventRole, ROLES, 'eventRole');
      if (eventId) {
        const ev = await one(db, 'events', eventId);
        if (str(ev, 'organization_id') !== orgId) throw badRequest('event does not belong to organization');
      }
      const appUrl = optString(p.appUrl, 300);
      if (!appUrl || !/^https?:\/\//.test(appUrl)) throw badRequest('appUrl is required');
      const org = await one(db, 'organizations', orgId);
      const token = randomBytes(32).toString('hex');
      const tokenHash = createHash('sha256').update(token).digest('hex');
      const { data: existingPending } = await db
        .from('invitations')
        .select('*')
        .eq('organization_id', orgId)
        .ilike('email', email)
        .is('accepted_at', null)
        .is('revoked_at', null)
        .maybeSingle();
      const invitation = existingPending
        ? await patchRow(db, 'invitations', str(existingPending as Row, 'id'), {
            event_id: eventId,
            role,
            event_role: eventRole,
            token_hash: tokenHash,
            invited_by: actor.id,
            expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
          })
        : await insertRow(db, 'invitations', {
            organization_id: orgId,
            event_id: eventId,
            email,
            role,
            event_role: eventRole,
            token_hash: tokenHash,
            invited_by: actor.id,
          });
      await sendInvitationEmail(db, {
        to: email,
        organizationName: str(org, 'name'),
        inviterName: actor.name,
        token,
        appUrl,
        lang: p.lang === 'fr' ? 'fr' : 'en',
      });
      await audit(db, orgId, eventId, actor.id, actor.name, actorOrgRole, 'invitation.created', 'invitation', 'team',
        str(invitation, 'id'), `Invitation created for ${email} as ${role}`);
      return {
        id: str(invitation, 'id'),
        email,
        role,
        expiresAt: str(invitation, 'expires_at'),
      };
    }
    case 'bulkCreateInvitations': {
      const orgId = reqUuid(p.organizationId, 'organizationId');
      const actorOrgRole = await requireOrgRole(db, actor.id, orgId, ['owner', 'manager']);
      const eventId = optUuid(p.eventId);
      if (eventId) {
        const ev = await one(db, 'events', eventId);
        if (str(ev, 'organization_id') !== orgId) throw badRequest('event does not belong to organization');
      }
      const appUrl = optString(p.appUrl, 300);
      if (!appUrl || !/^https?:\/\//.test(appUrl)) throw badRequest('appUrl is required');
      const org = await one(db, 'organizations', orgId);
      const rawRecipients = Array.isArray(p.recipients) ? p.recipients : [];
      if (rawRecipients.length === 0) throw badRequest('recipients array is required');
      if (rawRecipients.length > 200) throw badRequest('maximum 200 recipients per batch');

      const { data: orgMemberships } = await db
        .from('organization_memberships')
        .select('member_id')
        .eq('organization_id', orgId);
      const memberIds = (orgMemberships ?? []).map((m) => String((m as Row).member_id));
      const existingMemberEmails = new Set<string>();
      if (memberIds.length > 0) {
        const { data: members } = await db.from('app_members').select('email').in('id', memberIds);
        for (const m of members ?? []) {
          const em = (m as Row).email;
          if (typeof em === 'string' && em) existingMemberEmails.add(em.toLowerCase());
        }
      }

      const seen = new Set<string>();
      const results: Array<{ email: string; role: string; status: 'sent' | 'already_member' | 'duplicate' | 'invalid_email' | 'failed'; error?: string }> = [];

      for (const item of rawRecipients) {
        const rec = (item ?? {}) as Record<string, unknown>;
        const rawEmail = typeof rec.email === 'string' ? rec.email.trim().toLowerCase() : '';
        const role = typeof rec.role === 'string' && ['manager', 'cashier', 'bartender', 'staff'].includes(rec.role)
          ? rec.role
          : 'staff';
        if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
          results.push({ email: rawEmail, role, status: 'invalid_email', error: 'Invalid email' });
          continue;
        }
        if (seen.has(rawEmail)) {
          results.push({ email: rawEmail, role, status: 'duplicate' });
          continue;
        }
        seen.add(rawEmail);
        if (existingMemberEmails.has(rawEmail)) {
          results.push({ email: rawEmail, role, status: 'already_member' });
          continue;
        }
        try {
          const token = randomBytes(32).toString('hex');
          const tokenHash = createHash('sha256').update(token).digest('hex');
          const { data: existingPending } = await db
            .from('invitations')
            .select('id')
            .eq('organization_id', orgId)
            .ilike('email', rawEmail)
            .is('accepted_at', null)
            .is('revoked_at', null)
            .maybeSingle();
          if (existingPending) {
            await patchRow(db, 'invitations', str(existingPending as Row, 'id'), {
              event_id: eventId,
              role,
              token_hash: tokenHash,
              invited_by: actor.id,
              expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
            });
          } else {
            await insertRow(db, 'invitations', {
              organization_id: orgId,
              event_id: eventId,
              email: rawEmail,
              role,
              token_hash: tokenHash,
              invited_by: actor.id,
            });
          }
          await sendInvitationEmail(db, {
            to: rawEmail,
            organizationName: str(org, 'name'),
            inviterName: actor.name,
            token,
            appUrl,
            lang: p.lang === 'fr' ? 'fr' : 'en',
          });
          results.push({ email: rawEmail, role, status: 'sent' });
        } catch (err) {
          results.push({
            email: rawEmail,
            role,
            status: 'failed',
            error: err instanceof Error ? err.message : 'Failed',
          });
        }
      }
      await audit(db, orgId, eventId, actor.id, actor.name, actorOrgRole, 'invitation.bulk_created', 'invitation', 'team',
        orgId, `Bulk invitations processed (${results.filter((r) => r.status === 'sent').length}/${results.length} sent)`);
      return { results };
    }
    case 'revokeInvitation': {
      const invitation = await one(db, 'invitations', reqUuid(p.invitationId, 'invitationId'));
      const orgId = str(invitation, 'organization_id');
      const actorOrgRole = await requireOrgRole(db, orgId, actor.id, ['owner', 'manager']);
      if (invitation.accepted_at) throw conflict('invitation already accepted');
      const updated = await patchRow(db, 'invitations', str(invitation, 'id'), { revoked_at: new Date().toISOString() });
      await audit(db, orgId, str(invitation, 'event_id') || null, actor.id, actor.name, actorOrgRole,
        'invitation.revoked', 'invitation', 'team', str(invitation, 'id'), `Invitation revoked for ${str(invitation, 'email')}`);
      return updated;
    }
    case 'updateOrganization': {
      const orgId = reqUuid(p.organizationId, 'organizationId');
      await requireOrgRole(db, orgId, actor.id, ['owner']);
      const patch: Record<string, unknown> = {};
      if ('name' in p) patch.name = reqString(p.name, 'name', 200);
      if ('organizationType' in p) patch.organization_type = optString(p.organizationType, 80);
      if ('country' in p) patch.country = optString(p.country, 80);
      if ('contactEmail' in p) {
        const v = optString(p.contactEmail, 200);
        if (v && !v.includes('@')) throw badRequest('invalid contact email');
        patch.contact_email = v;
      }
      if ('contactPhone' in p) patch.contact_phone = optString(p.contactPhone, 40);
      if ('timezone' in p) patch.timezone = optString(p.timezone, 60) ?? 'Africa/Dakar';
      if (Object.keys(patch).length === 0) throw badRequest('no organization fields to update');
      const updated = await patchRow(db, 'organizations', orgId, patch);
      await audit(db, orgId, null, actor.id, actor.name, 'owner', 'organization.updated', 'organization', 'team', orgId, 'Organization settings updated');
      return updated;
    }
    case 'updateOnboardingStatus': {
      const status = reqEnum(p.status, ['pending', 'in_progress', 'completed'], 'status');
      if (status === 'completed') {
        const { data: ms } = await db.from('organization_memberships').select('organization_id').eq('member_id', actor.id).limit(1);
        const { data: ems } = await db.from('event_memberships').select('event_id').eq('member_id', actor.id).limit(1);
        if (((ms ?? []) as unknown[]).length === 0 && ((ems ?? []) as unknown[]).length === 0) {
          throw badRequest('onboarding requires an organization membership');
        }
      }
      const updated = await patchRow(db, 'app_members', actor.id, { onboarding_status: status });
      if (status === 'completed') {
        await db
          .from('organizations')
          .update({ onboarding_completed_at: new Date().toISOString() })
          .eq('owner_member_id', actor.id)
          .is('onboarding_completed_at', null);
      }
      return updated;
    }
    case 'resendInvitation': {
      const invitation = await one(db, 'invitations', reqUuid(p.invitationId, 'invitationId'));
      const orgId = str(invitation, 'organization_id');
      const actorOrgRole = await requireOrgRole(db, orgId, actor.id, ['owner', 'manager']);
      if (invitation.accepted_at) throw conflict('invitation already accepted');
      const appUrl = optString(p.appUrl, 300);
      if (!appUrl || !/^https?:\/\//.test(appUrl)) throw badRequest('appUrl is required');
      const org = await one(db, 'organizations', orgId);
      const token = randomBytes(32).toString('hex');
      const tokenHash = createHash('sha256').update(token).digest('hex');
      const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
      await patchRow(db, 'invitations', str(invitation, 'id'), {
        token_hash: tokenHash,
        expires_at: expiresAt,
        revoked_at: null,
      });
      await sendInvitationEmail(db, {
        to: str(invitation, 'email'),
        organizationName: str(org, 'name'),
        inviterName: actor.name,
        token,
        appUrl,
        lang: p.lang === 'fr' ? 'fr' : 'en',
      });
      await audit(db, orgId, str(invitation, 'event_id') || null, actor.id, actor.name, actorOrgRole,
        'invitation.resent', 'invitation', 'team', str(invitation, 'id'), `Invitation resent to ${str(invitation, 'email')}`);
      return { id: str(invitation, 'id'), expiresAt };
    }
    case 'updateMemberProfile': {
      const memberId = reqUuid(p.memberId ?? actor.id, 'memberId');
      if (memberId !== actor.id) {
        // owner of any shared org may edit others
        const { data: myOrgs } = await db.from('organization_memberships').select('organization_id').eq('member_id', actor.id).eq('role', 'owner');
        const orgIds = ((myOrgs ?? []) as Row[]).map((r) => str(r, 'organization_id'));
        const { data: shared } = orgIds.length
          ? await db.from('organization_memberships').select('organization_id').eq('member_id', memberId).in('organization_id', orgIds)
          : { data: [] };
        if (!shared || (shared as unknown[]).length === 0) throw forbidden('can only edit your own profile');
      }
      const patch: Record<string, unknown> = {};
      if (typeof p.name === 'string') patch.full_name = reqString(p.name, 'name', 120);
      if (typeof p.phone === 'string') patch.phone = optString(p.phone, 40);
      if ('avatarUrl' in p) patch.avatar_url = optString(p.avatarUrl, 4000);
      return patchRow(db, 'app_members', memberId, patch);
    }
    case 'setDutyStatus': {
      const status = reqEnum(p.status, ['On Duty', 'Off Duty'], 'status');
      const updated = await patchRow(db, 'app_members', actor.id, { duty_status: status, last_active_at: new Date().toISOString() });
      return updated;
    }
    case 'updateStaffAssignments': {
      const eventId = evId();
      const orgId = await orgOfEvent(eventId);
      if (!(await canManageSpaces(db, eventId, actor.id, 'can_manage_staff_categories'))) {
        throw forbidden('requires owner or delegated manager');
      }
      const memberId = reqUuid(p.memberId, 'memberId');
      const categories = Array.isArray(p.categories) ? p.categories.filter((c) => typeof c === 'string') : [];
      const updated = await patchRow(db, 'app_members', memberId, { staff_categories: categories });
      await audit(db, orgId, eventId, actor.id, actor.name, actor.role, 'team.categories_updated', 'member', 'assignment', memberId, `Staff categories updated for member`);
      return updated;
    }
    case 'updateManagerDelegation': {
      const eventId = evId();
      const orgId = await orgOfEvent(eventId);
      await requireOrgRole(db, orgId, actor.id, ['owner']);
      const memberId = reqUuid(p.memberId, 'memberId');
      const row = {
        event_id: eventId,
        member_id: memberId,
        can_manage_space_assignments: optBool(p.canManageSpaceAssignments, true),
        can_edit_event_spaces: optBool(p.canEditEventSpaces, false),
        can_manage_staff_categories: optBool(p.canManageStaffCategories, false),
        can_approve_tasks: optBool(p.canApproveTasks, false),
        updated_by: actor.id,
      };
      const { data, error } = await db.from('manager_delegations').upsert(row, { onConflict: 'event_id' }).select().single();
      if (error) throw toApiError(error);
      await audit(db, orgId, eventId, actor.id, actor.name, 'owner', 'delegation.updated', 'delegation', 'assignment', memberId, 'Manager delegation updated');
      return data;
    }
    case 'createStaffTask': {
      const eventId = evId();
      const orgId = await orgOfEvent(eventId);
      const role = await requireEventRole(db, eventId, actor.id, ['owner', 'manager']);
      const assignedToIds = uuidArray(p.assignedToIds, 'assignedToIds');
      const task = await insertRow(db, 'event_tasks', {
        organization_id: orgId,
        event_id: eventId,
        title: reqString(p.title, 'title', 200),
        description: optString(p.description, 2000) ?? '',
        category: optString(p.category, 80) ?? 'General Operations',
        priority: optString(p.priority, 20) ?? 'Medium',
        assigned_by: actor.id,
        assigned_by_role: role,
        deadline: dateString(p.deadline, 'deadline'),
        start_date: dateString(p.startDate, 'startDate', false),
        instructions: optString(p.instructions, 2000),
        location: optString(p.location, 200),
        space_id: optUuid(p.spaceId),
        attachment_url: optString(p.attachmentUrl, 4000),
        requires_approval: optBool(p.requiresApproval, false),
        approval_status: optBool(p.requiresApproval, false) ? 'Not Required' : 'Not Required',
      });
      if (assignedToIds.length) {
        await db.from('event_task_assignees').insert(assignedToIds.map((mid) => ({ task_id: task.id, member_id: mid })));
        await notify(db, orgId, eventId, 'New Task Assigned', str(task, 'title'), 'task', 'info', [], assignedToIds, 'task', str(task, 'id'), 'tasks');
      }
      await audit(db, orgId, eventId, actor.id, actor.name, role, 'task.created', 'task', 'task', str(task, 'id'), `Task created: ${str(task, 'title')}`);
      return task;
    }
    case 'updateStaffTask': {
      const task = await one(db, 'event_tasks', reqUuid(p.taskId, 'taskId'));
      const eventId = str(task, 'event_id');
      const role = await roleForEvent(db, eventId, actor.id);
      if (!role) throw forbidden();
      const updates = (p.updates ?? {}) as Record<string, unknown>;
      const mgmt = role === 'owner' || role === 'manager';
      const allowedMgmt: Record<string, string> = {
        title: 'title', description: 'description', category: 'category', priority: 'priority',
        startDate: 'start_date', deadline: 'deadline', instructions: 'instructions', location: 'location',
        spaceId: 'space_id', attachmentUrl: 'attachment_url', requiresApproval: 'requires_approval', status: 'status',
      };
      const patch: Record<string, unknown> = {};
      for (const [k, col] of Object.entries(allowedMgmt)) {
        if (k in updates) {
          if (!mgmt) throw forbidden('staff can only update task status');
          patch[col] = updates[k];
        }
      }
      if ('assignedToIds' in updates) {
        if (!mgmt) throw forbidden('staff cannot reassign tasks');
        const ids = uuidArray(updates.assignedToIds, 'assignedToIds');
        await db.from('event_task_assignees').delete().eq('task_id', task.id);
        if (ids.length) await db.from('event_task_assignees').insert(ids.map((mid) => ({ task_id: task.id, member_id: mid })));
      }
      if (Object.keys(patch).length === 0) return task;
      return patchRow(db, 'event_tasks', str(task, 'id'), patch);
    }
    case 'updateTaskStatus': {
      const task = await one(db, 'event_tasks', reqUuid(p.taskId, 'taskId'));
      const eventId = str(task, 'event_id');
      const status = reqEnum(p.status, ['Pending', 'In Progress', 'Completed', 'Cancelled'], 'status');
      const role = await roleForEvent(db, eventId, actor.id);
      if (!role) throw forbidden();
      if (role === 'staff') {
        const { data } = await db.from('event_task_assignees').select('member_id').eq('task_id', task.id).eq('member_id', actor.id).maybeSingle();
        if (!data) throw forbidden('you can only update tasks assigned to you');
        if (status === 'Cancelled') throw forbidden('staff cannot cancel tasks');
      } else if (!['owner', 'manager'].includes(role)) {
        throw forbidden();
      }
      const patch: Record<string, unknown> = { status };
      if (status === 'In Progress' && !task.started_at) patch.started_at = new Date().toISOString();
      if (status === 'Completed') {
        patch.completed_at = new Date().toISOString();
        if (task.requires_approval === true && role === 'staff') {
          patch.approval_status = 'Pending Review';
        }
      }
      const updated = await patchRow(db, 'event_tasks', str(task, 'id'), patch);
      await audit(db, str(task, 'organization_id'), eventId, actor.id, actor.name, role, 'task.status_changed', 'task', 'task', str(task, 'id'),
        `Task "${str(task, 'title')}" -> ${status}${patch.approval_status ? ' (pending review)' : ''}`);
      if (patch.approval_status === 'Pending Review') {
        await notify(db, str(task, 'organization_id'), eventId, 'Task Completion Pending Review', str(task, 'title'), 'task', 'warning',
          ['owner', 'manager'], [], 'task', str(task, 'id'), 'tasks');
      }
      return updated;
    }
    case 'deleteStaffTask': {
      const task = await one(db, 'event_tasks', reqUuid(p.taskId, 'taskId'));
      await requireEventRole(db, str(task, 'event_id'), actor.id, ['owner', 'manager']);
      const { error } = await db.from('event_tasks').delete().eq('id', task.id);
      if (error) throw toApiError(error);
      await audit(db, str(task, 'organization_id'), str(task, 'event_id'), actor.id, actor.name, actor.role, 'task.deleted', 'task', 'task', str(task, 'id'), `Task deleted: ${str(task, 'title')}`);
      return { ok: true };
    }
    case 'reviewTaskApproval': {
      const task = await one(db, 'event_tasks', reqUuid(p.taskId, 'taskId'));
      await requireEventRole(db, str(task, 'event_id'), actor.id, ['owner', 'manager']);
      const decision = reqEnum(p.decision, ['Approved', 'Changes Requested'], 'decision');
      if (str(task, 'approval_status') !== 'Pending Review') throw conflict('task is not pending review');
      const patch: Record<string, unknown> = { approval_status: decision, approved_by: actor.id };
      if (decision === 'Approved') {
        patch.status = 'Completed';
        patch.completed_at = new Date().toISOString();
      } else {
        patch.status = 'In Progress';
      }
      const updated = await patchRow(db, 'event_tasks', str(task, 'id'), patch);
      await audit(db, str(task, 'organization_id'), str(task, 'event_id'), actor.id, actor.name, actor.role, 'task.approval_reviewed', 'task', 'task', str(task, 'id'), `Task ${decision.toLowerCase()}: ${str(task, 'title')}`);
      return updated;
    }
    case 'submitTaskReport': {
      const task = await one(db, 'event_tasks', reqUuid(p.taskId, 'taskId'));
      const eventId = str(task, 'event_id');
      const role = await roleForEvent(db, eventId, actor.id);
      if (!role) throw forbidden();
      const report = await insertRow(db, 'task_reports', {
        task_id: task.id,
        type: reqEnum(p.type, ['problem', 'assistance'], 'type'),
        message: reqString(p.message, 'message'),
        reported_by_id: actor.id,
      });
      const issue = await insertRow(db, 'operational_issues', {
        organization_id: task.organization_id,
        event_id: eventId,
        title: `Task report: ${str(task, 'title')}`,
        description: str(report, 'message'),
        category: p.type === 'assistance' ? 'Assistance Request' : 'Operational Difficulty',
        priority: str(task, 'priority') || 'Medium',
        linked_task_id: task.id,
        reported_by: actor.id,
      });
      await audit(db, str(task, 'organization_id'), eventId, actor.id, actor.name, role, 'task.reported', 'task_report', 'issue', str(issue, 'id'),
        `Task problem reported: ${str(task, 'title')}`);
      await notify(db, str(task, 'organization_id'), eventId, 'Task Problem Reported', str(task, 'title'), 'issue', 'warning',
        ['manager', 'owner'], [], 'task', str(task, 'id'), 'tasks');
      return report;
    }
    case 'addTaskComment': {
      const task = await one(db, 'event_tasks', reqUuid(p.taskId, 'taskId'));
      if (!(await roleForEvent(db, str(task, 'event_id'), actor.id))) throw forbidden();
      return insertRow(db, 'task_comments', {
        task_id: task.id, author_id: actor.id, body: reqString(p.body, 'body'),
      });
    }
    case 'createOperationalIssue': {
      const eventId = evId();
      const orgId = await orgOfEvent(eventId);
      if (!(await roleForEvent(db, eventId, actor.id))) throw forbidden();
      const issue = await insertRow(db, 'operational_issues', {
        organization_id: orgId, event_id: eventId,
        title: reqString(p.title, 'title', 200),
        description: optString(p.description, 2000) ?? '',
        category: optString(p.category, 80) ?? 'Operational Difficulty',
        priority: optString(p.priority, 20) ?? 'Medium',
        space_id: optUuid(p.spaceId), location: optString(p.location, 200),
        linked_task_id: optUuid(p.linkedTaskId), reported_by: actor.id,
      });
      await audit(db, orgId, eventId, actor.id, actor.name, actor.role, 'issue.created', 'issue', 'issue', str(issue, 'id'), `Issue reported: ${str(issue, 'title')}`);
      return issue;
    }
    case 'assignIssue': {
      const issue = await one(db, 'operational_issues', reqUuid(p.issueId, 'issueId'));
      await requireEventRole(db, str(issue, 'event_id'), actor.id, ['owner', 'manager']);
      return patchRow(db, 'operational_issues', str(issue, 'id'), { assigned_to: reqUuid(p.memberId, 'memberId') });
    }
    case 'updateIssueStatus': {
      const issue = await one(db, 'operational_issues', reqUuid(p.issueId, 'issueId'));
      await requireEventRole(db, str(issue, 'event_id'), actor.id, ['owner', 'manager']);
      const status = reqEnum(p.status, ['Open', 'In Progress', 'Resolved', 'Closed'], 'status');
      const updated = await patchRow(db, 'operational_issues', str(issue, 'id'), { status });
      await audit(db, str(issue, 'organization_id'), str(issue, 'event_id'), actor.id, actor.name, actor.role, 'issue.status_changed', 'issue', 'issue', str(issue, 'id'), `Issue -> ${status}`);
      return updated;
    }
    case 'addIssueComment': {
      const issue = await one(db, 'operational_issues', reqUuid(p.issueId, 'issueId'));
      if (!(await roleForEvent(db, str(issue, 'event_id'), actor.id))) throw forbidden();
      return insertRow(db, 'issue_comments', {
        issue_id: issue.id, author_id: actor.id, body: reqString(p.body, 'body'),
      });
    }
    case 'createIncident': {
      const eventId = evId();
      await requireEventRole(db, eventId, actor.id, ['owner', 'manager']);
      const orgId = await orgOfEvent(eventId);
      const incident = await insertRow(db, 'incident_reports', {
        organization_id: orgId, event_id: eventId,
        title: reqString(p.title, 'title', 200),
        severity: reqEnum(p.severity, ['Low', 'Medium', 'High'], 'severity'),
        bar_id: optUuid(p.barId), notes: optString(p.notes, 1000) ?? '', reported_by: actor.id,
      });
      await audit(db, orgId, eventId, actor.id, actor.name, actor.role, 'incident.created', 'incident', 'issue', str(incident, 'id'), `Incident: ${str(incident, 'title')}`);
      return incident;
    }
    case 'resolveIncident': {
      const incident = await one(db, 'incident_reports', reqUuid(p.incidentId, 'incidentId'));
      await requireEventRole(db, str(incident, 'event_id'), actor.id, ['owner', 'manager']);
      return patchRow(db, 'incident_reports', str(incident, 'id'), { status: 'Resolved' });
    }
    case 'upsertEventSpace': {
      const eventId = isUuid(p.id) ? str(await one(db, 'event_spaces', p.id), 'event_id') : evId();
      if (!(await canManageSpaces(db, eventId, actor.id, 'can_edit_event_spaces'))) throw forbidden('requires owner or delegated manager');
      const orgId = await orgOfEvent(eventId);
      const fields = {
        organization_id: orgId, event_id: eventId,
        name: reqString(p.name, 'name', 160),
        description: optString(p.description, 1000) ?? '',
        category: optString(p.category, 80) ?? 'Custom',
        location: optString(p.location, 200) ?? '',
        image_url: optString(p.imageUrl, 4000),
        capacity: p.capacity != null ? reqInt(p.capacity, 'capacity') : null,
        access_restriction: optString(p.accessRestriction, 40) ?? 'public',
        instructions: optString(p.instructions, 1000) ?? '',
        responsible_manager_id: optUuid(p.responsibleManagerId),
        equipment: Array.isArray(p.equipment) ? p.equipment.filter((x): x is string => typeof x === 'string') : [],
        is_active: optBool(p.isActive, true),
        map_x: p.mapX != null ? reqNumber(p.mapX, 'mapX') : null,
        map_y: p.mapY != null ? reqNumber(p.mapY, 'mapY') : null,
      };
      if (isUuid(p.id)) return patchRow(db, 'event_spaces', p.id, fields);
      return insertRow(db, 'event_spaces', fields);
    }
    case 'deleteEventSpace': {
      const space = await one(db, 'event_spaces', reqUuid(p.spaceId, 'spaceId'));
      if (!(await canManageSpaces(db, str(space, 'event_id'), actor.id, 'can_edit_event_spaces'))) throw forbidden();
      const { error } = await db.from('event_spaces').delete().eq('id', space.id);
      if (error) throw toApiError(error);
      return { ok: true };
    }
    case 'setEventFloorPlan': {
      const eventId = evId();
      if (!(await canManageSpaces(db, eventId, actor.id, 'can_edit_event_spaces'))) throw forbidden();
      return patchRow(db, 'events', eventId, { floor_plan_image_url: optString(p.imageUrl, 4000) });
    }
    case 'updateSpacePosition': {
      const space = await one(db, 'event_spaces', reqUuid(p.spaceId, 'spaceId'));
      if (!(await canManageSpaces(db, str(space, 'event_id'), actor.id, 'can_edit_event_spaces'))) throw forbidden();
      return patchRow(db, 'event_spaces', str(space, 'id'), {
        map_x: reqNumber(p.mapX, 'mapX'), map_y: reqNumber(p.mapY, 'mapY'),
      });
    }
    case 'addSpaceConnection': {
      const eventId = evId();
      await requireEventRole(db, eventId, actor.id, ['owner', 'manager']);
      return insertRow(db, 'space_connections', {
        event_id: eventId,
        from_space_id: reqUuid(p.fromSpaceId, 'fromSpaceId'),
        to_space_id: reqUuid(p.toSpaceId, 'toSpaceId'),
        route_type: optString(p.routeType, 40) ?? 'guest_route',
        label: optString(p.label, 120),
      });
    }
    case 'deleteSpaceConnection': {
      const conn = await one(db, 'space_connections', reqUuid(p.connectionId, 'connectionId'));
      await requireEventRole(db, str(conn, 'event_id'), actor.id, ['owner', 'manager']);
      const { error } = await db.from('space_connections').delete().eq('id', conn.id);
      if (error) throw toApiError(error);
      return { ok: true };
    }
    case 'assignStaffToSpace': {
      const space = await one(db, 'event_spaces', reqUuid(p.spaceId, 'spaceId'));
      const eventId = str(space, 'event_id');
      if (!(await canManageSpaces(db, eventId, actor.id, 'can_manage_space_assignments'))) throw forbidden();
      const staffIds = uuidArray(p.staffIds, 'staffIds');
      await db.from('space_assignments').delete().eq('space_id', space.id);
      if (staffIds.length) {
        await db.from('space_assignments').insert(staffIds.map((mid) => ({ space_id: space.id, member_id: mid })));
      }
      await patchRow(db, 'event_spaces', str(space, 'id'), {
        responsible_manager_id: optUuid(p.responsibleManagerId) ?? (str(space, 'responsible_manager_id') || null),
      });
      await audit(db, str(space, 'organization_id'), eventId, actor.id, actor.name, actor.role, 'space.assigned', 'space', 'assignment', str(space, 'id'), 'Staff assigned to space');
      return { ok: true };
    }
    case 'createConversation': {
      const eventId = evId();
      const orgId = await orgOfEvent(eventId);
      const convType = reqEnum(p.type, ['direct', 'group', 'management'], 'type');
      const role = await roleForEvent(db, eventId, actor.id);
      if (!role) throw forbidden();
      if (convType === 'management' && !['owner', 'manager'].includes(role)) throw forbidden('management conversations are owner/manager only');
      const participants = [...new Set([actor.id, ...uuidArray(p.participantIds, 'participantIds')])];
      const conv = await insertRow(db, 'team_conversations', {
        organization_id: orgId, event_id: eventId, type: convType,
        title: reqString(p.title, 'title', 160), created_by: actor.id,
      });
      await db.from('conversation_members').insert(participants.map((mid) => ({ conversation_id: conv.id, member_id: mid })));
      return conv;
    }
    case 'sendMessage': {
      const convId = reqUuid(p.conversationId, 'conversationId');
      const { data: member } = await db.from('conversation_members').select('member_id')
        .eq('conversation_id', convId).eq('member_id', actor.id).maybeSingle();
      if (!member) throw forbidden('not a conversation participant');
      const msg = await insertRow(db, 'messages', {
        conversation_id: convId, sender_id: actor.id,
        body: reqString(p.body, 'body', 4000),
        attachment_url: optString(p.attachmentUrl, 4000), attachment_name: optString(p.attachmentName, 200),
      });
      await db.from('team_conversations').update({ updated_at: new Date().toISOString() }).eq('id', convId);
      return msg;
    }
    case 'markConversationRead': {
      const convId = reqUuid(p.conversationId, 'conversationId');
      const { error } = await db.from('message_reads').upsert(
        { conversation_id: convId, member_id: actor.id, last_read_at: new Date().toISOString() },
        { onConflict: 'conversation_id,member_id' });
      if (error) throw toApiError(error);
      return { ok: true };
    }
    case 'publishAnnouncement': {
      const eventId = evId();
      const orgId = await orgOfEvent(eventId);
      const role = await requireEventRole(db, eventId, actor.id, ['owner', 'manager']);
      const targetRoles = Array.isArray(p.targetRoles)
        ? (p.targetRoles.filter((r) => typeof r === 'string' && (ROLES as readonly string[]).includes(r)) as string[])
        : [];
      const ann = await insertRow(db, 'announcements', {
        organization_id: orgId, event_id: eventId,
        title: reqString(p.title, 'title', 200), body: reqString(p.body, 'body', 5000),
        type: optString(p.type, 40) ?? 'General', target_roles: targetRoles, published_by: actor.id,
      });
      await notify(db, orgId, eventId, str(ann, 'title'), str(ann, 'body').slice(0, 200), 'announcement', 'info',
        targetRoles, [], 'announcement', str(ann, 'id'), 'announcements');
      await audit(db, orgId, eventId, actor.id, actor.name, role, 'announcement.published', 'announcement', 'announcement', str(ann, 'id'), `Announcement: ${str(ann, 'title')}`);
      return ann;
    }
    case 'markAnnouncementRead': {
      const ann = await one(db, 'announcements', reqUuid(p.announcementId, 'announcementId'));
      const readBy = Array.isArray(ann.read_by_ids) ? (ann.read_by_ids as string[]) : [];
      if (!readBy.includes(actor.id)) {
        await patchRow(db, 'announcements', str(ann, 'id'), { read_by_ids: [...readBy, actor.id] });
      }
      return { ok: true };
    }
    case 'markAllAnnouncementsRead': {
      const eventId = evId();
      const { data } = await db.from('announcements').select('id,read_by_ids').eq('event_id', eventId);
      for (const row of (data ?? []) as Row[]) {
        const readBy = Array.isArray(row.read_by_ids) ? (row.read_by_ids as string[]) : [];
        if (!readBy.includes(actor.id)) {
          await db.from('announcements').update({ read_by_ids: [...readBy, actor.id] }).eq('id', row.id);
        }
      }
      return { ok: true };
    }
    case 'updatePreferences': {
      const prefs = (p.prefs ?? {}) as Record<string, unknown>;
      const { data } = await db.from('member_preferences').select('prefs').eq('member_id', actor.id).maybeSingle();
      const merged = { ...(((data?.prefs ?? {}) as Record<string, unknown>)), ...prefs };
      const { error } = await db.from('member_preferences').upsert({ member_id: actor.id, prefs: merged }, { onConflict: 'member_id' });
      if (error) throw toApiError(error);
      return { ok: true };
    }
    case 'markNotificationRead': {
      const nid = reqUuid(p.notificationId, 'notificationId');
      const { error } = await db.from('notification_reads').upsert(
        { notification_id: nid, member_id: actor.id }, { onConflict: 'notification_id,member_id', ignoreDuplicates: true });
      if (error) throw toApiError(error);
      return { ok: true };
    }
    case 'markAllNotificationsRead': {
      const orgId = reqUuid(p.organizationId, 'organizationId');
      const { data } = await db.from('notifications').select('id,target_member_ids').eq('organization_id', orgId);
      const rows = ((data ?? []) as Row[])
        .filter((x) => {
          const targets = Array.isArray(x.target_member_ids) ? (x.target_member_ids as string[]) : [];
          return targets.length === 0 || targets.includes(actor.id);
        })
        .map((x) => ({ notification_id: x.id, member_id: actor.id }));
      if (rows.length) {
        const { error } = await db.from('notification_reads').upsert(rows, { onConflict: 'notification_id,member_id', ignoreDuplicates: true });
        if (error) throw toApiError(error);
      }
      return { ok: true };
    }
    case 'resetDemoData':
      throw forbidden('resetDemoData is disabled in server mode');
    default:
      throw badRequest(`unknown operation type: ${type}`);
  }
}

async function allEventIds(db: SupabaseClient, orgId: string): Promise<string[]> {
  const { data } = await db.from('events').select('id').eq('organization_id', orgId);
  return ((data ?? []) as Row[]).map((e) => str(e, 'id'));
}

export { ApiError };
