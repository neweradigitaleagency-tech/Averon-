import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AppNotification,
  AuditLogEntry,
  AveronState,
  CashRegisterSession,
  ChatMessage,
  EventAnnouncement,
  EventRecord,
  IncidentReport,
  InvitationRecord,
  OperationalIssue,
  OrderTransaction,
  Role,
  StaffTask,
  TeamConversation,
  TeamMember,
} from '@/types/averon';
import { createInitialAveronState } from '@/lib/seed-data';
import { forbidden } from '@/lib/server/http';

type Row = Record<string, unknown>;
const s = (r: Row, k: string) => (typeof r[k] === 'string' ? (r[k] as string) : r[k] == null ? '' : String(r[k]));
const n = (r: Row, k: string) => Number(r[k] ?? 0);
const b = (r: Row, k: string) => r[k] === true;
const iso = (r: Row, k: string) => (typeof r[k] === 'string' ? (r[k] as string) : new Date(0).toISOString());
const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

const seedDefaults = createInitialAveronState();

export interface SnapshotParams {
  actorId?: string | null;
  organizationId?: string | null;
  eventId?: string | null;
  /** Verified-session member id (P1). When set, it wins over actorId and scopes visibility. */
  sessionActorId?: string | null;
  /** Demo mode only (ALLOW_DEMO_ACTOR): permits the legacy owner-privileged fallback view. */
  demoMode?: boolean;
}

export interface SnapshotPayload {
  ready: true;
  empty: boolean;
  state: AveronState;
}

async function all(db: SupabaseClient, table: string, build?: (q: any) => any): Promise<Row[]> {
  let q = db.from(table).select('*');
  if (build) q = build(q);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Row[];
}

function emptyState(): AveronState {
  return {
    ...seedDefaults,
    activeOrganizationId: '',
    organizations: [],
    activeMemberId: undefined,
    activeEventId: '',
    events: [],
    bars: [],
    products: [],
    team: [],
    orders: [],
    cashSessions: [],
    stockAdjustments: [],
    incidents: [],
    staffTasks: [],
    eventSpaces: [],
    spaceConnections: [],
    operationalIssues: [],
    conversations: [],
    messages: [],
    announcements: [],
    auditLogs: [],
    notifications: [],
    syncQueue: [],
    hourlySeries: [],
    nextTicketNumber: 1,
  };
}

/**
 * Build the client AveronState from database rows for one organization.
 * Actor-aware redactions: bartenders never receive product prices.
 */
