'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  AnnouncementType,
  AveronState,
  CashRegisterSession,
  ConversationType,
  DeepLinkTarget,
  DutyStatus,
  EventSpace,
  IncidentReport,
  IssueCategory,
  IssueStatus,
  ManagerDelegatedPermissions,
  OrderTransaction,
  PaymentMethod,
  PaymentStatus,
  Product,
  Role,
  RolePreferences,
  SpaceConnection,
  SpaceRouteType,
  StaffAssignmentCategory,
  StaffPreferences,
  StaffTask,
  SyncOperation,
  TaskCategory,
  TaskStatus,
  TeamMember,
} from '@/types/averon';
import { createInitialAveronState } from '@/lib/seed-data';
import { persistLocale, resolveInitialLocale, type Locale } from '@/lib/i18n';
import { clearLocalData, loadCache, loadOutbox, saveCache, saveOutbox, setOfflineScope, type OutboxRecord } from '@/lib/offline-sync';
import { createClient as createBrowserSupabaseClient } from '@/lib/supabase/client';
import { canStaffModifyTask, hasPermission } from '@/lib/rbac';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

export interface CreateOrderInput {
  items: OrderTransaction['items'];
  barId: string;
  paymentMethod: PaymentMethod;
  discountAmount: number;
  discountReason?: string;
  omReference?: string;
  /** @deprecated kept for UI compat; Orange Money now stays Pending until confirmed with a reference. */
  simulateFailure?: boolean;
  simulatePending?: boolean;
}

export interface BootstrapOrganizationInput {
  organizationName: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone?: string;
  eventName?: string;
  venue?: string;
  dateLabel?: string;
  targetRevenue?: number;
  organizationType?: string;
  country?: string;
  contactEmail?: string;
  contactPhone?: string;
}

interface AveronContextValue {
  state: AveronState;
  hydrated: boolean;
  backendReady: boolean;
  backendEmpty: boolean;
  isOnline: boolean;
  effectiveOnline: boolean;
  isSyncing: boolean;
  simulateOffline: boolean;
  setSimulateOffline: (v: boolean) => void;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  syncNow: () => void;
  resetDemoData: () => void;
  bootstrapOrganization: (input: BootstrapOrganizationInput) => Promise<boolean>;
  sessionUser: { id: string; email: string | null } | null;
  signOut: (options?: { preserveOutbox?: boolean }) => void;
  backendError: string | null;
  transferOwnership: (organizationId: string, targetMemberId: string) => void;
  createInvitation: (input: { email: string; role: Role; eventId?: string; eventRole?: Role }) => void;
  revokeInvitation: (invitationId: string) => void;
  resendInvitation: (invitationId: string) => void;
  updateOrganization: (input: {
    organizationId?: string;
    name?: string;
    organizationType?: string;
    country?: string;
    contactEmail?: string;
    contactPhone?: string;
    timezone?: string;
  }) => void;
  updateOnboardingStatus: (status: 'pending' | 'in_progress' | 'completed') => void;

  setActiveRole: (role: Role) => void;
  setActiveMemberId: (memberId: string) => void;
  setActiveOrganizationId: (organizationId: string) => void;
  setActiveEventId: (eventId: string) => void;

  createOrder: (input: CreateOrderInput) => OrderTransaction;
  retryOrderPayment: (orderId: string, method: PaymentMethod, reference?: string) => void;
  confirmOrderPayment: (orderId: string, method: PaymentMethod, reference?: string) => void;
  requestOrderRefund: (orderId: string, reason?: string) => void;
  authorizeOrderRefund: (orderId: string, authorizerName?: string) => void;
  cancelOrder: (orderId: string, reason?: string) => void;
  validateTicketPickup: (orderId: string) => void;

  openCashSession: (initialFloat: number) => void;
  recordCashMovement: (type: 'in' | 'out', amount: number, reason: string, authorizedBy: string) => void;
  closeCashSession: (countedCash: number, notes: string) => void;

  acceptOrder: (orderId: string) => void;
  startOrderPrep: (orderId: string) => void;
  markOrderReady: (orderId: string) => void;
  reportProductStock: (
    productId: string,
    proposedQty: number,
    reason: string,
    type: 'adjustment' | 'rupture' | 'anomaly',
  ) => void;

  reviewStockAdjustment: (adjustmentId: string, decision: 'Approved' | 'Rejected') => void;
  createIncident: (title: string, severity: 'Low' | 'Medium' | 'High', barId: string | undefined, notes: string) => void;
  resolveIncident: (incidentId: string) => void;
  proposeEventClosure: (eventId: string) => void;
  confirmEventClosure: (eventId: string) => void;
  activateEvent: (eventId: string) => void;

  addTeamMember: (name: string, email: string, role: Role, barId?: string) => void;
  updateTeamMemberRole: (memberId: string, role: Role, barId?: string) => void;
  removeTeamMember: (memberId: string) => void;
  addBarStation: (name: string, zone: string, capacityPerHour: number) => void;
  upsertProduct: (product: Omit<Product, 'id'> & { id?: string }) => void;
  createEvent: (name: string, venue: string, dateLabel: string, targetRevenue: number) => void;
  createOrganization: (name: string) => void;

  setDutyStatus: (status: DutyStatus) => void;
  updateStaffTaskStatus: (taskId: string, status: TaskStatus) => void;
  submitTaskReport: (taskId: string, type: 'problem' | 'assistance', message: string) => void;
  markAnnouncementRead: (announcementId: string) => void;
  markAllAnnouncementsRead: () => void;
  updateStaffProfile: (updates: { name?: string; phone?: string; avatarUrl?: string | null }) => void;
  updateStaffPreferences: (prefs: Partial<StaffPreferences>) => void;

  createStaffTask: (input: {
    title: string;
    description: string;
    category: TaskCategory;
    priority: StaffTask['priority'];
    assignedToIds: string[];
    startDate?: string;
    deadline: string;
    instructions?: string;
    location?: string;
    spaceId?: string;
    attachmentUrl?: string;
    requiresApproval?: boolean;
  }) => boolean;
  updateStaffTask: (taskId: string, updates: Partial<StaffTask>) => boolean;
  addTaskComment: (taskId: string, body: string) => void;
  deleteStaffTask: (taskId: string) => boolean;
  reviewStaffTaskApproval: (taskId: string, decision: 'Approved' | 'Changes Requested') => boolean;
  publishAnnouncement: (title: string, body: string, type: AnnouncementType, targetRoles?: Role[]) => boolean;
  updateStaffAssignments: (memberId: string, categories: StaffAssignmentCategory[]) => boolean;

  upsertEventSpace: (space: Omit<EventSpace, 'id' | 'eventId' | 'updatedAt'> & { id?: string }) => boolean;
  deleteEventSpace: (spaceId: string) => boolean;
  setEventFloorPlan: (imageUrl: string | undefined) => boolean;
  updateSpacePosition: (spaceId: string, mapX: number, mapY: number) => boolean;
  addSpaceConnection: (fromSpaceId: string, toSpaceId: string, routeType: SpaceRouteType, label?: string) => boolean;
  deleteSpaceConnection: (connectionId: string) => boolean;
  assignStaffToSpace: (spaceId: string, staffIds: string[], responsibleManagerId?: string) => boolean;
  updateManagerDelegation: (updates: Partial<ManagerDelegatedPermissions>) => boolean;

  createOperationalIssue: (input: {
    title: string;
    description: string;
    category: IssueCategory;
    priority: StaffTask['priority'];
    spaceId?: string;
    location?: string;
    linkedTaskId?: string;
  }) => void;
  assignIssue: (issueId: string, memberId: string) => boolean;
  updateIssueStatus: (issueId: string, status: IssueStatus) => boolean;
  addIssueComment: (issueId: string, body: string) => void;

  createConversation: (type: ConversationType, title: string, participantIds: string[]) => string | null;
  sendMessage: (conversationId: string, body: string, attachmentUrl?: string, attachmentName?: string) => void;
  markConversationRead: (conversationId: string) => void;

  updateMemberProfile: (updates: { name?: string; phone?: string; avatarUrl?: string | null }) => void;
  updateRolePreferences: (role: Role, prefs: Partial<RolePreferences>) => void;
  locale: Locale;

  pendingDeepLink: DeepLinkTarget | null;
  clearDeepLink: () => void;
  triggerDeepLink: (target: Omit<DeepLinkTarget, 'nonce'>) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: (role: Role) => void;
}

const AveronContext = createContext<AveronContextValue | null>(null);
const CHANNEL_NAME = 'averon_realtime_sync_v2';
const ACTOR_KEY = 'averon_actor_v1';
const ORG_KEY = 'averon_org_v1';
const EVENT_KEY = 'averon_event_v1';

const subscribeOnline = (callback: () => void) => {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
};
const getOnlineSnapshot = () => (typeof navigator !== 'undefined' ? navigator.onLine : true);
const getServerOnlineSnapshot = () => true;

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
const toSyncQueue = (ops: OutboxRecord[]): SyncOperation[] =>
  ops.map((o) => ({ id: o.id, action: o.type, entity: 'operation', summary: o.summary, createdAt: o.createdAt, status: 'queued' as const }));