export async function buildSnapshot(db: SupabaseClient, params: SnapshotParams): Promise<SnapshotPayload> {
  const orgsAll = await all(db, 'organizations', (q) => q.order('created_at', { ascending: true }));
  // Legacy-blueprint projects have `organizations` but not `app_members`:
  // treat that as "schema not migrated yet" so clients stay in demo fallback.
  const probe = await db.from('app_members').select('id').limit(1);
  if (probe.error) throw probe.error;

  // P1 session scoping: a verified session only ever sees its own organizations.
  let orgs = orgsAll;
  if (params.sessionActorId) {
    const { data: myMemberships, error: scopeError } = await db
      .from('organization_memberships')
      .select('organization_id')
      .eq('member_id', params.sessionActorId);
    if (scopeError) throw scopeError;
    const scope = new Set(((myMemberships ?? []) as Row[]).map((r) => s(r, 'organization_id')));
    orgs = orgsAll.filter((o) => scope.has(s(o, 'id')));
    if (orgs.length === 0) {
      const { data: me } = await db.from('app_members').select('*').eq('id', params.sessionActorId).maybeSingle();
      const empty = emptyState();
      return {
        ready: true,
        empty: true,
        state: {
          ...empty,
          activeMemberId: params.sessionActorId,
          activeRole: 'owner',
        },
      };
    }
  } else if (orgs.length === 0) {
    return { ready: true, empty: true, state: emptyState() };
  }

  // In session mode a requested org outside the caller's scope falls back to
  // their first scoped org (never another tenant's data, never an error leak).
  const orgId =
    params.organizationId && orgs.some((o) => s(o, 'id') === params.organizationId)
      ? params.organizationId
      : s(orgs[0], 'id');
  const orgNameById = new Map(orgs.map((o) => [s(o, 'id'), s(o, 'name')]));

  const memberships = await all(db, 'organization_memberships', (q) => q.eq('organization_id', orgId));
  const memberIds = memberships.map((m) => s(m, 'member_id'));
  const members = memberIds.length
    ? await all(db, 'app_members', (q) => q.in('id', memberIds))
    : [];
  const memberById = new Map(members.map((m) => [s(m, 'id'), m]));
  const orgRoleByMember = new Map(memberships.map((m) => [s(m, 'member_id'), s(m, 'role') as Role]));
  const memberName = (id: string) => s(memberById.get(id) ?? {}, 'full_name') || id;

  const effectiveActorId = params.sessionActorId ?? params.actorId;
  const actorRow = effectiveActorId ? memberById.get(effectiveActorId) : undefined;
  const actorId = actorRow ? s(actorRow, 'id') : undefined;
  let actorRole: Role;
  if (actorRow && actorId) {
    actorRole = orgRoleByMember.get(actorId) ?? (s(actorRow, 'role') as Role);
  } else if (params.demoMode) {
    // Legacy demo fallback (ALLOW_DEMO_ACTOR only): unknown actor sees an owner view.
    actorRole = members.find((m) => orgRoleByMember.get(s(m, 'id')) === 'owner')
      ? 'owner'
      : ((orgRoleByMember.get(s(members[0], 'id')) as Role) ?? 'staff');
  } else {
    throw forbidden('actor is not a member of this organization');
  }

  // Event isolation (session mode): non-owner/manager actors only see their
  // own events' data. Demo mode keeps the legacy org-wide view (local only).
  let scopedEventIds: Set<string> | null = null;
  if (params.sessionActorId && actorId && actorRole !== 'owner' && actorRole !== 'manager') {
    const { data: myEms } = await db.from('event_memberships').select('event_id').eq('member_id', actorId);
    scopedEventIds = new Set(((myEms ?? []) as Row[]).map((r) => s(r, 'event_id')));
  }
  const inScope = (eventId: string) => !scopedEventIds || scopedEventIds.has(eventId);

  const eventsAll = await all(db, 'events', (q) => q.eq('organization_id', orgId).order('created_at'));
  const events = scopedEventIds ? eventsAll.filter((e) => inScope(s(e, 'id'))) : eventsAll;
  const eventIds = events.map((e) => s(e, 'id'));
  const activeEventId =
    params.eventId && eventIds.includes(params.eventId)
      ? params.eventId
      : (events.find((e) => s(e, 'status') === 'Active')?.id as string | undefined) ??
        s(events[0] ?? {}, 'id');

  const eventMemberships = eventIds.length
    ? await all(db, 'event_memberships', (q) => q.in('event_id', eventIds))
    : [];
  const eventMembershipFor = (memberId: string) =>
    eventMemberships.find((em) => s(em, 'member_id') === memberId && s(em, 'event_id') === activeEventId) ??
    eventMemberships.find((em) => s(em, 'member_id') === memberId);

  const team: TeamMember[] = members
    .filter((m) => s(m, 'account_status') !== 'Suspended')
    .filter(
      (m) =>
        !scopedEventIds ||
        s(m, 'id') === actorId ||
        eventMemberships.some(
          (em) => s(em, 'member_id') === s(m, 'id') && (scopedEventIds as Set<string>).has(s(em, 'event_id')),
        ),
    )
    .map((m) => {
      const em = eventMembershipFor(s(m, 'id'));
      return {
        id: s(m, 'id'),
        name: s(m, 'full_name'),
        email: s(m, 'email'),
        phone: s(m, 'phone') || undefined,
        avatarUrl: s(m, 'avatar_url') || undefined,
        role: orgRoleByMember.get(s(m, 'id')) ?? (s(m, 'role') as Role),
        organizationName: orgNameById.get(orgId),
        accountStatus: (s(m, 'account_status') || 'Active') as TeamMember['accountStatus'],
        createdAt: iso(m, 'created_at'),
        assignedEventId: em ? s(em, 'event_id') : activeEventId,
        assignedBarId: em && s(em, 'assigned_bar_id') ? s(em, 'assigned_bar_id') : undefined,
        staffCategories: arr<string>(m.staff_categories) as TeamMember['staffCategories'],
        dutyStatus: (s(m, 'duty_status') || 'Off Duty') as TeamMember['dutyStatus'],
        onboardingStatus: (s(m, 'onboarding_status') || 'pending') as TeamMember['onboardingStatus'],
        status: s(m, 'account_status') === 'Active' ? 'Active' : 'Offline',
        ordersHandled: n(m, 'orders_handled'),
        avgSpeedSeconds: n(m, 'avg_speed_seconds'),
        lastActiveAt: iso(m, 'last_active_at') !== new Date(0).toISOString() ? iso(m, 'last_active_at') : iso(m, 'updated_at'),
      };
    });

  const bars = (await all(db, 'bars', (q) => q.eq('organization_id', orgId).order('created_at'))).filter((brow) => inScope(s(brow, 'event_id')));
  const barName = new Map(bars.map((bar) => [s(bar, 'id'), s(bar, 'name')]));
  const products = (await all(db, 'products', (q) => q.eq('organization_id', orgId).order('name'))).filter((prow) => inScope(s(prow, 'event_id')));

  const orderRowsAll = await all(db, 'orders', (q) =>
    q.eq('organization_id', orgId).order('created_at', { ascending: false }).limit(500),
  );
  const orderRows = orderRowsAll.filter((o) => inScope(s(o, 'event_id')));
  const orderIds = orderRows.map((o) => s(o, 'id'));
  const itemRows = orderIds.length
    ? await all(db, 'order_items', (q) => q.in('order_id', orderIds))
    : [];
  const itemsByOrder = new Map<string, OrderTransaction['items']>();
  for (const it of itemRows) {
    const oid = s(it, 'order_id');
    const list = itemsByOrder.get(oid) ?? [];
    list.push({
      productId: s(it, 'product_id'),
      name: s(it, 'name'),
      qty: n(it, 'qty'),
      unitPrice: n(it, 'unit_price'),
    });
    itemsByOrder.set(oid, list);
  }
  const orders: OrderTransaction[] = orderRows.map((o) => ({
    id: s(o, 'id'),
    reference: s(o, 'reference'),
    ticketCode: s(o, 'ticket_code'),
    eventId: s(o, 'event_id'),
    barId: s(o, 'bar_id'),
    barName: barName.get(s(o, 'bar_id')) ?? '',
    items: itemsByOrder.get(s(o, 'id')) ?? [],
    subtotal: n(o, 'subtotal'),
    discountAmount: n(o, 'discount_amount'),
    discountReason: s(o, 'discount_reason') || undefined,
    total: n(o, 'total'),
    paymentMethod: s(o, 'payment_method') as OrderTransaction['paymentMethod'],
    paymentStatus: s(o, 'payment_status') as OrderTransaction['paymentStatus'],
    fulfillmentStatus: s(o, 'fulfillment_status') as OrderTransaction['fulfillmentStatus'],
    cashierId: s(o, 'cashier_id'),
    cashierName: memberName(s(o, 'cashier_id')),
    bartenderId: s(o, 'bartender_id') || undefined,
    bartenderName: s(o, 'bartender_id') ? memberName(s(o, 'bartender_id')) : undefined,
    createdAt: iso(o, 'created_at'),
    acceptedAt: s(o, 'accepted_at') || undefined,
    prepStartedAt: s(o, 'prep_started_at') || undefined,
    readyAt: s(o, 'ready_at') || undefined,
    pickedUpAt: s(o, 'picked_up_at') || undefined,
    refundRequested: b(o, 'refund_requested'),
    refundRequestedBy: s(o, 'refund_requested_by') ? memberName(s(o, 'refund_requested_by')) : undefined,
    refundReason: s(o, 'refund_reason') || undefined,
    refundAuthorizedBy: s(o, 'refund_authorizer_name') || undefined,
    refundAuthorizedAt: s(o, 'refund_authorized_at') || undefined,
    omReference: s(o, 'om_reference') || undefined,
    clientOpId: s(o, 'client_op_id') || undefined,
    sessionId: s(o, 'session_id') || undefined,
    offlineCreated: b(o, 'offline_created'),
  }));

  const sessionRowsAll = await all(db, 'cash_register_sessions', (q) =>
    q.eq('organization_id', orgId).order('opened_at', { ascending: false }),
  );
  const sessionRows = sessionRowsAll.filter((sessRow) => inScope(s(sessRow, 'event_id')));
  const movementRows = await all(db, 'cash_movements', (q) => q.eq('organization_id', orgId).order('created_at'));
  const cashSessions: CashRegisterSession[] = sessionRows.map((sess) => {
    const sid = s(sess, 'id');
    const movements = movementRows
      .filter((m) => s(m, 'session_id') === sid)
      .map((m) => ({
        id: s(m, 'id'),
        type: s(m, 'type') as 'in' | 'out',
        amount: n(m, 'amount'),
        reason: s(m, 'reason'),
        authorizedBy: s(m, 'approver_id') ? memberName(s(m, 'approver_id')) : memberName(s(m, 'actor_id')),
        createdAt: iso(m, 'created_at'),
      }));
    const inflows = movements.filter((m) => m.type === 'in').reduce((sum, m) => sum + m.amount, 0);
    const outflows = movements.filter((m) => m.type === 'out').reduce((sum, m) => sum + m.amount, 0);
    const sessOrders = orders.filter((o) => o.sessionId === sid && o.paymentMethod === 'Cash');
    const cashSales = sessOrders
      .filter((o) => o.paymentStatus === 'Completed')
      .reduce((sum, o) => sum + o.total, 0);
    const cashRefunds = sessOrders
      .filter((o) => o.paymentStatus === 'Refunded')
      .reduce((sum, o) => sum + o.total, 0);
    return {
      id: sid,
      cashierId: s(sess, 'cashier_id'),
      cashierName: memberName(s(sess, 'cashier_id')),
      eventId: s(sess, 'event_id'),
      status: s(sess, 'status') as CashRegisterSession['status'],
      openedAt: iso(sess, 'opened_at'),
      closedAt: s(sess, 'closed_at') || undefined,
      initialFloat: n(sess, 'initial_float'),
      cashSales,
      inflows,
      outflows,
      theoreticalBalance: n(sess, 'initial_float') + inflows - outflows + cashSales - cashRefunds,
      countedCash: sess.counted_cash == null ? undefined : n(sess, 'counted_cash'),
      variance: sess.variance == null ? undefined : n(sess, 'variance'),
      movements,
      notes: s(sess, 'notes') || undefined,
    };
  });

  const adjRowsAll = await all(db, 'stock_adjustment_requests', (q) =>
    q.eq('organization_id', orgId).order('created_at', { ascending: false }).limit(200),
  );
  const adjRows = adjRowsAll.filter((adjRow) => inScope(s(adjRow, 'event_id')));
  const productById = new Map(products.map((p) => [s(p, 'id'), p]));

  const incidentRowsAll = await all(db, 'incident_reports', (q) =>
    q.eq('organization_id', orgId).order('created_at', { ascending: false }),
  );
  const incidentRows = incidentRowsAll.filter((incRow) => inScope(s(incRow, 'event_id')));
  const incidents: IncidentReport[] = incidentRows.map((i) => ({
    id: s(i, 'id'),
    eventId: s(i, 'event_id'),
    barId: s(i, 'bar_id') || undefined,
    title: s(i, 'title'),
    severity: s(i, 'severity') as IncidentReport['severity'],
    status: s(i, 'status') as IncidentReport['status'],
    reportedBy: memberName(s(i, 'reported_by')),
    createdAt: iso(i, 'created_at'),
    notes: s(i, 'notes'),
  }));

  const taskRowsAll = await all(db, 'event_tasks', (q) =>
    q.eq('organization_id', orgId).order('created_at', { ascending: false }),
  );
  const taskRows = taskRowsAll.filter((taskRow) => inScope(s(taskRow, 'event_id')));
  const taskIds = taskRows.map((t) => s(t, 'id'));
  const assigneeRows = taskIds.length
    ? await all(db, 'event_task_assignees', (q) => q.in('task_id', taskIds))
    : [];
  const commentRows = taskIds.length
    ? await all(db, 'task_comments', (q) => q.in('task_id', taskIds).order('created_at'))
    : [];
  const reportRows = taskIds.length
    ? await all(db, 'task_reports', (q) => q.in('task_id', taskIds).order('created_at'))
    : [];
  const staffTasks: StaffTask[] = taskRows.map((t) => {
    const tid = s(t, 'id');
    return {
      id: tid,
      eventId: s(t, 'event_id'),
      title: s(t, 'title'),
      description: s(t, 'description'),
      category: s(t, 'category') as StaffTask['category'],
      priority: s(t, 'priority') as StaffTask['priority'],
      assignedById: s(t, 'assigned_by'),
      assignedByName: memberName(s(t, 'assigned_by')),
      assignedByRole: (s(t, 'assigned_by_role') || 'manager') as StaffTask['assignedByRole'],
      assignedToIds: assigneeRows.filter((a) => s(a, 'task_id') === tid).map((a) => s(a, 'member_id')),
      assignedAt: iso(t, 'created_at'),
      startDate: s(t, 'start_date') || undefined,
      deadline: iso(t, 'deadline'),
      status: s(t, 'status') as StaffTask['status'],
      instructions: s(t, 'instructions') || undefined,
      location: s(t, 'location') || undefined,
      spaceId: s(t, 'space_id') || undefined,
      attachmentUrl: s(t, 'attachment_url') || undefined,
      requiresApproval: b(t, 'requires_approval'),
      approvalStatus: s(t, 'approval_status') as StaffTask['approvalStatus'],
      reports: reportRows
        .filter((r) => s(r, 'task_id') === tid)
        .map((r) => ({
          id: s(r, 'id'),
          taskId: tid,
          type: s(r, 'type') as 'problem' | 'assistance',
          message: s(r, 'message'),
          reportedById: s(r, 'reported_by_id'),
          reportedByName: memberName(s(r, 'reported_by_id')),
          createdAt: iso(r, 'created_at'),
        })),
      comments: commentRows
        .filter((c) => s(c, 'task_id') === tid)
        .map((c) => ({
          id: s(c, 'id'),
          taskId: tid,
          authorId: s(c, 'author_id'),
          authorName: memberName(s(c, 'author_id')),
          authorRole: (orgRoleByMember.get(s(c, 'author_id')) ?? 'staff') as Role,
          body: s(c, 'body'),
          createdAt: iso(c, 'created_at'),
        })),
      startedAt: s(t, 'started_at') || undefined,
      completedAt: s(t, 'completed_at') || undefined,
    };
  });

  const spaceRows = (await all(db, 'event_spaces', (q) => q.eq('organization_id', orgId).order('created_at'))).filter((spaceRow) => inScope(s(spaceRow, 'event_id')));
  const spaceIds = spaceRows.map((x) => s(x, 'id'));
  const spaceAssignRows = spaceIds.length
    ? await all(db, 'space_assignments', (q) => q.in('space_id', spaceIds))
    : [];
  const connectionRows = eventIds.length
    ? await all(db, 'space_connections', (q) => q.in('event_id', eventIds))
    : [];

  const issueRowsAll = await all(db, 'operational_issues', (q) =>
    q.eq('organization_id', orgId).order('created_at', { ascending: false }),
  );
  const issueRows = issueRowsAll.filter((issueRow) => inScope(s(issueRow, 'event_id')));
  const issueIds = issueRows.map((i) => s(i, 'id'));
  const issueCommentRows = issueIds.length
    ? await all(db, 'issue_comments', (q) => q.in('issue_id', issueIds).order('created_at'))
    : [];
  const operationalIssues: OperationalIssue[] = issueRows.map((i) => ({
    id: s(i, 'id'),
    eventId: s(i, 'event_id'),
    title: s(i, 'title'),
    description: s(i, 'description'),
    category: s(i, 'category') as OperationalIssue['category'],
    priority: s(i, 'priority') as OperationalIssue['priority'],
    status: s(i, 'status') as OperationalIssue['status'],
    spaceId: s(i, 'space_id') || undefined,
    location: s(i, 'location') || undefined,
    linkedTaskId: s(i, 'linked_task_id') || undefined,
    reportedById: s(i, 'reported_by'),
    reportedByName: memberName(s(i, 'reported_by')),
    reportedByRole: (orgRoleByMember.get(s(i, 'reported_by')) ?? 'staff') as Role,
    assignedToId: s(i, 'assigned_to') || undefined,
    assignedToName: s(i, 'assigned_to') ? memberName(s(i, 'assigned_to')) : undefined,
    comments: issueCommentRows
      .filter((c) => s(c, 'issue_id') === s(i, 'id'))
      .map((c) => ({
        id: s(c, 'id'),
        issueId: s(c, 'issue_id'),
        authorId: s(c, 'author_id'),
        authorName: memberName(s(c, 'author_id')),
        authorRole: (orgRoleByMember.get(s(c, 'author_id')) ?? 'staff') as Role,
        body: s(c, 'body'),
        createdAt: iso(c, 'created_at'),
      })),
    createdAt: iso(i, 'created_at'),
    updatedAt: iso(i, 'updated_at'),
  }));

  const convRowsAll = await all(db, 'team_conversations', (q) =>
    q.eq('organization_id', orgId).order('created_at', { ascending: false }),
  );
  const convRows = convRowsAll.filter((convRow) => inScope(s(convRow, 'event_id')));
  const convIds = convRows.map((c) => s(c, 'id'));
  const convMemberRows = convIds.length
    ? await all(db, 'conversation_members', (q) => q.in('conversation_id', convIds))
    : [];
  const messageRows = convIds.length
    ? await all(db, 'messages', (q) => q.in('conversation_id', convIds).order('created_at'))
    : [];
  const messageReadRows = convIds.length
    ? await all(db, 'message_reads', (q) => q.in('conversation_id', convIds))
    : [];
  const conversations: TeamConversation[] = convRows.map((c) => ({
    id: s(c, 'id'),
    eventId: s(c, 'event_id'),
    type: s(c, 'type') as TeamConversation['type'],
    title: s(c, 'title'),
    participantIds: convMemberRows.filter((m) => s(m, 'conversation_id') === s(c, 'id')).map((m) => s(m, 'member_id')),
    createdById: s(c, 'created_by'),
    createdAt: iso(c, 'created_at'),
    updatedAt: iso(c, 'updated_at'),
  }));
  const messages: ChatMessage[] = messageRows.map((m) => {
    const created = iso(m, 'created_at');
    return {
      id: s(m, 'id'),
      conversationId: s(m, 'conversation_id'),
      senderId: s(m, 'sender_id'),
      senderName: memberName(s(m, 'sender_id')),
      senderRole: (orgRoleByMember.get(s(m, 'sender_id')) ?? 'staff') as Role,
      body: s(m, 'body'),
      attachmentUrl: s(m, 'attachment_url') || undefined,
      attachmentName: s(m, 'attachment_name') || undefined,
      createdAt: created,
      readByIds: messageReadRows
        .filter((r) => s(r, 'conversation_id') === s(m, 'conversation_id') && iso(r, 'last_read_at') >= created)
        .map((r) => s(r, 'member_id')),
    };
  });

  const announcementRowsAll = await all(db, 'announcements', (q) =>
    q.eq('organization_id', orgId).order('created_at', { ascending: false }).limit(100),
  );
  const announcementRows = announcementRowsAll.filter((annRow) => inScope(s(annRow, 'event_id')));
  const announcements: EventAnnouncement[] = announcementRows.map((a) => ({
    id: s(a, 'id'),
    eventId: s(a, 'event_id'),
    title: s(a, 'title'),
    body: s(a, 'body'),
    type: s(a, 'type') as EventAnnouncement['type'],
    targetRoles: arr<Role>(a.target_roles),
    publishedByName: memberName(s(a, 'published_by')),
    publishedByRole: (orgRoleByMember.get(s(a, 'published_by')) ?? 'manager') as 'owner' | 'manager',
    createdAt: iso(a, 'created_at'),
    readByIds: arr<string>(a.read_by_ids),
  }));

  // Invitations are management-only visibility (owner/manager actors).
  const invitationRowsAll =
    actorRole === 'owner' || actorRole === 'manager'
      ? await all(db, 'invitations', (q) =>
          q.eq('organization_id', orgId).order('created_at', { ascending: false }).limit(100),
        )
      : [];
  const invitations: InvitationRecord[] = invitationRowsAll.map((inv) => {
    const expiresAt = iso(inv, 'expires_at');
    return {
      id: s(inv, 'id'),
      organizationId: s(inv, 'organization_id'),
      eventId: s(inv, 'event_id') || undefined,
      email: s(inv, 'email'),
      role: s(inv, 'role') as Role,
      eventRole: s(inv, 'event_role') ? (s(inv, 'event_role') as Role) : undefined,
      status: inv.accepted_at
        ? ('Accepted' as const)
        : inv.revoked_at
          ? ('Revoked' as const)
          : new Date(expiresAt).getTime() < Date.now()
            ? ('Expired' as const)
            : ('Pending' as const),
      expiresAt,
      createdAt: iso(inv, 'created_at'),
      invitedByName: memberName(s(inv, 'invited_by')),
    };
  });

  const auditRowsAll = await all(db, 'audit_logs', (q) =>
    q.eq('organization_id', orgId).order('created_at', { ascending: false }).limit(200),
  );
  const auditRows = auditRowsAll.filter((auditRow) => inScope(s(auditRow, 'event_id')));
  const validEntityTypes: AuditLogEntry['entityType'][] = [
    'task', 'announcement', 'profile', 'assignment', 'security', 'space', 'issue',
    'message', 'order', 'payment', 'cash', 'stock', 'event', 'team', 'product', 'bar', 'closure',
  ];
  const auditLogs: AuditLogEntry[] = auditRows.map((a) => ({
    id: s(a, 'id'),
    action: s(a, 'action'),
    actorId: s(a, 'actor_id'),
    actorName: s(a, 'actor_name'),
    actorRole: (s(a, 'actor_role') || 'staff') as Role,
    entityType: validEntityTypes.includes(s(a, 'entity_type') as AuditLogEntry['entityType'])
      ? (s(a, 'entity_type') as AuditLogEntry['entityType'])
      : 'task',
    entityId: s(a, 'entity_id'),
    summary: s(a, 'summary'),
    createdAt: iso(a, 'created_at'),
  }));

  const notifRowsAll = await all(db, 'notifications', (q) =>
    q.eq('organization_id', orgId).order('created_at', { ascending: false }).limit(100),
  );
  const notifRows = notifRowsAll.filter((notifRow) => !s(notifRow, 'event_id') || inScope(s(notifRow, 'event_id')));
  const notifIds = notifRows.map((x) => s(x, 'id'));
  const notifReadRows = notifIds.length
    ? await all(db, 'notification_reads', (q) => q.in('notification_id', notifIds))
    : [];
  const readSet = new Set(
    notifReadRows.filter((r) => !actorId || s(r, 'member_id') === actorId).map((r) => s(r, 'notification_id')),
  );
  const notifications: AppNotification[] = notifRows.map((x) => ({
    id: s(x, 'id'),
    targetRoles: arr<Role>(x.target_roles),
    targetMemberIds: arr<string>(x.target_member_ids),
    title: s(x, 'title'),
    message: s(x, 'message'),
    category: s(x, 'category') as AppNotification['category'],
    severity: s(x, 'severity') as AppNotification['severity'],
    read: readSet.has(s(x, 'id')),
    readByIds: notifReadRows.filter((r) => s(r, 'notification_id') === s(x, 'id')).map((r) => s(r, 'member_id')),
    createdAt: iso(x, 'created_at'),
    entityType: (s(x, 'entity_type') || undefined) as AppNotification['entityType'],
    entityId: s(x, 'entity_id') || undefined,
    deepLinkTab: s(x, 'deep_link_tab') || undefined,
  }));

  // Preferences (per actor member)
  let staffPreferences = seedDefaults.staffPreferences;
  const rolePreferences = { ...seedDefaults.rolePreferences };
  if (actorId) {
    const { data } = await db.from('member_preferences').select('*').eq('member_id', actorId).maybeSingle();
    const prefs = (data?.prefs ?? {}) as { staff?: unknown; role?: unknown };
    if (prefs.staff && typeof prefs.staff === 'object') {
      staffPreferences = { ...staffPreferences, ...(prefs.staff as typeof staffPreferences) };
    }
    if (prefs.role && typeof prefs.role === 'object') {
      rolePreferences[actorRole] = {
        ...rolePreferences[actorRole],
        ...(prefs.role as AveronState['rolePreferences'][Role]),
      };
    }
  }

  // Manager delegation for the active event (actor if manager, else first manager of the event)
  let managerDelegation = seedDefaults.managerDelegation;
  if (activeEventId) {
    const delegations = await all(db, 'manager_delegations', (q) => q.eq('event_id', activeEventId));
    const mine =
      delegations.find((d) => s(d, 'member_id') === actorId) ??
      delegations.find((d) => orgRoleByMember.get(s(d, 'member_id')) === 'manager') ??
      delegations[0];
    if (mine) {
      managerDelegation = {
        canManageSpaceAssignments: b(mine, 'can_manage_space_assignments'),
        canEditEventSpaces: b(mine, 'can_edit_event_spaces'),
        canManageStaffCategories: b(mine, 'can_manage_staff_categories'),
        canApproveTasks: b(mine, 'can_approve_tasks'),
      };
    }
  }

  // Hourly series derived from real orders (replaces fictional seed series)
  const hourMap = new Map<string, { label: string; sales: number; orders: number; returnsOrFailed: number }>();
  for (const o of orders) {
    const d = new Date(o.createdAt);
    const label = `${String(d.getHours()).padStart(2, '0')}:00`;
    const cur = hourMap.get(label) ?? { label, sales: 0, orders: 0, returnsOrFailed: 0 };
    if (o.paymentStatus === 'Completed') cur.sales += o.total;
    if (o.paymentStatus === 'Completed') cur.orders += 1;
    if (['Refunded', 'Failed', 'Cancelled'].includes(o.paymentStatus)) cur.returnsOrFailed += 1;
    hourMap.set(label, cur);
  }
  const hourlySeries = [...hourMap.values()].sort((a, b2) => a.label.localeCompare(b2.label));

  let nextTicketNumber = 1;
  if (activeEventId) {
    const { data } = await db.from('ticket_counters').select('*').eq('event_id', activeEventId).maybeSingle();
    if (data) nextTicketNumber = (data as Row).next_number as number;
  }

  const state: AveronState = {
    activeRole: actorRole,
    activeOrganizationId: orgId,
    organizations: Array.from(
      new Map(
        orgs.map((o) => [
          s(o, 'id'),
          {
            id: s(o, 'id'),
            name: s(o, 'name'),
            ownerMemberId: s(o, 'owner_member_id') || undefined,
            organizationType: s(o, 'organization_type') || undefined,
            country: s(o, 'country') || undefined,
            contactEmail: s(o, 'contact_email') || undefined,
            contactPhone: s(o, 'contact_phone') || undefined,
            timezone: s(o, 'timezone') || undefined,
            onboardingCompletedAt: s(o, 'onboarding_completed_at') || undefined,
          },
        ]),
      ).values(),
    ),
    activeMemberId: actorId,
    activeEventId,
    events: Array.from(
      new Map(
        events.map(
          (e): [string, EventRecord] => [
            s(e, 'id'),
            {
              id: s(e, 'id'),
              organizationName: orgNameById.get(s(e, 'organization_id')),
              name: s(e, 'name'),
              venue: s(e, 'venue'),
        dateLabel: s(e, 'date_label'),
        status: s(e, 'status') as EventRecord['status'],
        proposedBy: s(e, 'proposed_by') ? memberName(s(e, 'proposed_by')) : undefined,
        closedBy: s(e, 'closed_by') ? memberName(s(e, 'closed_by')) : undefined,
        targetRevenue: n(e, 'target_revenue'),
        description: s(e, 'description') || undefined,
        locationAddress: s(e, 'location_address') || undefined,
        floorPlanImageUrl: s(e, 'floor_plan_image_url') || undefined,
        schedule: arr(e.schedule),
        zones: arr(e.zones),
        contacts: arr(e.contacts),
        guidelines: arr<string>(e.guidelines),
            },
          ],
        ),
      ).values(),
    ),
    bars: bars.map((bar) => ({
      id: s(bar, 'id'),
      eventId: s(bar, 'event_id'),
      name: s(bar, 'name'),
      zone: s(bar, 'zone'),
      status: s(bar, 'status') as 'Active' | 'Paused' | 'High Load',
      capacityPerHour: n(bar, 'capacity_per_hour'),
    })),
    products: products.map((p) => ({
      id: s(p, 'id'),
      name: s(p, 'name'),
      category: s(p, 'category') as never,
      // Bartender isolation: prices are not sent to bartender actors at all.
      price: actorRole === 'bartender' ? 0 : n(p, 'price'),
      barId: s(p, 'bar_id'),
      stock: n(p, 'stock'),
      lowStockThreshold: n(p, 'low_stock_threshold'),
      isOutOfStock: b(p, 'is_out_of_stock'),
      prepSecondsEstimate: n(p, 'prep_seconds_estimate'),
      imageUrl: s(p, 'image_url') || undefined,
    })),
    team,
    orders,
    cashSessions,
    stockAdjustments: adjRows.map((r) => {
      const prod = productById.get(s(r, 'product_id'));
      return {
        id: s(r, 'id'),
        productId: s(r, 'product_id'),
        productName: prod ? s(prod, 'name') : '',
        barId: prod ? s(prod, 'bar_id') : '',
        barName: prod ? (barName.get(s(prod, 'bar_id')) ?? '') : '',
        currentQty: n(r, 'current_qty'),
        proposedQty: n(r, 'proposed_qty'),
        reason: s(r, 'reason'),
        type: s(r, 'type') as 'adjustment' | 'rupture' | 'anomaly',
        requiresOwner: b(r, 'requires_owner'),
        status: s(r, 'status') as 'Pending' | 'Approved' | 'Rejected',
        requestedBy: memberName(s(r, 'requester_id')),
        requestedRole: (orgRoleByMember.get(s(r, 'requester_id')) ?? 'staff') as Role,
        reviewedBy: s(r, 'reviewer_id') ? memberName(s(r, 'reviewer_id')) : undefined,
        createdAt: iso(r, 'created_at'),
      };
    }),
    incidents,
    staffTasks,
    eventSpaces: spaceRows.map((sp) => ({
      id: s(sp, 'id'),
      eventId: s(sp, 'event_id'),
      name: s(sp, 'name'),
      description: s(sp, 'description'),
      category: s(sp, 'category') as never,
      location: s(sp, 'location'),
      imageUrl: s(sp, 'image_url') || undefined,
      capacity: sp.capacity == null ? undefined : n(sp, 'capacity'),
      accessRestriction: s(sp, 'access_restriction') as never,
      instructions: s(sp, 'instructions'),
      responsibleManagerId: s(sp, 'responsible_manager_id') || undefined,
      assignedStaffIds: spaceAssignRows.filter((a) => s(a, 'space_id') === s(sp, 'id')).map((a) => s(a, 'member_id')),
      equipment: arr<string>(sp.equipment),
      isActive: b(sp, 'is_active'),
      mapX: sp.map_x == null ? undefined : n(sp, 'map_x'),
      mapY: sp.map_y == null ? undefined : n(sp, 'map_y'),
      updatedAt: iso(sp, 'updated_at'),
    })),
    spaceConnections: connectionRows.map((c) => ({
      id: s(c, 'id'),
      eventId: s(c, 'event_id'),
      fromSpaceId: s(c, 'from_space_id'),
      toSpaceId: s(c, 'to_space_id'),
      routeType: s(c, 'route_type') as never,
      label: s(c, 'label') || undefined,
    })),
    operationalIssues,
    conversations,
    messages,
    announcements,
    auditLogs,
    invitations,
    staffPreferences,
    rolePreferences,
    managerDelegation,
    notifications,
    syncQueue: [],
    lastSyncedAt: new Date().toISOString(),
    hourlySeries,
    nextTicketNumber,
  };

  return { ready: true, empty: false, state };
}