export function AveronProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AveronState>(() => createInitialAveronState());
  const stateRef = useRef<AveronState>(state);
  const [hydrated, setHydrated] = useState(false);
  const [backendReady, setBackendReady] = useState(false);
  const [backendEmpty, setBackendEmpty] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [simulateOffline, setSimulateOfflineState] = useState(false);
  const simulateOfflineRef = useRef(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pendingDeepLink, setPendingDeepLink] = useState<DeepLinkTarget | null>(null);
  const [locale, setLocale] = useState<Locale>(() => resolveInitialLocale());
  const [sessionUser, setSessionUser] = useState<{ id: string; email: string | null } | null>(null);
  const sessionUserRef = useRef<{ id: string; email: string | null } | null>(null);
  const browserSupabaseRef = useRef<ReturnType<typeof createBrowserSupabaseClient> | null>(null);
  const getBrowserSupabase = useCallback(() => {
    if (!browserSupabaseRef.current) browserSupabaseRef.current = createBrowserSupabaseClient();
    return browserSupabaseRef.current;
  }, []);

  const browserOnline = useSyncExternalStore(subscribeOnline, getOnlineSnapshot, getServerOnlineSnapshot);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const outboxRef = useRef<OutboxRecord[]>([]);
  const flushRef = useRef<Promise<Map<string, { ok: boolean; error?: string; result?: unknown }>> | null>(null);
  const tempConvRef = useRef(new Map<string, { title: string; eventId: string }>());
  const effectiveOnline = browserOnline && !simulateOffline;

  const setStateBoth = useCallback((next: AveronState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const broadcast = useCallback((s: AveronState) => {
    try {
      channelRef.current?.postMessage({ state: s });
    } catch {
      // ignore
    }
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = newId();
    setToasts((prev) => [...prev.slice(-5), { ...toast, id }]);
  }, []);
  const dismissToast = useCallback((id: string) => setToasts((p) => p.filter((t) => t.id !== id)), []);
  const toastError = useCallback((description: string) => pushToast({ title: 'Error', description, tone: 'error' }), [pushToast]);

  useEffect(() => {
    persistLocale(locale);
    if (typeof document !== 'undefined') document.documentElement.lang = locale;
  }, [locale]);

  const getActorMember = useCallback((st: AveronState = stateRef.current): TeamMember | undefined => {
    if (st.activeMemberId) {
      const m = st.team.find((t) => t.id === st.activeMemberId);
      if (m) return m;
    }
    return st.team.find((t) => t.role === st.activeRole) ?? st.team[0];
  }, []);

  const currentActorId = useCallback((): string | null => {
    if (typeof window !== 'undefined') {
      const stored = window.localStorage.getItem(ACTOR_KEY);
      if (stored && stateRef.current.team.some((t) => t.id === stored)) return stored;
    }
    return getActorMember()?.id ?? null;
  }, [getActorMember]);

  const applyLocal = useCallback(
    (updater: (prev: AveronState) => AveronState) => {
      const next = { ...updater(stateRef.current), syncQueue: toSyncQueue(outboxRef.current) };
      setStateBoth(next);
      broadcast(next);
      return next;
    },
    [broadcast, setStateBoth],
  );

  // Blank (non-demo) state for a freshly signed-in user with no scoped cache yet:
  // never let seed demo data pose as this user's workspace.
  const blankState = useCallback((activeMemberId?: string): AveronState => {
    const seed = createInitialAveronState();
    return {
      ...seed,
      activeMemberId,
      activeOrganizationId: '',
      organizations: [],
      invitations: [],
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
      syncQueue: toSyncQueue(outboxRef.current),
      hourlySeries: [],
      nextTicketNumber: 1,
    };
  }, []);

  // Session expired/invalid while working: preserve the scoped outbox (POS ops
  // queued offline must survive re-login) and land back on login via replace().
  const handleSessionExpired = useCallback(() => {
    if (typeof window === 'undefined') return;
    const next = window.location.pathname.startsWith('/app') ? window.location.pathname : '/app';
    void (async () => {
      try {
        await getBrowserSupabase().auth.signOut({ scope: 'local' });
      } catch {
        // token already invalid — local cleanup below is what matters
      }
      sessionUserRef.current = null;
      setSessionUser(null);
      setBackendError(null);
      window.location.replace(`/login?next=${encodeURIComponent(next)}`);
    })();
  }, [getBrowserSupabase]);

  const fetchSnapshot = useCallback(
    async (overrides?: { actorId?: string | null; organizationId?: string | null; eventId?: string | null }): Promise<boolean> => {
      try {
        const params = new URLSearchParams();
        // P1: with a verified session the server derives the actor — never send a client-claimed actorId.
        // Legacy demo ids in localStorage (e.g. seed-era 'usr-owner') are not UUIDs and
        // would 400 the route — only forward values that are real UUIDs.
        const pickUuid = (...vals: unknown[]): string | null => {
          for (const v of vals) {
            if (typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) return v;
          }
          return null;
        };
        const stored = (key: string) =>
          typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
        const actorId = sessionUserRef.current
          ? null
          : pickUuid(overrides?.actorId, stored(ACTOR_KEY), stateRef.current.activeMemberId, currentActorId());
        const orgId = pickUuid(overrides?.organizationId, stored(ORG_KEY), stateRef.current.activeOrganizationId);
        const eventId = pickUuid(overrides?.eventId, stored(EVENT_KEY), stateRef.current.activeEventId);
        if (actorId) params.set('actorId', actorId);
        if (orgId) params.set('organizationId', orgId);
        if (eventId) params.set('eventId', eventId);
        const res = await fetch(`/api/state?${params.toString()}`, { cache: 'no-store' });
        if (!res.ok) {
          setBackendReady(false);
          if (res.status === 401 && sessionUserRef.current) {
            setBackendError('Your session has expired. Please sign in again — queued operations are kept on this device.');
            handleSessionExpired();
          } else if (sessionUserRef.current) {
            // P0: in session mode a failing backend is a hard error screen, never silent demo data.
            setBackendError('Backend unavailable. Check your connection and retry — your signed-in data is not being shown from a local copy.');
          }
          return false;
        }
        const payload = (await res.json()) as { ready?: boolean; empty?: boolean; state?: AveronState };
        if (!payload.ready || !payload.state) {
          setBackendReady(false);
          if (sessionUserRef.current) {
            setBackendError('Backend unavailable. Check your connection and retry — your signed-in data is not being shown from a local copy.');
          }
          return false;
        }
        setBackendError(null);
        setBackendReady(true);
        setBackendEmpty(Boolean(payload.empty));
        const serverState = payload.state;
        const local = stateRef.current;
        const merged: AveronState = {
          ...serverState,
          activeEventId: serverState.events.some((e) => e.id === local.activeEventId)
            ? local.activeEventId
            : serverState.activeEventId,
          syncQueue: toSyncQueue(outboxRef.current),
          lastSyncedAt: outboxRef.current.length ? local.lastSyncedAt : serverState.lastSyncedAt,
        };
        setStateBoth(merged);
        broadcast(merged);
        if (typeof window !== 'undefined') {
          if (merged.activeMemberId) window.localStorage.setItem(ACTOR_KEY, merged.activeMemberId);
          if (merged.activeOrganizationId) window.localStorage.setItem(ORG_KEY, merged.activeOrganizationId);
          if (merged.activeEventId) window.localStorage.setItem(EVENT_KEY, merged.activeEventId);
        }
        return true;
      } catch {
        setBackendReady(false);
        return false;
      }
    },
    [broadcast, currentActorId, handleSessionExpired, setStateBoth],
  );

  const flushOutbox = useCallback(async (): Promise<Map<string, { ok: boolean; error?: string; result?: unknown }>> => {
    if (flushRef.current) return flushRef.current;
    const run = async () => {
      const results = new Map<string, { ok: boolean; error?: string; result?: unknown }>();
      if (simulateOfflineRef.current || outboxRef.current.length === 0) return results;
      setIsSyncing(true);
      try {
        const batch = outboxRef.current.slice(0, 50);
        const res = await fetch('/api/ops', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ops: batch.map(({ id, type, actorId, payload }) => ({ id, type, actorId, payload })) }),
        });
        if (!res.ok) {
          if (res.status === 401) {
            // Session expired mid-work: preserve the scoped outbox, return to login.
            setBackendError('Your session has expired. Please sign in again — queued operations are kept on this device.');
            handleSessionExpired();
          }
          if (res.status === 503) setBackendReady(false);
          return results; // keep queued (offline / backend not migrated yet)
        }
        const data = (await res.json()) as { results?: { id: string; ok: boolean; error?: string; result?: unknown }[] };
        const done = new Set<string>();
        for (const r of data.results ?? []) {
          results.set(r.id, r);
          done.add(r.id);
          if (!r.ok) toastError(r.error ?? 'Operation rejected by server');
        }
        outboxRef.current = outboxRef.current.filter((o) => !done.has(o.id));
        await saveOutbox(outboxRef.current);
        setStateBoth({
          ...stateRef.current,
          syncQueue: toSyncQueue(outboxRef.current),
          lastSyncedAt: new Date().toISOString(),
        });
        if (results.size > 0) await fetchSnapshot();
        return results;
      } catch {
        return results; // network error: ops stay queued for retry
      } finally {
        setIsSyncing(false);
        flushRef.current = null;
      }
    };
    flushRef.current = run();
    return flushRef.current;
  }, [fetchSnapshot, handleSessionExpired, setStateBoth, toastError]);

  const enqueueOp = useCallback(
    (type: string, payload: Record<string, unknown>, summary: string, actorId?: string | null): string => {
      const id = newId();
      const rec: OutboxRecord = {
        id,
        type,
        actorId: actorId === undefined ? currentActorId() : actorId,
        payload,
        summary,
        createdAt: new Date().toISOString(),
      };
      outboxRef.current = [...outboxRef.current, rec];
      void saveOutbox(outboxRef.current);
      setStateBoth({ ...stateRef.current, syncQueue: toSyncQueue(outboxRef.current) });
      void flushOutbox();
      return id;
    },
    [currentActorId, flushOutbox, setStateBoth],
  );

  const dispatch = useCallback(
    (
      type: string,
      payload: Record<string, unknown>,
      summary: string,
      optimistic?: (prev: AveronState) => AveronState,
      actorId?: string | null,
      forcedId?: string,
    ): string => {
      const opId = forcedId ?? newId();
      const rec: OutboxRecord = {
        id: opId,
        type,
        actorId: actorId === undefined ? currentActorId() : actorId,
        payload,
        summary,
        createdAt: new Date().toISOString(),
      };
      outboxRef.current = [...outboxRef.current, rec];
      void saveOutbox(outboxRef.current);
      const base = optimistic ? optimistic(stateRef.current) : stateRef.current;
      const next = { ...base, syncQueue: toSyncQueue(outboxRef.current) };
      setStateBoth(next);
      broadcast(next);
      void flushOutbox();
      return opId;
    },
    [broadcast, currentActorId, flushOutbox, setStateBoth],
  );

  const resolveOrderId = useCallback(
    async (ref: string): Promise<string> => {
      const find = () =>
        stateRef.current.orders.find((o) => o.id === ref || o.clientOpId === ref) ??
        stateRef.current.orders.find((o) => o.id === `tmp-${ref}`);
      let found = find();
      if (found && !found.id.startsWith('tmp-')) return found.id;
      await flushOutbox();
      await fetchSnapshot();
      found = find();
      return found?.id ?? ref;
    },
    [fetchSnapshot, flushOutbox],
  );

  const resolveSessionId = useCallback(
    async (ref: string): Promise<string> => {
      if (!ref.startsWith('tmp-')) return ref;
      await flushOutbox();
      await fetchSnapshot();
      const actor = getActorMember();
      const open = stateRef.current.cashSessions.find((s2) => s2.status === 'open' && (!actor || s2.cashierId === actor.id));
      return open?.id ?? ref;
    },
    [fetchSnapshot, flushOutbox, getActorMember],
  );

  const resolveConversationId = useCallback(
    async (ref: string): Promise<string> => {
      if (!ref.startsWith('tmp-')) return ref;
      await flushOutbox();
      await fetchSnapshot();
      const meta = tempConvRef.current.get(ref);
      if (!meta) return ref;
      const found = [...stateRef.current.conversations]
        .filter((c) => c.title === meta.title && c.eventId === meta.eventId)
        .sort((a2, b2) => b2.createdAt.localeCompare(a2.createdAt))[0];
      return found?.id ?? ref;
    },
    [fetchSnapshot, flushOutbox],
  );

  // ----- hydration + polling -----
  useEffect(() => {
    let alive = true;
    (async () => {
      const cached = await loadCache();
      const outbox = await loadOutbox();
      if (!alive) return;
      outboxRef.current = outbox;
      if (cached) {
        const withQueue = { ...cached, syncQueue: toSyncQueue(outbox) };
        setStateBoth(withQueue);
        const lang = withQueue.rolePreferences[withQueue.activeRole]?.language;
        if (lang === 'en' || lang === 'fr') setLocale(lang);
      }
      await fetchSnapshot();
      if (alive) setHydrated(true);
      void flushOutbox();
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // P1 session tracking: scope offline stores per auth user, reload scoped data on change.
  useEffect(() => {
    let sb: ReturnType<typeof createBrowserSupabaseClient>;
    try {
      sb = getBrowserSupabase();
    } catch {
      return;
    }
    let cancelled = false;
    const applyUser = (user: { id: string; email?: string | null } | null) => {
      const hadSession = Boolean(sessionUserRef.current);
      const next = user ? { id: user.id, email: user.email ?? null } : null;
      sessionUserRef.current = next;
      setSessionUser(next);
      setOfflineScope(next?.id ?? 'demo');
      void (async () => {
        const [cached, outbox] = await Promise.all([loadCache(), loadOutbox()]);
        if (cancelled) return;
        outboxRef.current = outbox;
        if (cached) {
          setStateBoth({ ...cached, syncQueue: toSyncQueue(outbox) });
        } else if (next) {
          // New signed-in user with no scoped cache: blank workspace, never demo seed.
          setStateBoth(blankState(next.id));
        }
        void fetchSnapshot();
      })();
      // External sign-out (another tab / admin revoke) while on a private page:
      // leave immediately instead of lingering on restored UI state.
      if (!next && hadSession && typeof window !== 'undefined' && window.location.pathname.startsWith('/app')) {
        window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      }
    };
    void sb.auth
      .getSession()
      .then(({ data }) => {
        if (!cancelled) applyUser(data.session?.user ?? null);
      })
      .catch(() => {});
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      applyUser(session?.user ?? null);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [blankState, fetchSnapshot, getBrowserSupabase, setStateBoth]);

  useEffect(() => {
    const onOnline = () => {
      void flushOutbox().then(() => fetchSnapshot());
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') void flushOutbox();
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !simulateOfflineRef.current) {
        void flushOutbox().then(() => fetchSnapshot());
      }
    }, 20000);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(timer);
    };
  }, [fetchSnapshot, flushOutbox]);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(CHANNEL_NAME);
    channelRef.current = ch;
    ch.onmessage = (e: MessageEvent<{ state?: AveronState }>) => {
      const incoming = e.data?.state;
      if (incoming) setStateBoth({ ...incoming, syncQueue: toSyncQueue(outboxRef.current) });
    };
    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, [setStateBoth]);

  useEffect(() => {
    if (!hydrated) return;
    const t = window.setTimeout(() => {
      void saveCache(stateRef.current);
    }, 250);
    return () => window.clearTimeout(t);
  }, [state, hydrated]);

  const setSimulateOffline = useCallback(
    (v: boolean) => {
      simulateOfflineRef.current = v;
      setSimulateOfflineState(v);
      if (!v) void flushOutbox().then(() => fetchSnapshot());
    },
    [fetchSnapshot, flushOutbox],
  );

  const syncNow = useCallback(() => {
    void flushOutbox().then(() => fetchSnapshot());
  }, [fetchSnapshot, flushOutbox]);

  const signOut = useCallback(
    (options?: { preserveOutbox?: boolean }) => {
      void (async () => {
        const preserveOutbox = options?.preserveOutbox === true;
        try {
          // Global scope: revokes the refresh token on every device, not just here.
          await getBrowserSupabase().auth.signOut({ scope: 'global' });
        } catch {
          try {
            await getBrowserSupabase().auth.signOut({ scope: 'local' });
          } catch {
            // session may already be gone — continue local cleanup
          }
        }
        if (!preserveOutbox) {
          try {
            await clearLocalData(); // scoped to the outgoing user (still active scope here)
          } catch {
            // ignore storage errors on sign-out
          }
          outboxRef.current = [];
        }
        sessionUserRef.current = null;
        setSessionUser(null);
        setBackendError(null);
        setOfflineScope('demo');
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.removeItem(ACTOR_KEY);
            window.localStorage.removeItem(ORG_KEY);
            window.localStorage.removeItem(EVENT_KEY);
          } catch {
            // ignore
          }
          window.location.replace('/login');
        }
      })();
    },
    [getBrowserSupabase],
  );

  const resetDemoData = useCallback(() => {
    if (backendReady) {
      toastError('Demo reset is disabled when connected to the server.');
      return;
    }
    outboxRef.current = [];
    void clearLocalData().then(() => saveOutbox([]));
    const fresh = createInitialAveronState();
    setStateBoth(fresh);
    broadcast(fresh);
    pushToast({ title: 'Demo reset', description: 'Local demo data restored.', tone: 'info' });
  }, [backendReady, broadcast, pushToast, setStateBoth, toastError]);

  const bootstrapOrganization = useCallback(
    async (input: BootstrapOrganizationInput): Promise<boolean> => {
      const opId = enqueueOp('bootstrapOrganization', { ...input } as unknown as Record<string, unknown>, 'Create organization', null);
      const results = await flushOutbox();
      const result = results.get(opId)?.result as { organizationId?: string; memberId?: string } | undefined;
      if (result?.memberId) {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(ACTOR_KEY, result.memberId);
          if (result.organizationId) window.localStorage.setItem(ORG_KEY, result.organizationId);
        }
        await fetchSnapshot({ actorId: result.memberId, organizationId: result.organizationId ?? null });
        return true;
      }
      await fetchSnapshot();
      return false;
    },
    [enqueueOp, fetchSnapshot, flushOutbox],
  );

  // ----- navigation / actor -----
  const setActiveMemberId = useCallback(
    (memberId: string) => {
      if (sessionUserRef.current) return; // session identity is fixed while signed in (P1)
      if (typeof window !== 'undefined') window.localStorage.setItem(ACTOR_KEY, memberId);
      applyLocal((prev) => {
        const m = prev.team.find((t) => t.id === memberId);
        return { ...prev, activeMemberId: memberId, activeRole: m?.role ?? prev.activeRole };
      });
      void fetchSnapshot({ actorId: memberId });
    },
    [applyLocal, fetchSnapshot],
  );

  const setActiveRole = useCallback(
    (role: Role) => {
      const m = stateRef.current.team.find((t) => t.role === role);
      if (m) {
        setActiveMemberId(m.id);
      } else {
        applyLocal((prev) => ({ ...prev, activeRole: role }));
      }
    },
    [applyLocal, setActiveMemberId],
  );

  const setActiveOrganizationId = useCallback(
    (organizationId: string) => {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(ORG_KEY, organizationId);
        window.localStorage.removeItem(ACTOR_KEY);
        window.localStorage.removeItem(EVENT_KEY);
      }
      applyLocal((prev) => ({ ...prev, activeOrganizationId: organizationId }));
      void fetchSnapshot({ organizationId, actorId: '' });
    },
    [applyLocal, fetchSnapshot],
  );

  const setActiveEventId = useCallback(
    (eventId: string) => {
      if (typeof window !== 'undefined') window.localStorage.setItem(EVENT_KEY, eventId);
      applyLocal((prev) => ({ ...prev, activeEventId: eventId }));
      void fetchSnapshot({ eventId });
    },
    [applyLocal, fetchSnapshot],
  );

  const actorMember = () => getActorMember();

  const findOrderLocal = (ref: string) =>
    stateRef.current.orders.find((o) => o.id === ref || o.clientOpId === ref || o.id === `tmp-${ref}`);

  // ----- cashier / POS -----
  const createOrder = useCallback(
    (input: CreateOrderInput): OrderTransaction => {
      const st = stateRef.current;
      const actor = getActorMember(st);
      const productById = new Map(st.products.map((p) => [p.id, p]));
      const barId = input.barId || (input.items[0] ? productById.get(input.items[0].productId)?.barId : undefined) || '';
      const barName = st.bars.find((b2) => b2.id === barId)?.name ?? '';
      const items = input.items.map((it) => ({
        ...it,
        unitPrice: productById.get(it.productId)?.price ?? it.unitPrice,
      }));
      const subtotal = items.reduce((sum, it) => sum + it.unitPrice * it.qty, 0);
      const discountAmount = Math.min(Math.max(0, input.discountAmount || 0), subtotal);
      const total = subtotal - discountAmount;
      const isCash = input.paymentMethod === 'Cash';
      const paymentStatus: PaymentStatus = isCash ? 'Completed' : 'Pending';
      const session = isCash
        ? st.cashSessions.find((s2) => s2.status === 'open' && s2.eventId === st.activeEventId && (!actor || s2.cashierId === actor.id))
        : undefined;
      let optimisticOrder: OrderTransaction | null = null;
      const opId = newId();

      dispatch(
        'createOrder',
        {
          eventId: st.activeEventId,
          items: items.map((it) => ({ productId: it.productId, qty: it.qty })),
          discountAmount,
          discountReason: input.discountReason,
          paymentMethod: input.paymentMethod,
          omReference: input.omReference,
          cashSessionId: session?.id && !session.id.startsWith('tmp-') ? session.id : undefined,
        },
        `Order at ${barName || 'bar'}`,
        (prev) => {
          optimisticOrder = {
            id: `tmp-${opId}`,
            clientOpId: opId,
            reference: 'TX-pending',
            ticketCode: `#AV-${prev.nextTicketNumber}`,
            eventId: prev.activeEventId,
            barId,
            barName,
            items,
            subtotal,
            discountAmount,
            discountReason: input.discountReason,
            total,
            paymentMethod: input.paymentMethod,
            paymentStatus,
            fulfillmentStatus: 'Pending',
            cashierId: actor?.id ?? '',
            cashierName: actor?.name ?? 'Cashier',
            createdAt: new Date().toISOString(),
            omReference: input.omReference,
            sessionId: session?.id,
            offlineCreated: simulateOfflineRef.current,
          };
          const deduct = isCash;
          return {
            ...prev,
            orders: [optimisticOrder, ...prev.orders],
            nextTicketNumber: prev.nextTicketNumber + 1,
            products: deduct
              ? prev.products.map((p) => {
                  const qty = items.filter((it) => it.productId === p.id).reduce((sum, it) => sum + it.qty, 0);
                  if (!qty) return p;
                  const stock = Math.max(0, p.stock - qty);
                  return { ...p, stock, isOutOfStock: stock === 0 };
                })
              : prev.products,
            cashSessions:
              isCash && session
                ? prev.cashSessions.map((s2) =>
                    s2.id === session.id
                      ? { ...s2, cashSales: s2.cashSales + total, theoreticalBalance: s2.theoreticalBalance + total }
                      : s2,
                  )
                : prev.cashSessions,
          };
        },
        undefined,
        opId,
      );
      return (optimisticOrder ?? stateRef.current.orders.find((o) => o.clientOpId === opId)) as OrderTransaction;
    },
    [dispatch, getActorMember],
  );

  const confirmOrderPayment = useCallback(
    (orderId: string, method: PaymentMethod, reference?: string) => {
      const local = findOrderLocal(orderId);
      applyLocal((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === local?.id ? { ...o, paymentStatus: 'Completed', paymentMethod: method, omReference: reference ?? o.omReference } : o,
        ),
        products: prev.products.map((p) => {
          const qty = (local?.items ?? []).filter((it) => it.productId === p.id).reduce((s2, it) => s2 + it.qty, 0);
          if (!qty || local?.paymentStatus === 'Completed') return p;
          const stock = Math.max(0, p.stock - qty);
          return { ...p, stock, isOutOfStock: stock === 0 };
        }),
      }));
      void (async () => {
        const realId = await resolveOrderId(orderId);
        enqueueOp('confirmPayment', { orderId: realId, method, reference }, 'Confirm payment');
      })();
    },
    [applyLocal, enqueueOp, resolveOrderId],
  );

  const retryOrderPayment = confirmOrderPayment;

  const requestOrderRefund = useCallback(
    (orderId: string, reason?: string) => {
      const local = findOrderLocal(orderId);
      applyLocal((prev) => ({
        ...prev,
        orders: prev.orders.map((o) => (o.id === local?.id ? { ...o, refundRequested: true, refundReason: reason ?? o.refundReason } : o)),
      }));
      void (async () => {
        const realId = await resolveOrderId(orderId);
        enqueueOp('requestRefund', { orderId: realId, reason }, 'Request refund');
      })();
    },
    [applyLocal, enqueueOp, resolveOrderId],
  );

  const authorizeOrderRefund = useCallback(
    (orderId: string, _authorizerName?: string) => {
      const local = findOrderLocal(orderId);
      const actor = getActorMember();
      applyLocal((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === local?.id
            ? {
                ...o,
                paymentStatus: 'Refunded',
                fulfillmentStatus: o.fulfillmentStatus === 'Picked Up' ? o.fulfillmentStatus : 'Cancelled',
                refundAuthorizedBy: actor?.name,
                refundAuthorizedAt: new Date().toISOString(),
              }
            : o,
        ),
        products: prev.products.map((p) => {
          const qty = (local?.items ?? []).filter((it) => it.productId === p.id).reduce((s2, it) => s2 + it.qty, 0);
          if (!qty || local?.paymentStatus !== 'Completed') return p;
          return { ...p, stock: p.stock + qty, isOutOfStock: false };
        }),
      }));
      void (async () => {
        const realId = await resolveOrderId(orderId);
        enqueueOp('authorizeRefund', { orderId: realId }, 'Authorize refund');
      })();
    },
    [applyLocal, enqueueOp, getActorMember, resolveOrderId],
  );

  const cancelOrder = useCallback(
    (orderId: string, reason?: string) => {
      const local = findOrderLocal(orderId);
      applyLocal((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === local?.id ? { ...o, paymentStatus: 'Cancelled', fulfillmentStatus: 'Cancelled' } : o,
        ),
        products: prev.products.map((p) => {
          const qty = (local?.items ?? []).filter((it) => it.productId === p.id).reduce((s2, it) => s2 + it.qty, 0);
          if (!qty || local?.paymentStatus !== 'Completed') return p;
          return { ...p, stock: p.stock + qty, isOutOfStock: false };
        }),
      }));
      void (async () => {
        const realId = await resolveOrderId(orderId);
        enqueueOp('cancelOrder', { orderId: realId, reason }, 'Cancel order');
      })();
    },
    [applyLocal, enqueueOp, resolveOrderId],
  );

  const validateTicketPickup = useCallback(
    (orderId: string) => {
      const local = findOrderLocal(orderId);
      if (local && local.fulfillmentStatus !== 'Ready') {
        toastError('Only Ready orders can be picked up.');
        return;
      }
      applyLocal((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === local?.id ? { ...o, fulfillmentStatus: 'Picked Up', pickedUpAt: new Date().toISOString() } : o,
        ),
      }));
      void (async () => {
        const realId = await resolveOrderId(orderId);
        enqueueOp('ticketPickup', { orderId: realId }, 'Ticket pickup');
      })();
    },
    [applyLocal, enqueueOp, resolveOrderId, toastError],
  );

  // ----- cash register -----
  const openCashSession = useCallback(
    (initialFloat: number) => {
      const st = stateRef.current;
      const actor = getActorMember(st);
      dispatch(
        'openCashSession',
        { eventId: st.activeEventId, initialFloat },
        'Open cash session',
        (prev) => {
          const opIdHolder = prev; // id assigned below via closure trick not needed: use Date-based temp then replaced by snapshot
          void opIdHolder;
          const session: CashRegisterSession = {
            id: `tmp-open-${Date.now()}`,
            cashierId: actor?.id ?? '',
            cashierName: actor?.name ?? 'Cashier',
            eventId: prev.activeEventId,
            status: 'open',
            openedAt: new Date().toISOString(),
            initialFloat,
            cashSales: 0,
            inflows: 0,
            outflows: 0,
            theoreticalBalance: initialFloat,
            movements: [],
          };
          return { ...prev, cashSessions: [session, ...prev.cashSessions] };
        },
      );
    },
    [dispatch, getActorMember],
  );

  const recordCashMovement = useCallback(
    (type: 'in' | 'out', amount: number, reason: string, authorizedBy: string) => {
      if (!(amount > 0)) {
        toastError('Amount must be positive.');
        return;
      }
      const st = stateRef.current;
      const actor = getActorMember(st);
      const session =
        st.cashSessions.find((s2) => s2.status === 'open' && s2.eventId === st.activeEventId && (!actor || s2.cashierId === actor.id)) ??
        st.cashSessions.find((s2) => s2.status === 'open');
      applyLocal((prev) => ({
        ...prev,
        cashSessions: prev.cashSessions.map((s2) =>
          session && s2.id === session.id
            ? {
                ...s2,
                inflows: s2.inflows + (type === 'in' ? amount : 0),
                outflows: s2.outflows + (type === 'out' ? amount : 0),
                theoreticalBalance: s2.theoreticalBalance + (type === 'in' ? amount : -amount),
                movements: [
                  ...s2.movements,
                  {
                    id: `tmp-mv-${Date.now()}`,
                    type,
                    amount,
                    reason,
                    authorizedBy: actor?.name ?? authorizedBy,
                    createdAt: new Date().toISOString(),
                  },
                ],
              }
            : s2,
        ),
      }));
      void (async () => {
        const realSessionId = session ? await resolveSessionId(session.id) : undefined;
        if (!realSessionId) return;
        enqueueOp(
          'recordCashMovement',
          {
            sessionId: realSessionId,
            type,
            amount,
            reason,
            approverId: authorizedBy && /^[0-9a-f-]{36}$/i.test(authorizedBy) ? authorizedBy : undefined,
          },
          type === 'in' ? 'Cash in' : 'Cash out',
        );
      })();
    },
    [applyLocal, enqueueOp, getActorMember, resolveSessionId, toastError],
  );

  const closeCashSession = useCallback(
    (countedCash: number, notes: string) => {
      const st = stateRef.current;
      const actor = getActorMember(st);
      const session =
        st.cashSessions.find((s2) => s2.status === 'open' && s2.eventId === st.activeEventId && (!actor || s2.cashierId === actor.id)) ??
        st.cashSessions.find((s2) => s2.status === 'open');
      applyLocal((prev) => ({
        ...prev,
        cashSessions: prev.cashSessions.map((s2) =>
          session && s2.id === session.id
            ? {
                ...s2,
                status: 'closed' as const,
                closedAt: new Date().toISOString(),
                countedCash,
                variance: countedCash - s2.theoreticalBalance,
                notes: notes || undefined,
              }
            : s2,
        ),
      }));
      void (async () => {
        if (!session) return;
        const realSessionId = await resolveSessionId(session.id);
        enqueueOp('closeCashSession', { sessionId: realSessionId, countedCash, notes }, 'Close cash session');
      })();
    },
    [applyLocal, enqueueOp, getActorMember, resolveSessionId],
  );

  // ----- bartender -----
  const prepAction = useCallback(
    (orderId: string, action: 'accept' | 'prepare' | 'ready') => {
      const local = findOrderLocal(orderId);
      const actor = getActorMember();
      const nextStatus = action === 'accept' ? 'Accepted' : action === 'prepare' ? 'Preparing' : 'Ready';
      applyLocal((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === local?.id
            ? {
                ...o,
                fulfillmentStatus: nextStatus as OrderTransaction['fulfillmentStatus'],
                bartenderId: action === 'accept' ? actor?.id ?? o.bartenderId : o.bartenderId,
                bartenderName: action === 'accept' ? actor?.name ?? o.bartenderName : o.bartenderName,
                acceptedAt: action === 'accept' ? new Date().toISOString() : o.acceptedAt,
                prepStartedAt: action === 'prepare' ? new Date().toISOString() : o.prepStartedAt,
                readyAt: action === 'ready' ? new Date().toISOString() : o.readyAt,
              }
            : o,
        ),
      }));
      void (async () => {
        const realId = await resolveOrderId(orderId);
        enqueueOp('prepTransition', { orderId: realId, action }, `Order ${action}`);
      })();
    },
    [applyLocal, enqueueOp, getActorMember, resolveOrderId],
  );
  const acceptOrder = useCallback((id: string) => prepAction(id, 'accept'), [prepAction]);
  const startOrderPrep = useCallback((id: string) => prepAction(id, 'prepare'), [prepAction]);
  const markOrderReady = useCallback((id: string) => prepAction(id, 'ready'), [prepAction]);

  const reportProductStock = useCallback(
    (productId: string, proposedQty: number, reason: string, type: 'adjustment' | 'rupture' | 'anomaly') => {
      dispatch(
        'reportStock',
        { productId, proposedQty, reason, type },
        `Stock ${type} report`,
        (prev) => {
          const prod = prev.products.find((p) => p.id === productId);
          if (!prod) return prev;
          const requiresOwner = Math.abs(proposedQty - prod.stock) >= 15 || prod.price >= 50000;
          const actor = getActorMember(prev);
          return {
            ...prev,
            products:
              type === 'rupture'
                ? prev.products.map((p) => (p.id === productId ? { ...p, isOutOfStock: true } : p))
                : prev.products,
            stockAdjustments: [
              {
                id: `tmp-adj-${Date.now()}`,
                productId,
                productName: prod.name,
                barId: prod.barId,
                barName: prev.bars.find((b2) => b2.id === prod.barId)?.name ?? '',
                currentQty: prod.stock,
                proposedQty,
                reason,
                type,
                requiresOwner,
                status: 'Pending' as const,
                requestedBy: actor?.name ?? 'Staff',
                requestedRole: actor?.role ?? 'bartender',
                createdAt: new Date().toISOString(),
              },
              ...prev.stockAdjustments,
            ],
          };
        },
      );
    },
    [dispatch, getActorMember],
  );

  const reviewStockAdjustment = useCallback(
    (adjustmentId: string, decision: 'Approved' | 'Rejected') => {
      const local = stateRef.current.stockAdjustments.find((a) => a.id === adjustmentId);
      applyLocal((prev) => ({
        ...prev,
        stockAdjustments: prev.stockAdjustments.map((a) => (a.id === adjustmentId ? { ...a, status: decision } : a)),
        products: prev.products.map((p) => {
          if (!local || p.id !== local.productId) return p;
          if (decision === 'Approved' && local.type !== 'rupture') {
            const stock = Math.max(0, p.stock + (local.proposedQty - local.currentQty));
            return { ...p, stock, isOutOfStock: stock === 0 };
          }
          if (decision === 'Rejected' && local.type === 'rupture') return { ...p, isOutOfStock: false };
          return p;
        }),
      }));
      void (async () => {
        await flushOutbox();
        await fetchSnapshot();
        const real = stateRef.current.stockAdjustments.find((a) => a.id === adjustmentId);
        const targetId = real?.id && !real.id.startsWith('tmp-') ? real.id : adjustmentId;
        // Match a still-pending server request for the same product as a fallback.
        const pending = targetId.startsWith('tmp-')
          ? stateRef.current.stockAdjustments.find((a) => a.productId === local?.productId && a.status === 'Pending')
          : undefined;
        enqueueOp('reviewStockAdjustment', { requestId: pending?.id ?? targetId, decision }, `Stock ${decision.toLowerCase()}`);
      })();
    },
    [applyLocal, enqueueOp, fetchSnapshot, flushOutbox],
  );

  // ----- manager / owner -----
  const createIncident = useCallback(
    (title: string, severity: 'Low' | 'Medium' | 'High', barId: string | undefined, notes: string) => {
      const actor = getActorMember();
      dispatch(
        'createIncident',
        { eventId: stateRef.current.activeEventId, title, severity, barId, notes },
        `Incident: ${title}`,
        (prev) => ({
          ...prev,
          incidents: [
            {
              id: `tmp-inc-${Date.now()}`,
              eventId: prev.activeEventId,
              barId,
              title,
              severity,
              status: 'Open',
              reportedBy: actor?.name ?? 'Manager',
              createdAt: new Date().toISOString(),
              notes,
            } satisfies IncidentReport,
            ...prev.incidents,
          ],
        }),
      );
    },
    [dispatch, getActorMember],
  );

  const resolveIncident = useCallback(
    (incidentId: string) => {
      dispatch('resolveIncident', { incidentId }, 'Resolve incident', (prev) => ({
        ...prev,
        incidents: prev.incidents.map((i) => (i.id === incidentId ? { ...i, status: 'Resolved' as const } : i)),
      }));
    },
    [dispatch],
  );

  const proposeEventClosure = useCallback(
    (eventId: string) => {
      dispatch('proposeClosure', { eventId }, 'Propose closure', (prev) => ({
        ...prev,
        events: prev.events.map((e) => (e.id === eventId ? { ...e, status: 'Closure Proposed' as const } : e)),
      }));
    },
    [dispatch],
  );

  const confirmEventClosure = useCallback(
    (eventId: string) => {
      const ev = stateRef.current.events.find((e) => e.id === eventId);
      if (ev && ev.status !== 'Closure Proposed') {
        toastError('Event must be proposed for closure before confirmation.');
        return;
      }
      dispatch('confirmClosure', { eventId }, 'Confirm closure', (prev) => ({
        ...prev,
        events: prev.events.map((e) => (e.id === eventId ? { ...e, status: 'Closed' as const } : e)),
      }));
    },
    [dispatch, toastError],
  );

  const activateEvent = useCallback(
    (eventId: string) => {
      dispatch('activateEvent', { eventId }, 'Activate event', (prev) => ({
        ...prev,
        events: prev.events.map((e) => (e.id === eventId ? { ...e, status: 'Active' as const } : e)),
      }));
    },
    [dispatch],
  );

  const transferOwnership = useCallback(
    (organizationId: string, targetMemberId: string) => {
      dispatch('transferOwnership', { organizationId, targetMemberId }, 'Transfer ownership', (prev) => {
        const prevOwnerId = prev.organizations.find((o) => o.id === organizationId)?.ownerMemberId;
        return {
          ...prev,
          organizations: prev.organizations.map((o) =>
            o.id === organizationId ? { ...o, ownerMemberId: targetMemberId } : o,
          ),
          team: prev.team.map((m) =>
            m.id === targetMemberId
              ? { ...m, role: 'owner' as TeamMember['role'] }
              : m.id === prevOwnerId
                ? { ...m, role: 'manager' as TeamMember['role'] }
                : m,
          ),
        };
      });
    },
    [dispatch],
  );

  const createInvitation = useCallback(
    (input: { email: string; role: Role; eventId?: string; eventRole?: Role }) => {
      const actor = getActorMember();
      dispatch(
        'createInvitation',
        {
          organizationId: stateRef.current.activeOrganizationId,
          eventId: input.eventId,
          email: input.email,
          role: input.role,
          eventRole: input.eventRole,
          appUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
          lang: locale,
        },
        `Invite ${input.email}`,
        (prev) => ({
          ...prev,
          invitations: [
            {
              id: `tmp-inv-${Date.now()}`,
              organizationId: prev.activeOrganizationId,
              eventId: input.eventId,
              email: input.email.toLowerCase(),
              role: input.role,
              eventRole: input.eventRole,
              status: 'Pending' as const,
              expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
              createdAt: new Date().toISOString(),
              invitedByName: actor?.name,
            },
            ...prev.invitations,
          ],
        }),
      );
    },
    [dispatch, getActorMember, locale],
  );

  const revokeInvitation = useCallback(
    (invitationId: string) => {
      dispatch('revokeInvitation', { invitationId }, 'Revoke invitation', (prev) => ({
        ...prev,
        invitations: prev.invitations.map((inv) =>
          inv.id === invitationId ? { ...inv, status: 'Revoked' as const } : inv,
        ),
      }));
    },
    [dispatch],
  );

  const updateOrganization = useCallback(
    (input: {
      organizationId?: string;
      name?: string;
      organizationType?: string;
      country?: string;
      contactEmail?: string;
      contactPhone?: string;
      timezone?: string;
    }) => {
      const organizationId = input.organizationId ?? stateRef.current.activeOrganizationId;
      dispatch('updateOrganization', { organizationId, ...input }, 'Update organization', (prev) => ({
        ...prev,
        organizations: prev.organizations.map((o) =>
          o.id === organizationId
            ? {
                ...o,
                ...(input.name !== undefined ? { name: input.name } : {}),
                ...(input.organizationType !== undefined ? { organizationType: input.organizationType } : {}),
                ...(input.country !== undefined ? { country: input.country } : {}),
                ...(input.contactEmail !== undefined ? { contactEmail: input.contactEmail } : {}),
                ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone } : {}),
                ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
              }
            : o,
        ),
      }));
    },
    [dispatch],
  );

  const updateOnboardingStatus = useCallback(
    (status: 'pending' | 'in_progress' | 'completed') => {
      const actor = getActorMember();
      dispatch('updateOnboardingStatus', { status }, 'Update onboarding progress', (prev) => ({
        ...prev,
        team: prev.team.map((m) => (actor && m.id === actor.id ? { ...m, onboardingStatus: status } : m)),
        organizations:
          status === 'completed' && actor
            ? prev.organizations.map((o) =>
                o.ownerMemberId === actor.id ? { ...o, onboardingCompletedAt: o.onboardingCompletedAt ?? new Date().toISOString() } : o,
              )
            : prev.organizations,
      }));
    },
    [dispatch, getActorMember],
  );

  const resendInvitation = useCallback(
    (invitationId: string) => {
      dispatch(
        'resendInvitation',
        {
          invitationId,
          appUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
          lang: locale,
        },
        'Resend invitation',
        (prev) => ({
          ...prev,
          invitations: prev.invitations.map((inv) =>
            inv.id === invitationId
              ? { ...inv, status: 'Pending' as const, expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString() }
              : inv,
          ),
        }),
      );
    },
    [dispatch, locale],
  );

  const addTeamMember = useCallback(
    (name: string, email: string, role: Role, barId?: string) => {
      const st = stateRef.current;
      dispatch(
        'addTeamMember',
        { organizationId: st.activeOrganizationId, eventId: st.activeEventId, name, email, role, barId },
        `Add ${name}`,
        (prev) => ({
          ...prev,
          team: [
            ...prev.team,
            {
              id: `tmp-member-${Date.now()}`,
              name,
              email,
              role,
              assignedEventId: prev.activeEventId,
              assignedBarId: barId,
              dutyStatus: 'Off Duty',
              status: 'Active',
              ordersHandled: 0,
              avgSpeedSeconds: 0,
              lastActiveAt: new Date().toISOString(),
            } satisfies TeamMember,
          ],
        }),
      );
    },
    [dispatch],
  );

  const updateTeamMemberRole = useCallback(
    (memberId: string, role: Role, barId?: string) => {
      dispatch(
        'updateTeamMemberRole',
        { organizationId: stateRef.current.activeOrganizationId, eventId: stateRef.current.activeEventId, memberId, role, barId },
        'Change member role',
        (prev) => ({
          ...prev,
          team: prev.team.map((m) => (m.id === memberId ? { ...m, role, assignedBarId: barId ?? m.assignedBarId } : m)),
        }),
      );
    },
    [dispatch],
  );

  const removeTeamMember = useCallback(
    (memberId: string) => {
      dispatch(
        'removeTeamMember',
        { organizationId: stateRef.current.activeOrganizationId, memberId },
        'Remove member',
        (prev) => ({ ...prev, team: prev.team.filter((m) => m.id !== memberId) }),
      );
    },
    [dispatch],
  );

  const addBarStation = useCallback(
    (name: string, zone: string, capacityPerHour: number) => {
      dispatch(
        'addBar',
        { eventId: stateRef.current.activeEventId, name, zone, capacityPerHour },
        `Add bar ${name}`,
        (prev) => ({
          ...prev,
          bars: [
            ...prev.bars,
            { id: `tmp-bar-${Date.now()}`, eventId: prev.activeEventId, name, zone, status: 'Active' as const, capacityPerHour },
          ],
        }),
      );
    },
    [dispatch],
  );

  const upsertProduct = useCallback(
    (product: Omit<Product, 'id'> & { id?: string }) => {
      dispatch('upsertProduct', { ...product }, product.id ? 'Update product' : 'Create product', (prev) => {
        if (product.id) {
          return {
            ...prev,
            products: prev.products.map((p) =>
              p.id === product.id ? { ...product, id: p.id, stock: p.stock } : p,
            ),
          };
        }
        return {
          ...prev,
          products: [...prev.products, { ...product, id: `tmp-prod-${Date.now()}` }],
        };
      });
    },
    [dispatch],
  );

  const createEvent = useCallback(
    (name: string, venue: string, dateLabel: string, targetRevenue: number) => {
      const st = stateRef.current;
      const tmpId = `tmp-evt-${Date.now()}`;
      dispatch(
        'createEvent',
        { organizationId: st.activeOrganizationId, name, venue, dateLabel, targetRevenue },
        `Create event ${name}`,
        (prev) => ({
          ...prev,
          events: [
            ...prev.events,
            { id: tmpId, organizationName: prev.organizations.find((o) => o.id === prev.activeOrganizationId)?.name, name, venue, dateLabel, status: 'Draft' as const, targetRevenue },
          ],
          activeEventId: tmpId,
        }),
      );
    },
    [dispatch],
  );

  const createOrganization = useCallback(
    (name: string) => {
      const actor = getActorMember();
      void bootstrapOrganization({
        organizationName: name,
        ownerName: actor?.name ?? 'Owner',
        ownerEmail: actor?.email ?? 'owner@averon.local',
      });
    },
    [bootstrapOrganization, getActorMember],
  );

  // ----- staff / tasks -----
  const setDutyStatus = useCallback(
    (status: DutyStatus) => {
      const actor = getActorMember();
      dispatch('setDutyStatus', { status }, `Duty ${status}`, (prev) => ({
        ...prev,
        team: prev.team.map((m) => (actor && m.id === actor.id ? { ...m, dutyStatus: status } : m)),
      }));
    },
    [dispatch, getActorMember],
  );

  const updateStaffTaskStatus = useCallback(
    (taskId: string, status: TaskStatus) => {
      const st = stateRef.current;
      const actor = getActorMember(st);
      const task = st.staffTasks.find((t) => t.id === taskId);
      if (actor && task) {
        const check = canStaffModifyTask(actor.role, actor.id, task);
        if (!check.allowed) {
          toastError(check.reason ?? 'Not allowed.');
          return;
        }
      }
      dispatch('updateTaskStatus', { taskId, status }, `Task -> ${status}`, (prev) => ({
        ...prev,
        staffTasks: prev.staffTasks.map((t) => {
          if (t.id !== taskId) return t;
          const nowIso = new Date().toISOString();
          return {
            ...t,
            status,
            startedAt: status === 'In Progress' ? t.startedAt ?? nowIso : t.startedAt,
            completedAt: status === 'Completed' ? nowIso : t.completedAt,
            approvalStatus:
              status === 'Completed' && t.requiresApproval && actor?.role === 'staff' ? 'Pending Review' : t.approvalStatus,
          };
        }),
      }));
    },
    [dispatch, getActorMember, toastError],
  );

  const submitTaskReport = useCallback(
    (taskId: string, type: 'problem' | 'assistance', message: string) => {
      const actor = getActorMember();
      dispatch('submitTaskReport', { taskId, type, message }, 'Task report', (prev) => ({
        ...prev,
        staffTasks: prev.staffTasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                reports: [
                  ...t.reports,
                  {
                    id: `tmp-rep-${Date.now()}`,
                    taskId,
                    type,
                    message,
                    reportedById: actor?.id ?? '',
                    reportedByName: actor?.name ?? 'Staff',
                    createdAt: new Date().toISOString(),
                  },
                ],
              }
            : t,
        ),
        operationalIssues: [
          {
            id: `tmp-issue-${Date.now()}`,
            eventId: prev.activeEventId,
            title: `Task report: ${prev.staffTasks.find((t) => t.id === taskId)?.title ?? 'Task'}`,
            description: message,
            category: type === 'assistance' ? 'Assistance Request' : 'Operational Difficulty',
            priority: prev.staffTasks.find((t) => t.id === taskId)?.priority ?? 'Medium',
            linkedTaskId: taskId,
            reportedById: actor?.id ?? '',
            reportedByName: actor?.name ?? 'Staff',
            reportedByRole: actor?.role ?? 'staff',
            status: 'Open' as const,
            comments: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          ...prev.operationalIssues,
        ],
      }));
    },
    [dispatch, getActorMember],
  );

  const markAnnouncementRead = useCallback(
    (announcementId: string) => {
      const actor = getActorMember();
      dispatch('markAnnouncementRead', { announcementId }, 'Mark announcement read', (prev) => ({
        ...prev,
        announcements: prev.announcements.map((a) =>
          a.id === announcementId && actor && !a.readByIds.includes(actor.id) ? { ...a, readByIds: [...a.readByIds, actor.id] } : a,
        ),
      }));
    },
    [dispatch, getActorMember],
  );

  const markAllAnnouncementsRead = useCallback(() => {
    const actor = getActorMember();
    dispatch('markAllAnnouncementsRead', { eventId: stateRef.current.activeEventId }, 'Mark all announcements read', (prev) => ({
      ...prev,
      announcements: prev.announcements.map((a) =>
        actor && !a.readByIds.includes(actor.id) ? { ...a, readByIds: [...a.readByIds, actor.id] } : a,
      ),
    }));
  }, [dispatch, getActorMember]);

  const updateStaffProfile = useCallback(
    (updates: { name?: string; phone?: string; avatarUrl?: string | null }) => {
      const actor = getActorMember();
      dispatch('updateMemberProfile', { memberId: actor?.id, ...updates }, 'Update profile', (prev) => ({
        ...prev,
        team: prev.team.map((m) =>
          actor && m.id === actor.id
            ? {
                ...m,
                name: updates.name ?? m.name,
                phone: updates.phone ?? m.phone,
                avatarUrl: updates.avatarUrl === null ? undefined : (updates.avatarUrl ?? m.avatarUrl),
              }
            : m,
        ),
      }));
    },
    [dispatch, getActorMember],
  );
  const updateMemberProfile = updateStaffProfile;

  const updateStaffPreferences = useCallback(
    (prefs: Partial<StaffPreferences>) => {
      if (prefs.language === 'en' || prefs.language === 'fr') setLocale(prefs.language);
      dispatch('updatePreferences', { prefs: { staff: prefs } }, 'Update preferences', (prev) => ({
        ...prev,
        staffPreferences: { ...prev.staffPreferences, ...prefs, language: prefs.language ?? prev.staffPreferences.language },
      }));
    },
    [dispatch],
  );

  const createStaffTask: AveronContextValue['createStaffTask'] = useCallback(
    (input) => {
      const actor = getActorMember();
      if (!actor || !hasPermission(actor.role, 'tasks:create', stateRef.current.managerDelegation)) {
        toastError('Only owners and managers can create tasks.');
        return false;
      }
      dispatch('createStaffTask', { eventId: stateRef.current.activeEventId, ...input }, `Task: ${input.title}`, (prev) => ({
        ...prev,
        staffTasks: [
          {
            id: `tmp-task-${Date.now()}`,
            eventId: prev.activeEventId,
            title: input.title,
            description: input.description,
            category: input.category,
            priority: input.priority,
            assignedById: actor.id,
            assignedByName: actor.name,
            assignedByRole: actor.role === 'owner' ? 'owner' : 'manager',
            assignedToIds: input.assignedToIds,
            assignedAt: new Date().toISOString(),
            status: 'Pending',
            startDate: input.startDate,
            deadline: input.deadline,
            instructions: input.instructions,
            location: input.location,
            spaceId: input.spaceId,
            attachmentUrl: input.attachmentUrl,
            requiresApproval: Boolean(input.requiresApproval),
            approvalStatus: 'Not Required',
            reports: [],
            comments: [],
          } satisfies StaffTask,
          ...prev.staffTasks,
        ],
      }));
      return true;
    },
    [dispatch, getActorMember, toastError],
  );

  const updateStaffTask: AveronContextValue['updateStaffTask'] = useCallback(
    (taskId, updates) => {
      const actor = getActorMember();
      if (!actor || !hasPermission(actor.role, 'tasks:edit', stateRef.current.managerDelegation)) {
        toastError('Only owners and managers can edit tasks.');
        return false;
      }
      dispatch('updateStaffTask', { taskId, updates }, 'Update task', (prev) => ({
        ...prev,
        staffTasks: prev.staffTasks.map((t) => (t.id === taskId ? { ...t, ...updates } : t)),
      }));
      return true;
    },
    [dispatch, getActorMember, toastError],
  );

  const addTaskComment = useCallback(
    (taskId: string, body: string) => {
      const actor = getActorMember();
      dispatch('addTaskComment', { taskId, body }, 'Task comment', (prev) => ({
        ...prev,
        staffTasks: prev.staffTasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                comments: [
                  ...(t.comments ?? []),
                  {
                    id: `tmp-cmt-${Date.now()}`,
                    taskId,
                    authorId: actor?.id ?? '',
                    authorName: actor?.name ?? 'Staff',
                    authorRole: actor?.role ?? 'staff',
                    body,
                    createdAt: new Date().toISOString(),
                  },
                ],
              }
            : t,
        ),
      }));
    },
    [dispatch, getActorMember],
  );

  const deleteStaffTask = useCallback(
    (taskId: string) => {
      const actor = getActorMember();
      if (!actor || !hasPermission(actor.role, 'tasks:delete', stateRef.current.managerDelegation)) {
        toastError('Only owners and managers can delete tasks.');
        return false;
      }
      dispatch('deleteStaffTask', { taskId }, 'Delete task', (prev) => ({
        ...prev,
        staffTasks: prev.staffTasks.filter((t) => t.id !== taskId),
      }));
      return true;
    },
    [dispatch, getActorMember, toastError],
  );

  const reviewStaffTaskApproval = useCallback(
    (taskId: string, decision: 'Approved' | 'Changes Requested') => {
      const actor = getActorMember();
      if (!actor || !hasPermission(actor.role, 'tasks:approve_completion', stateRef.current.managerDelegation)) {
        toastError('Only owners and managers can review task approvals.');
        return false;
      }
      dispatch('reviewTaskApproval', { taskId, decision }, `Task ${decision.toLowerCase()}`, (prev) => ({
        ...prev,
        staffTasks: prev.staffTasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                approvalStatus: decision,
                status: decision === 'Approved' ? 'Completed' : 'In Progress',
                completedAt: decision === 'Approved' ? new Date().toISOString() : t.completedAt,
              }
            : t,
        ),
      }));
      return true;
    },
    [dispatch, getActorMember, toastError],
  );

  const publishAnnouncement: AveronContextValue['publishAnnouncement'] = useCallback(
    (title, body, type, targetRoles) => {
      const actor = getActorMember();
      if (!actor || !hasPermission(actor.role, 'announcements:publish', stateRef.current.managerDelegation)) {
        toastError('Only owners and managers can publish announcements.');
        return false;
      }
      dispatch(
        'publishAnnouncement',
        { eventId: stateRef.current.activeEventId, title, body, type, targetRoles },
        'Publish announcement',
        (prev) => ({
          ...prev,
          announcements: [
            {
              id: `tmp-ann-${Date.now()}`,
              eventId: prev.activeEventId,
              title,
              body,
              type,
              targetRoles,
              publishedByName: actor.name,
              publishedByRole: actor.role === 'owner' ? 'owner' : 'manager',
              createdAt: new Date().toISOString(),
              readByIds: [],
            },
            ...prev.announcements,
          ],
        }),
      );
      return true;
    },
    [dispatch, getActorMember, toastError],
  );

  const updateStaffAssignments = useCallback(
    (memberId: string, categories: StaffAssignmentCategory[]) => {
      const actor = getActorMember();
      if (!actor || !hasPermission(actor.role, 'staff_management:manage', stateRef.current.managerDelegation)) {
        toastError('Only owners and managers can manage staff assignments.');
        return false;
      }
      dispatch(
        'updateStaffAssignments',
        { eventId: stateRef.current.activeEventId, memberId, categories },
        'Update staff categories',
        (prev) => ({
          ...prev,
          team: prev.team.map((m) => (m.id === memberId ? { ...m, staffCategories: categories } : m)),
        }),
      );
      return true;
    },
    [dispatch, getActorMember, toastError],
  );

  // ----- spaces -----
  const upsertEventSpace: AveronContextValue['upsertEventSpace'] = useCallback(
    (space) => {
      const actor = getActorMember();
      if (!actor || !hasPermission(actor.role, 'spaces:manage', stateRef.current.managerDelegation)) {
        toastError('Not allowed to manage spaces.');
        return false;
      }
      dispatch('upsertEventSpace', { eventId: stateRef.current.activeEventId, ...space }, 'Save space', (prev) => {
        if (space.id) {
          return {
            ...prev,
            eventSpaces: prev.eventSpaces.map((sp) => (sp.id === space.id ? { ...sp, ...space, updatedAt: new Date().toISOString() } : sp)),
          };
        }
        return {
          ...prev,
          eventSpaces: [
            ...prev.eventSpaces,
            { ...space, id: `tmp-space-${Date.now()}`, eventId: prev.activeEventId, updatedAt: new Date().toISOString() },
          ],
        };
      });
      return true;
    },
    [dispatch, getActorMember, toastError],
  );

  const deleteEventSpace = useCallback(
    (spaceId: string) => {
      const actor = getActorMember();
      if (!actor || !hasPermission(actor.role, 'spaces:manage', stateRef.current.managerDelegation)) {
        toastError('Not allowed to manage spaces.');
        return false;
      }
      dispatch('deleteEventSpace', { spaceId }, 'Delete space', (prev) => ({
        ...prev,
        eventSpaces: prev.eventSpaces.filter((sp) => sp.id !== spaceId),
      }));
      return true;
    },
    [dispatch, getActorMember, toastError],
  );

  const setEventFloorPlan = useCallback(
    (imageUrl: string | undefined) => {
      const actor = getActorMember();
      if (!actor || !hasPermission(actor.role, 'spaces:manage', stateRef.current.managerDelegation)) {
        toastError('Not allowed to manage spaces.');
        return false;
      }
      dispatch('setEventFloorPlan', { eventId: stateRef.current.activeEventId, imageUrl }, 'Set floor plan', (prev) => ({
        ...prev,
        events: prev.events.map((e) => (e.id === prev.activeEventId ? { ...e, floorPlanImageUrl: imageUrl } : e)),
      }));
      return true;
    },
    [dispatch, getActorMember, toastError],
  );

  const updateSpacePosition = useCallback(
    (spaceId: string, mapX: number, mapY: number) => {
      dispatch('updateSpacePosition', { spaceId, mapX, mapY }, 'Move space', (prev) => ({
        ...prev,
        eventSpaces: prev.eventSpaces.map((sp) => (sp.id === spaceId ? { ...sp, mapX, mapY } : sp)),
      }));
      return true;
    },
    [dispatch],
  );

  const addSpaceConnection: AveronContextValue['addSpaceConnection'] = useCallback(
    (fromSpaceId, toSpaceId, routeType, label) => {
      dispatch(
        'addSpaceConnection',
        { eventId: stateRef.current.activeEventId, fromSpaceId, toSpaceId, routeType, label },
        'Add space connection',
        (prev) => ({
          ...prev,
          spaceConnections: [
            ...prev.spaceConnections,
            { id: `tmp-conn-${Date.now()}`, eventId: prev.activeEventId, fromSpaceId, toSpaceId, routeType, label } satisfies SpaceConnection,
          ],
        }),
      );
      return true;
    },
    [dispatch],
  );

  const deleteSpaceConnection = useCallback(
    (connectionId: string) => {
      dispatch('deleteSpaceConnection', { connectionId }, 'Delete space connection', (prev) => ({
        ...prev,
        spaceConnections: prev.spaceConnections.filter((c) => c.id !== connectionId),
      }));
      return true;
    },
    [dispatch],
  );

  const assignStaffToSpace: AveronContextValue['assignStaffToSpace'] = useCallback(
    (spaceId, staffIds, responsibleManagerId) => {
      const actor = getActorMember();
      if (!actor || !hasPermission(actor.role, 'spaces:assign', stateRef.current.managerDelegation)) {
        toastError('Not allowed to assign staff to spaces.');
        return false;
      }
      dispatch('assignStaffToSpace', { spaceId, staffIds, responsibleManagerId }, 'Assign staff to space', (prev) => ({
        ...prev,
        eventSpaces: prev.eventSpaces.map((sp) =>
          sp.id === spaceId ? { ...sp, assignedStaffIds: staffIds, responsibleManagerId: responsibleManagerId ?? sp.responsibleManagerId } : sp,
        ),
      }));
      return true;
    },
    [dispatch, getActorMember, toastError],
  );

  const updateManagerDelegation = useCallback(
    (updates: Partial<ManagerDelegatedPermissions>) => {
      const st = stateRef.current;
      const actor = getActorMember(st);
      if (!actor || actor.role !== 'owner') {
        toastError('Only the owner can manage delegations.');
        return false;
      }
      const manager = st.team.find((m) => m.role === 'manager');
      if (!manager) return false;
      dispatch(
        'updateManagerDelegation',
        { eventId: st.activeEventId, memberId: manager.id, ...updates },
        'Update delegation',
        (prev) => ({ ...prev, managerDelegation: { ...prev.managerDelegation, ...updates } }),
      );
      return true;
    },
    [dispatch, getActorMember, toastError],
  );

  // ----- issues -----
  const createOperationalIssue: AveronContextValue['createOperationalIssue'] = useCallback(
    (input) => {
      const actor = getActorMember();
      dispatch('createOperationalIssue', { eventId: stateRef.current.activeEventId, ...input }, `Issue: ${input.title}`, (prev) => ({
        ...prev,
        operationalIssues: [
          {
            id: `tmp-issue-${Date.now()}`,
            eventId: prev.activeEventId,
            title: input.title,
            description: input.description,
            category: input.category,
            priority: input.priority,
            spaceId: input.spaceId,
            location: input.location,
            linkedTaskId: input.linkedTaskId,
            reportedById: actor?.id ?? '',
            reportedByName: actor?.name ?? 'Staff',
            reportedByRole: actor?.role ?? 'staff',
            status: 'Open' as const,
            comments: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          ...prev.operationalIssues,
        ],
      }));
    },
    [dispatch, getActorMember],
  );

  const assignIssue = useCallback(
    (issueId: string, memberId: string) => {
      dispatch('assignIssue', { issueId, memberId }, 'Assign issue', (prev) => ({
        ...prev,
        operationalIssues: prev.operationalIssues.map((i) =>
          i.id === issueId
            ? { ...i, assignedToId: memberId, assignedToName: prev.team.find((m) => m.id === memberId)?.name }
            : i,
        ),
      }));
      return true;
    },
    [dispatch],
  );

  const updateIssueStatus = useCallback(
    (issueId: string, status: IssueStatus) => {
      dispatch('updateIssueStatus', { issueId, status }, `Issue -> ${status}`, (prev) => ({
        ...prev,
        operationalIssues: prev.operationalIssues.map((i) => (i.id === issueId ? { ...i, status } : i)),
      }));
      return true;
    },
    [dispatch],
  );

  const addIssueComment = useCallback(
    (issueId: string, body: string) => {
      const actor = getActorMember();
      dispatch('addIssueComment', { issueId, body }, 'Issue comment', (prev) => ({
        ...prev,
        operationalIssues: prev.operationalIssues.map((i) =>
          i.id === issueId
            ? {
                ...i,
                comments: [
                  ...i.comments,
                  {
                    id: `tmp-icmt-${Date.now()}`,
                    issueId,
                    authorId: actor?.id ?? '',
                    authorName: actor?.name ?? 'Staff',
                    authorRole: actor?.role ?? 'staff',
                    body,
                    createdAt: new Date().toISOString(),
                  },
                ],
              }
            : i,
        ),
      }));
    },
    [dispatch, getActorMember],
  );

  // ----- communication -----
  const createConversation = useCallback(
    (type: ConversationType, title: string, participantIds: string[]) => {
      const st = stateRef.current;
      const actor = getActorMember(st);
      const tmpId = `tmp-conv-${Date.now()}`;
      tempConvRef.current.set(tmpId, { title, eventId: st.activeEventId });
      dispatch('createConversation', { eventId: st.activeEventId, type, title, participantIds }, `Conversation: ${title}`, (prev) => ({
        ...prev,
        conversations: [
          {
            id: tmpId,
            eventId: prev.activeEventId,
            type,
            title,
            participantIds: [...new Set([actor?.id ?? '', ...participantIds])].filter(Boolean),
            createdById: actor?.id ?? '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          ...prev.conversations,
        ],
      }));
      return tmpId;
    },
    [dispatch, getActorMember],
  );

  const sendMessage = useCallback(
    (conversationId: string, body: string, attachmentUrl?: string, attachmentName?: string) => {
      const actor = getActorMember();
      applyLocal((prev) => ({
        ...prev,
        messages: [
          ...prev.messages,
          {
            id: `tmp-msg-${Date.now()}`,
            conversationId,
            senderId: actor?.id ?? '',
            senderName: actor?.name ?? 'Staff',
            senderRole: actor?.role ?? 'staff',
            body,
            attachmentUrl,
            attachmentName,
            createdAt: new Date().toISOString(),
            readByIds: [],
          },
        ],
      }));
      void (async () => {
        const realId = await resolveConversationId(conversationId);
        enqueueOp('sendMessage', { conversationId: realId, body, attachmentUrl, attachmentName }, 'Send message');
      })();
    },
    [applyLocal, enqueueOp, getActorMember, resolveConversationId],
  );

  const markConversationRead = useCallback(
    (conversationId: string) => {
      const actor = getActorMember();
      applyLocal((prev) => ({
        ...prev,
        messages: prev.messages.map((m) =>
          m.conversationId === conversationId && actor && !m.readByIds.includes(actor.id)
            ? { ...m, readByIds: [...m.readByIds, actor.id] }
            : m,
        ),
      }));
      void (async () => {
        const realId = await resolveConversationId(conversationId);
        enqueueOp('markConversationRead', { conversationId: realId }, 'Mark conversation read');
      })();
    },
    [applyLocal, enqueueOp, getActorMember, resolveConversationId],
  );

  // ----- preferences -----
  const updateRolePreferences = useCallback(
    (role: Role, prefs: Partial<RolePreferences>) => {
      if (prefs.language === 'en' || prefs.language === 'fr') setLocale(prefs.language);
      dispatch('updatePreferences', { prefs: { role: prefs } }, 'Update preferences', (prev) => ({
        ...prev,
        rolePreferences: {
          ...prev.rolePreferences,
          [role]: { ...prev.rolePreferences[role], ...prefs, language: prefs.language ?? prev.rolePreferences[role].language },
        },
      }));
    },
    [dispatch],
  );

  // ----- notifications / deep links (local) -----
  const markNotificationRead = useCallback(
    (id: string) => {
      const actor = getActorMember();
      dispatch('markNotificationRead', { notificationId: id }, 'Mark notification read', (prev) => ({
        ...prev,
        notifications: prev.notifications.map((x) =>
          x.id === id ? { ...x, read: true, readByIds: actor && !(x.readByIds ?? []).includes(actor.id) ? [...(x.readByIds ?? []), actor.id] : x.readByIds } : x,
        ),
      }));
    },
    [dispatch, getActorMember],
  );

  const markAllNotificationsRead = useCallback(
    (_role: Role) => {
      const actor = getActorMember();
      dispatch(
        'markAllNotificationsRead',
        { organizationId: stateRef.current.activeOrganizationId },
        'Mark all notifications read',
        (prev) => ({
          ...prev,
          notifications: prev.notifications.map((x) => {
            const targeted =
              (!x.targetMemberIds || x.targetMemberIds.length === 0 || (actor && x.targetMemberIds.includes(actor.id))) &&
              (!x.targetRoles || x.targetRoles.length === 0 || (actor && x.targetRoles.includes(actor.role)));
            return targeted ? { ...x, read: true } : x;
          }),
        }),
      );
    },
    [dispatch, getActorMember],
  );

  const triggerDeepLink = useCallback((target: Omit<DeepLinkTarget, 'nonce'>) => {
    setPendingDeepLink({ ...target, nonce: Date.now() });
  }, []);
  const clearDeepLink = useCallback(() => setPendingDeepLink(null), []);

  const value = useMemo<AveronContextValue>(
    () => ({
      state,
      hydrated,
      backendReady,
      backendEmpty,
      isOnline: browserOnline,
      effectiveOnline,
      isSyncing,
      simulateOffline,
      setSimulateOffline,
      toasts,
      dismissToast,
      pushToast,
      syncNow,
      resetDemoData,
      bootstrapOrganization,
      sessionUser,
      signOut,
      backendError,
      transferOwnership,
      createInvitation,
      revokeInvitation,
      resendInvitation,
      updateOrganization,
      updateOnboardingStatus,
      setActiveRole,
      setActiveMemberId,
      setActiveOrganizationId,
      setActiveEventId,
      createOrder,
      retryOrderPayment,
      confirmOrderPayment,
      requestOrderRefund,
      authorizeOrderRefund,
      cancelOrder,
      validateTicketPickup,
      openCashSession,
      recordCashMovement,
      closeCashSession,
      acceptOrder,
      startOrderPrep,
      markOrderReady,
      reportProductStock,
      reviewStockAdjustment,
      createIncident,
      resolveIncident,
      proposeEventClosure,
      confirmEventClosure,
      activateEvent,
      addTeamMember,
      updateTeamMemberRole,
      removeTeamMember,
      addBarStation,
      upsertProduct,
      createEvent,
      createOrganization,
      setDutyStatus,
      updateStaffTaskStatus,
      submitTaskReport,
      markAnnouncementRead,
      markAllAnnouncementsRead,
      updateStaffProfile,
      updateStaffPreferences,
      createStaffTask,
      updateStaffTask,
      addTaskComment,
      deleteStaffTask,
      reviewStaffTaskApproval,
      publishAnnouncement,
      updateStaffAssignments,
      upsertEventSpace,
      deleteEventSpace,
      setEventFloorPlan,
      updateSpacePosition,
      addSpaceConnection,
      deleteSpaceConnection,
      assignStaffToSpace,
      updateManagerDelegation,
      createOperationalIssue,
      assignIssue,
      updateIssueStatus,
      addIssueComment,
      createConversation,
      sendMessage,
      markConversationRead,
      updateMemberProfile,
      updateRolePreferences,
      locale,
      pendingDeepLink,
      clearDeepLink,
      triggerDeepLink,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [
      state, hydrated, backendReady, backendEmpty, browserOnline, effectiveOnline, isSyncing, simulateOffline,
      setSimulateOffline, toasts, dismissToast, pushToast, syncNow, resetDemoData, bootstrapOrganization,
      sessionUser, signOut, backendError, transferOwnership, createInvitation, revokeInvitation,
      resendInvitation, updateOrganization, updateOnboardingStatus,
      setActiveRole, setActiveMemberId, setActiveOrganizationId, setActiveEventId, createOrder, retryOrderPayment, confirmOrderPayment,
      requestOrderRefund, authorizeOrderRefund, cancelOrder, validateTicketPickup, openCashSession,
      recordCashMovement, closeCashSession, acceptOrder, startOrderPrep, markOrderReady, reportProductStock,
      reviewStockAdjustment, createIncident, resolveIncident, proposeEventClosure, confirmEventClosure,
      activateEvent, addTeamMember, updateTeamMemberRole, removeTeamMember, addBarStation, upsertProduct,
      createEvent, createOrganization, setDutyStatus, updateStaffTaskStatus, submitTaskReport,
      markAnnouncementRead, markAllAnnouncementsRead, updateStaffProfile, updateStaffPreferences,
      createStaffTask, updateStaffTask, addTaskComment, deleteStaffTask, reviewStaffTaskApproval,
      publishAnnouncement, updateStaffAssignments, upsertEventSpace, deleteEventSpace, setEventFloorPlan,
      updateSpacePosition, addSpaceConnection, deleteSpaceConnection, assignStaffToSpace,
      updateManagerDelegation, createOperationalIssue, assignIssue, updateIssueStatus, addIssueComment,
      createConversation, sendMessage, markConversationRead, updateMemberProfile, updateRolePreferences,
      locale, pendingDeepLink, clearDeepLink, triggerDeepLink, markNotificationRead, markAllNotificationsRead,
    ],
  );

  return <AveronContext.Provider value={value}>{children}</AveronContext.Provider>;
}

export function useAveron() {
  const ctx = useContext(AveronContext);
  if (!ctx) throw new Error('useAveron must be used within AveronProvider');
  return ctx;
}
