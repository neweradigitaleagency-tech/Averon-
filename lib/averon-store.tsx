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
  AppNotification,
  AuditLogEntry,
  AveronState,
  BarStation,
  CashRegisterSession,
  ChatMessage,
  ConversationType,
  DeepLinkTarget,
  DutyStatus,
  EventAnnouncement,
  EventRecord,
  EventSpace,
  IncidentReport,
  IssueCategory,
  IssueComment,
  IssueStatus,
  ManagerDelegatedPermissions,
  OperationalIssue,
  OrderItem,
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
  StockAdjustmentRequest,
  SyncOperation,
  TaskCategory,
  TaskComment,
  TaskPriority,
  TaskReport,
  TaskStatus,
  TeamConversation,
  TeamMember,
} from '@/types/averon';
import { createInitialAveronState } from '@/lib/seed-data';
import { persistLocale, resolveInitialLocale, type Locale } from '@/lib/i18n';
import {
  clearPersistedState,
  loadPersistedState,
  savePersistedState,
} from '@/lib/offline-sync';
import { getDefaultProductImage } from '@/lib/product-images';
import { canAccessConversation, canStaffModifyTask, hasPermission } from '@/lib/rbac';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

interface CreateOrderInput {
  items: OrderItem[];
  barId: string;
  paymentMethod: PaymentMethod;
  discountAmount: number;
  discountReason?: string;
  simulateFailure?: boolean;
  simulatePending?: boolean;
}

interface AveronContextValue {
  state: AveronState;
  hydrated: boolean;
  isOnline: boolean;
  effectiveOnline: boolean;
  isSyncing: boolean;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  syncNow: () => void;
  resetDemoData: () => void;

  // Navigation / Context
  setActiveRole: (role: Role) => void;
  setActiveEventId: (eventId: string) => void;

  // Cashier & POS Actions
  createOrder: (input: CreateOrderInput) => OrderTransaction;
  retryOrderPayment: (orderId: string, method: PaymentMethod) => void;
  requestOrderRefund: (orderId: string) => void;
  authorizeOrderRefund: (orderId: string, authorizerName: string) => void;
  validateTicketPickup: (orderId: string) => void;

  // Cash Register Actions
  openCashSession: (initialFloat: number) => void;
  recordCashMovement: (type: 'in' | 'out', amount: number, reason: string, authorizedBy: string) => void;
  closeCashSession: (countedCash: number, notes: string) => void;

  // Bartender Actions
  acceptOrder: (orderId: string) => void;
  startOrderPrep: (orderId: string) => void;
  markOrderReady: (orderId: string) => void;
  reportProductStock: (
    productId: string,
    proposedQty: number,
    reason: string,
    type: 'adjustment' | 'rupture' | 'anomaly'
  ) => void;

  // Manager & Owner Actions
  reviewStockAdjustment: (adjustmentId: string, decision: 'Approved' | 'Rejected') => void;
  createIncident: (title: string, severity: 'Low' | 'Medium' | 'High', barId: string | undefined, notes: string) => void;
  resolveIncident: (incidentId: string) => void;
  proposeEventClosure: (eventId: string) => void;
  confirmEventClosure: (eventId: string) => void;

  // Owner Admin Actions
  addTeamMember: (name: string, email: string, role: Role, barId?: string) => void;
  updateTeamMemberRole: (memberId: string, role: Role, barId?: string) => void;
  removeTeamMember: (memberId: string) => void;
  addBarStation: (name: string, zone: string, capacityPerHour: number) => void;
  upsertProduct: (product: Omit<Product, 'id'> & { id?: string }) => void;
  createEvent: (name: string, venue: string, dateLabel: string, targetRevenue: number) => void;

  // Staff Operational Actions (strictly RBAC-guarded)
  setDutyStatus: (status: DutyStatus) => void;
  updateStaffTaskStatus: (taskId: string, status: TaskStatus) => void;
  submitTaskReport: (taskId: string, type: 'problem' | 'assistance', message: string) => void;
  markAnnouncementRead: (announcementId: string) => void;
  markAllAnnouncementsRead: () => void;
  updateStaffProfile: (updates: { name?: string; phone?: string; avatarUrl?: string | null }) => void;
  updateStaffPreferences: (prefs: Partial<StaffPreferences>) => void;

  // Management-only Task & Announcement Actions (rejected if invoked as Staff)
  createStaffTask: (input: {
    title: string;
    description: string;
    category: TaskCategory;
    priority: TaskPriority;
    assignedToIds: string[];
    startDate?: string;
    deadline: string;
    instructions?: string;
    location?: string;
    spaceId?: string;
    attachmentUrl?: string;
    requiresApproval?: boolean;
  }) => boolean;
  updateStaffTask: (
    taskId: string,
    updates: Partial<
      Pick<
        StaffTask,
        | 'title'
        | 'description'
        | 'category'
        | 'priority'
        | 'assignedToIds'
        | 'startDate'
        | 'deadline'
        | 'instructions'
        | 'location'
        | 'spaceId'
        | 'attachmentUrl'
        | 'requiresApproval'
        | 'status'
      >
    >
  ) => boolean;
  addTaskComment: (taskId: string, body: string) => void;
  deleteStaffTask: (taskId: string) => boolean;
  reviewStaffTaskApproval: (taskId: string, decision: 'Approved' | 'Changes Requested') => boolean;
  publishAnnouncement: (title: string, body: string, type: AnnouncementType, targetRoles?: Role[]) => boolean;
  updateStaffAssignments: (memberId: string, categories: StaffAssignmentCategory[]) => boolean;

  // Venue Spaces & Interactive Layout Actions
  upsertEventSpace: (space: Omit<EventSpace, 'id' | 'eventId' | 'updatedAt'> & { id?: string }) => boolean;
  deleteEventSpace: (spaceId: string) => boolean;
  setEventFloorPlan: (imageUrl: string | undefined) => boolean;
  updateSpacePosition: (spaceId: string, mapX: number, mapY: number) => boolean;
  addSpaceConnection: (fromSpaceId: string, toSpaceId: string, routeType: SpaceRouteType, label?: string) => boolean;
  deleteSpaceConnection: (connectionId: string) => boolean;
  assignStaffToSpace: (spaceId: string, staffIds: string[], responsibleManagerId?: string) => boolean;
  updateManagerDelegation: (updates: Partial<ManagerDelegatedPermissions>) => boolean;

  // Operational Issues Actions
  createOperationalIssue: (input: {
    title: string;
    description: string;
    category: IssueCategory;
    priority: TaskPriority;
    spaceId?: string;
    location?: string;
    linkedTaskId?: string;
  }) => void;
  assignIssue: (issueId: string, memberId: string) => boolean;
  updateIssueStatus: (issueId: string, status: IssueStatus) => boolean;
  addIssueComment: (issueId: string, body: string) => void;

  // Team Communication Actions
  createConversation: (type: ConversationType, title: string, participantIds: string[]) => string | null;
  sendMessage: (conversationId: string, body: string, attachmentUrl?: string, attachmentName?: string) => void;
  markConversationRead: (conversationId: string) => void;

  // Unified Profile & Role-Specific Settings Actions
  updateMemberProfile: (updates: { name?: string; phone?: string; avatarUrl?: string | null }) => void;
  updateRolePreferences: (role: Role, prefs: Partial<RolePreferences>) => void;
  locale: Locale;

  // Global Deep-Linking & Notifications
  pendingDeepLink: DeepLinkTarget | null;
  clearDeepLink: () => void;
  triggerDeepLink: (target: Omit<DeepLinkTarget, 'nonce'>) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: (role: Role) => void;
}

const AveronContext = createContext<AveronContextValue | null>(null);

const CHANNEL_NAME = 'averon_realtime_sync_v1';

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

export function AveronProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AveronState>(() => createInitialAveronState());
  const [hydrated, setHydrated] = useState(false);
  const browserOnline = useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    getServerOnlineSnapshot
  );
  const [networkReachable, setNetworkReachable] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pendingDeepLink, setPendingDeepLink] = useState<DeepLinkTarget | null>(null);

  const channelRef = useRef<BroadcastChannel | null>(null);
  const effectiveOnline = browserOnline && networkReachable;

  const checkConnectivity = useCallback(async (): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setNetworkReachable(false);
      return false;
    }
    if (typeof fetch === 'undefined') return true;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch('/api/health', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      const ok = res.ok;
      setNetworkReachable(ok);
      return ok;
    } catch {
      setNetworkReachable(false);
      return false;
    } finally {
      clearTimeout(timeoutId);
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Load persisted IndexedDB/localStorage state on mount
  useEffect(() => {
    let mounted = true;

    loadPersistedState().then((saved) => {
      if (!mounted) return;
      if (saved && saved.orders && saved.products) {
        const defaults = createInitialAveronState();
        const hydratedProducts = saved.products.map((p) => ({
          ...p,
          imageUrl: p.imageUrl || getDefaultProductImage(p.id, p.category),
        }));
        const hydratedEvents = saved.events.map((evt) => {
          const def = defaults.events.find((d) => d.id === evt.id);
          return def ? { ...def, ...evt, schedule: evt.schedule || def.schedule, zones: evt.zones || def.zones, contacts: evt.contacts || def.contacts, guidelines: evt.guidelines || def.guidelines, description: evt.description || def.description, locationAddress: evt.locationAddress || def.locationAddress } : evt;
        });
        const hydratedTeam = saved.team.map((m) => {
          const def = defaults.team.find((d) => d.id === m.id);
          return {
            ...m,
            phone: m.phone ?? def?.phone,
            dutyStatus: m.dutyStatus ?? def?.dutyStatus ?? (m.role === 'staff' ? 'On Duty' : undefined),
            staffCategories: m.staffCategories ?? def?.staffCategories ?? (m.role === 'staff' ? ['Floor Staff'] : undefined),
          };
        });
        setState({
          ...saved,
          events: hydratedEvents,
          team: hydratedTeam,
          products: hydratedProducts,
          staffTasks: Array.isArray(saved.staffTasks)
            ? saved.staffTasks.map((t) => ({ ...t, comments: Array.isArray(t.comments) ? t.comments : [] }))
            : defaults.staffTasks,
          eventSpaces: Array.isArray(saved.eventSpaces) ? saved.eventSpaces : defaults.eventSpaces,
          spaceConnections: Array.isArray(saved.spaceConnections) ? saved.spaceConnections : defaults.spaceConnections,
          operationalIssues: Array.isArray(saved.operationalIssues) ? saved.operationalIssues : defaults.operationalIssues,
          conversations: Array.isArray(saved.conversations) ? saved.conversations : defaults.conversations,
          messages: Array.isArray(saved.messages) ? saved.messages : defaults.messages,
          announcements: Array.isArray(saved.announcements) ? saved.announcements : defaults.announcements,
          auditLogs: Array.isArray(saved.auditLogs) ? saved.auditLogs : defaults.auditLogs,
          staffPreferences: (() => {
            const base = saved.staffPreferences || defaults.staffPreferences;
            const initialLocale = resolveInitialLocale(
              saved.rolePreferences?.owner?.language ?? saved.staffPreferences?.language
            );
            persistLocale(initialLocale);
            return { ...base, language: initialLocale };
          })(),
          rolePreferences: (() => {
            const base = saved.rolePreferences
              ? {
                  owner: { ...defaults.rolePreferences.owner, ...saved.rolePreferences.owner },
                  manager: { ...defaults.rolePreferences.manager, ...saved.rolePreferences.manager },
                  cashier: { ...defaults.rolePreferences.cashier, ...saved.rolePreferences.cashier },
                  bartender: { ...defaults.rolePreferences.bartender, ...saved.rolePreferences.bartender },
                  staff: { ...defaults.rolePreferences.staff, ...saved.rolePreferences.staff },
                }
              : defaults.rolePreferences;
            const initialLocale = resolveInitialLocale(
              saved.rolePreferences?.owner?.language ?? saved.staffPreferences?.language
            );
            return {
              owner: { ...base.owner, language: initialLocale },
              manager: { ...base.manager, language: initialLocale },
              cashier: { ...base.cashier, language: initialLocale },
              bartender: { ...base.bartender, language: initialLocale },
              staff: { ...base.staff, language: initialLocale },
            };
          })(),
          managerDelegation: saved.managerDelegation
            ? { ...defaults.managerDelegation, ...saved.managerDelegation }
            : defaults.managerDelegation,
          nextTicketNumber:
            typeof saved.nextTicketNumber === 'number' && saved.nextTicketNumber >= 1
              ? saved.nextTicketNumber
              : 1,
        });
      }
      setHydrated(true);
    });

    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(CHANNEL_NAME);
      channelRef.current = channel;
      channel.onmessage = (event) => {
        if (event.data && event.data.type === 'STATE_SYNC' && event.data.payload) {
          setState(event.data.payload as AveronState);
        }
      };
    }

    return () => {
      mounted = false;
      channelRef.current?.close();
    };
  }, []);

  // Automatically monitor real network reachability (handles Wi-Fi off & connected-without-internet)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const verify = () => {
      void checkConnectivity();
    };

    const handleOffline = () => {
      setNetworkReachable(false);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        verify();
      }
    };

    verify();
    window.addEventListener('online', verify);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', verify);
    document.addEventListener('visibilitychange', handleVisibility);

    const intervalId = window.setInterval(verify, 20000);

    return () => {
      window.removeEventListener('online', verify);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', verify);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(intervalId);
    };
  }, [checkConnectivity]);

  // Central state updater with offline sync queue + IndexedDB persistence + BroadcastChannel
  const commitState = useCallback(
    (
      updater: (prev: AveronState) => AveronState,
      syncMeta?: { action: string; entity: string; summary: string }
    ) => {
      setState((prev) => {
        let next = updater(prev);
        const nowIso = new Date().toISOString();

        if (syncMeta) {
          if (!effectiveOnline) {
            const op: SyncOperation = {
              id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              action: syncMeta.action,
              entity: syncMeta.entity,
              summary: syncMeta.summary,
              createdAt: nowIso,
              status: 'queued',
            };
            next = {
              ...next,
              syncQueue: [op, ...next.syncQueue],
            };
          } else {
            next = {
              ...next,
              lastSyncedAt: nowIso,
            };
          }
        }

        savePersistedState(next);
        if (effectiveOnline && channelRef.current) {
          try {
            channelRef.current.postMessage({ type: 'STATE_SYNC', payload: next });
          } catch {
            // Ignore broadcast error
          }
        }
        return next;
      });
    },
    [effectiveOnline]
  );

  // Sync locally saved operations when returning online (verifies real connection first)
  const syncNow = useCallback(() => {
    void (async () => {
      setIsSyncing(true);
      const reachable = await checkConnectivity();
      if (!reachable) {
        setIsSyncing(false);
        pushToast({
          title: 'Still Offline',
          description: 'No internet connection detected. Operations remain saved locally.',
          tone: 'warning',
        });
        return;
      }

      setTimeout(() => {
        setState((prev) => {
          const syncedCount = prev.syncQueue.filter((q) => q.status === 'queued').length;
          const nowIso = new Date().toISOString();
          const next: AveronState = {
            ...prev,
            lastSyncedAt: nowIso,
            syncQueue: prev.syncQueue.map((q) => ({ ...q, status: 'synced' })),
          };
          savePersistedState(next);
          if (channelRef.current) {
            try {
              channelRef.current.postMessage({ type: 'STATE_SYNC', payload: next });
            } catch {
              // Ignore
            }
          }
          if (syncedCount > 0) {
            pushToast({
              title: 'Sync Complete',
              description: `${syncedCount} offline operation${syncedCount > 1 ? 's' : ''} synchronized.`,
              tone: 'success',
            });
          } else {
            pushToast({
              title: 'Workspace Up to Date',
              description: 'All operations are synchronized.',
              tone: 'info',
            });
          }
          return next;
        });
        setIsSyncing(false);
      }, 450);
    })();
  }, [checkConnectivity, pushToast]);

  // Auto-sync when connectivity comes back online with queued items
  useEffect(() => {
    if (!effectiveOnline || !hydrated) return;
    const hasQueued = state.syncQueue.some((q) => q.status === 'queued');
    if (!hasQueued || isSyncing) return;

    const timer = setTimeout(() => {
      syncNow();
    }, 200);
    return () => clearTimeout(timer);
  }, [effectiveOnline, hydrated, state.syncQueue, isSyncing, syncNow]);

  const resetDemoData = useCallback(() => {
    const fresh = createInitialAveronState();
    setState(fresh);
    clearPersistedState().then(() => savePersistedState(fresh));
    pushToast({
      title: 'Demo Workspace Reset',
      description: 'Restored default event metrics, orders, and cash sessions.',
      tone: 'info',
    });
  }, [pushToast]);

  const setActiveRole = useCallback(
    (role: Role) => {
      commitState((prev) => ({ ...prev, activeRole: role }));
    },
    [commitState]
  );

  const setActiveEventId = useCallback(
    (eventId: string) => {
      commitState((prev) => ({ ...prev, activeEventId: eventId }));
    },
    [commitState]
  );

  const createOrder = useCallback(
    (input: CreateOrderInput): OrderTransaction => {
      const subtotal = input.items.reduce((acc, i) => acc + i.unitPrice * i.qty, 0);
      const total = Math.max(0, subtotal - input.discountAmount);
      const refNum = 9489 + state.orders.length;
      const ticketNum = state.nextTicketNumber || 1;
      const bar = state.bars.find((b) => b.id === input.barId) || state.bars[0];
      const cashier =
        state.team.find((m) => m.role === 'cashier' && m.assignedEventId === state.activeEventId) ||
        state.team.find((m) => m.role === 'cashier') ||
        state.team[0];

      const paymentStatus: PaymentStatus = input.simulateFailure
        ? 'Failed'
        : input.simulatePending
          ? 'Pending'
          : 'Completed';

      const activeCashSession = state.cashSessions.find(
        (s) => s.status === 'open' && s.cashierId === cashier.id
      );

      const newOrder: OrderTransaction = {
        id: `ord-${Date.now()}`,
        reference: `TX-${refNum}`,
        ticketCode: `Ticket ${ticketNum}`,
        eventId: state.activeEventId,
        barId: bar.id,
        barName: bar.name,
        items: input.items,
        subtotal,
        discountAmount: input.discountAmount,
        discountReason: input.discountReason,
        total,
        paymentMethod: input.paymentMethod,
        paymentStatus,
        fulfillmentStatus: 'Pending',
        cashierId: cashier.id,
        cashierName: cashier.name,
        createdAt: new Date().toISOString(),
        sessionId: activeCashSession?.id,
        offlineCreated: !effectiveOnline,
      };

      commitState(
        (prev) => {
          // Deduct stock if payment succeeded
          const updatedProducts =
            paymentStatus === 'Completed'
              ? prev.products.map((p) => {
                  const ordered = input.items.find((i) => i.productId === p.id);
                  if (!ordered) return p;
                  const nextStock = Math.max(0, p.stock - ordered.qty);
                  return {
                    ...p,
                    stock: nextStock,
                    isOutOfStock: nextStock === 0 ? true : p.isOutOfStock,
                  };
                })
              : prev.products;

          // Update open cash register if paid in Cash
          const updatedSessions =
            paymentStatus === 'Completed' && input.paymentMethod === 'Cash' && activeCashSession
              ? prev.cashSessions.map((s) => {
                  if (s.id !== activeCashSession.id) return s;
                  const nextCashSales = s.cashSales + total;
                  const nextTheoretical = s.initialFloat + nextCashSales + s.inflows - s.outflows;
                  return {
                    ...s,
                    cashSales: nextCashSales,
                    theoreticalBalance: nextTheoretical,
                  };
                })
              : prev.cashSessions;

          // Update cashier metrics
          const updatedTeam = prev.team.map((m) =>
            m.id === cashier.id
              ? { ...m, ordersHandled: m.ordersHandled + 1, lastActiveAt: new Date().toISOString() }
              : m
          );

          // Update latest hourly point
          const updatedSeries = prev.hourlySeries.map((pt, idx) =>
            idx === prev.hourlySeries.length - 1
              ? {
                  ...pt,
                  sales: paymentStatus === 'Completed' ? pt.sales + total : pt.sales,
                  orders: pt.orders + 1,
                  returnsOrFailed: paymentStatus === 'Failed' ? pt.returnsOrFailed + 1 : pt.returnsOrFailed,
                }
              : pt
          );

          const itemSummary = input.items.map((i) => `${i.qty}x ${i.name}`).join(', ');
          const newNotif: AppNotification =
            paymentStatus === 'Completed'
              ? {
                  id: `ntf-${Date.now()}`,
                  targetRoles: ['bartender', 'manager'],
                  title: `New Bar Order ${newOrder.ticketCode}`,
                  message: `${itemSummary} routed to ${bar.name} (${input.paymentMethod}).`,
                  category: 'order',
                  severity: 'info',
                  read: false,
                  createdAt: new Date().toISOString(),
                }
              : {
                  id: `ntf-${Date.now()}`,
                  targetRoles: ['cashier', 'manager'],
                  title: `Payment ${paymentStatus}: ${newOrder.reference}`,
                  message: `${input.paymentMethod} transaction did not clear for ${newOrder.ticketCode}.`,
                  category: 'payment',
                  severity: paymentStatus === 'Failed' ? 'error' : 'warning',
                  read: false,
                  createdAt: new Date().toISOString(),
                };

          return {
            ...prev,
            nextTicketNumber: (prev.nextTicketNumber || 1) + 1,
            orders: [newOrder, ...prev.orders],
            products: updatedProducts,
            cashSessions: updatedSessions,
            team: updatedTeam,
            hourlySeries: updatedSeries,
            notifications: [newNotif, ...prev.notifications],
          };
        },
        {
          action: 'CREATE_ORDER',
          entity: newOrder.reference,
          summary: `${newOrder.ticketCode} · ${newOrder.paymentMethod} (${paymentStatus})`,
        }
      );

      if (paymentStatus === 'Completed') {
        pushToast({
          title: `Order ${newOrder.ticketCode} Sent to ${bar.name}`,
          description: effectiveOnline
            ? `Payment confirmed (${input.paymentMethod}). Bartender queue & stock updated live.`
            : 'Saved offline. Queued for synchronization when online.',
          tone: 'success',
        });
      } else {
        pushToast({
          title: `Transaction ${newOrder.reference} ${paymentStatus}`,
          description: 'Logged in Cashier alerts for follow-up.',
          tone: paymentStatus === 'Failed' ? 'error' : 'warning',
        });
      }

      return newOrder;
    },
    [state.orders.length, state.nextTicketNumber, state.bars, state.team, state.activeEventId, state.cashSessions, commitState, effectiveOnline, pushToast]
  );

  const retryOrderPayment = useCallback(
    (orderId: string, method: PaymentMethod) => {
      commitState(
        (prev) => {
          const target = prev.orders.find((o) => o.id === orderId);
          if (!target || target.paymentStatus === 'Completed') return prev;

          const updatedOrders = prev.orders.map((o) =>
            o.id === orderId
              ? { ...o, paymentMethod: method, paymentStatus: 'Completed' as PaymentStatus }
              : o
          );

          const updatedProducts = prev.products.map((p) => {
            const ordered = target.items.find((i) => i.productId === p.id);
            if (!ordered) return p;
            const nextStock = Math.max(0, p.stock - ordered.qty);
            return { ...p, stock: nextStock, isOutOfStock: nextStock === 0 };
          });

          const updatedSessions =
            method === 'Cash'
              ? prev.cashSessions.map((s) => {
                  if (s.status !== 'open' || s.cashierId !== target.cashierId) return s;
                  const nextSales = s.cashSales + target.total;
                  return {
                    ...s,
                    cashSales: nextSales,
                    theoreticalBalance: s.initialFloat + nextSales + s.inflows - s.outflows,
                  };
                })
              : prev.cashSessions;

          const notif: AppNotification = {
            id: `ntf-${Date.now()}`,
            targetRoles: ['bartender', 'cashier'],
            title: `Payment Recovered: ${target.ticketCode}`,
            message: `${target.reference} cleared via ${method}. Dispatched to ${target.barName}.`,
            category: 'order',
            severity: 'success',
            read: false,
            createdAt: new Date().toISOString(),
          };

          return {
            ...prev,
            orders: updatedOrders,
            products: updatedProducts,
            cashSessions: updatedSessions,
            notifications: [notif, ...prev.notifications],
          };
        },
        { action: 'RETRY_PAYMENT', entity: orderId, summary: `Recovered payment via ${method}` }
      );
      pushToast({
        title: 'Payment Confirmed',
        description: 'Order automatically dispatched to bar preparation queue.',
        tone: 'success',
      });
    },
    [commitState, pushToast]
  );

  const requestOrderRefund = useCallback(
    (orderId: string) => {
      commitState(
        (prev) => {
          const order = prev.orders.find((o) => o.id === orderId);
          if (!order) return prev;
          const notif: AppNotification = {
            id: `ntf-${Date.now()}`,
            targetRoles: ['manager', 'owner'],
            title: `Refund Authorization Needed (${order.reference})`,
            message: `Cashier requested refund for ticket ${order.ticketCode}.`,
            category: 'payment',
            severity: 'warning',
            read: false,
            createdAt: new Date().toISOString(),
          };
          return {
            ...prev,
            orders: prev.orders.map((o) =>
              o.id === orderId ? { ...o, refundRequested: true } : o
            ),
            notifications: [notif, ...prev.notifications],
          };
        },
        { action: 'REQUEST_REFUND', entity: orderId, summary: 'Requested manager refund approval' }
      );
      pushToast({
        title: 'Refund Request Sent',
        description: 'Waiting for Event Manager or Owner authorization.',
        tone: 'info',
      });
    },
    [commitState, pushToast]
  );

  const authorizeOrderRefund = useCallback(
    (orderId: string, authorizerName: string) => {
      commitState(
        (prev) => {
          const order = prev.orders.find((o) => o.id === orderId);
          if (!order || order.paymentStatus === 'Refunded') return prev;
          const updatedSessions =
            order.paymentMethod === 'Cash'
              ? prev.cashSessions.map((s) => {
                  if (s.status !== 'open' || s.cashierId !== order.cashierId) return s;
                  const nextSales = Math.max(0, s.cashSales - order.total);
                  return {
                    ...s,
                    cashSales: nextSales,
                    theoreticalBalance: s.initialFloat + nextSales + s.inflows - s.outflows,
                  };
                })
              : prev.cashSessions;

          const notif: AppNotification = {
            id: `ntf-${Date.now()}`,
            targetRoles: ['cashier'],
            title: `Refund Authorized: ${order.reference}`,
            message: `${authorizerName} approved refund for ${order.ticketCode}.`,
            category: 'payment',
            severity: 'info',
            read: false,
            createdAt: new Date().toISOString(),
          };

          return {
            ...prev,
            orders: prev.orders.map((o) =>
              o.id === orderId
                ? {
                    ...o,
                    paymentStatus: 'Refunded',
                    refundRequested: false,
                    refundAuthorizedBy: authorizerName,
                  }
                : o
            ),
            cashSessions: updatedSessions,
            notifications: [notif, ...prev.notifications],
          };
        },
        { action: 'AUTHORIZE_REFUND', entity: orderId, summary: `Refund authorized by ${authorizerName}` }
      );
      pushToast({
        title: 'Refund Authorized',
        description: 'Transaction status updated to Refunded.',
        tone: 'success',
      });
    },
    [commitState, pushToast]
  );

  const validateTicketPickup = useCallback(
    (orderId: string) => {
      if (!hasPermission(state.activeRole, 'cashier:operate')) {
        pushToast({
          title: 'Access Denied',
          description: 'Staff members are not permitted to validate customer tickets.',
          tone: 'error',
        });
        return;
      }
      commitState(
        (prev) => ({
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId
              ? { ...o, fulfillmentStatus: 'Picked Up', pickedUpAt: new Date().toISOString() }
              : o
          ),
        }),
        { action: 'TICKET_PICKUP', entity: orderId, summary: 'Ticket validated & picked up' }
      );
      pushToast({
        title: 'Ticket Validated',
        description: 'Order marked as Picked Up across Cashier and Bartender.',
        tone: 'success',
      });
    },
    [state.activeRole, commitState, pushToast]
  );

  const openCashSession = useCallback(
    (initialFloat: number) => {
      commitState(
        (prev) => {
          const cashier = prev.team.find((m) => m.role === 'cashier') || prev.team[0];
          const newSession: CashRegisterSession = {
            id: `ses-${Date.now()}`,
            cashierId: cashier.id,
            cashierName: cashier.name,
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
          return {
            ...prev,
            cashSessions: [newSession, ...prev.cashSessions],
          };
        },
        { action: 'OPEN_REGISTER', entity: 'CashRegister', summary: `Opened drawer with ${initialFloat} F` }
      );
      pushToast({
        title: 'Cash Register Opened',
        description: 'Shift cash drawer is now active and tracking cash sales.',
        tone: 'success',
      });
    },
    [commitState, pushToast]
  );

  const recordCashMovement = useCallback(
    (type: 'in' | 'out', amount: number, reason: string, authorizedBy: string) => {
      commitState(
        (prev) => {
          const openSession = prev.cashSessions.find((s) => s.status === 'open');
          if (!openSession) return prev;
          const movement = {
            id: `mov-${Date.now()}`,
            type,
            amount,
            reason,
            authorizedBy,
            createdAt: new Date().toISOString(),
          };
          const inflows = type === 'in' ? openSession.inflows + amount : openSession.inflows;
          const outflows = type === 'out' ? openSession.outflows + amount : openSession.outflows;
          const theoreticalBalance =
            openSession.initialFloat + openSession.cashSales + inflows - outflows;

          return {
            ...prev,
            cashSessions: prev.cashSessions.map((s) =>
              s.id === openSession.id
                ? {
                    ...s,
                    inflows,
                    outflows,
                    theoreticalBalance,
                    movements: [movement, ...s.movements],
                  }
                : s
            ),
          };
        },
        { action: 'CASH_MOVEMENT', entity: 'CashRegister', summary: `${type.toUpperCase()} ${amount} F · ${reason}` }
      );
      pushToast({
        title: type === 'in' ? 'Cash Inflow Recorded' : 'Cash Outflow Recorded',
        description: 'Theoretical register balance recalculated.',
        tone: 'info',
      });
    },
    [commitState, pushToast]
  );

  const closeCashSession = useCallback(
    (countedCash: number, notes: string) => {
      commitState(
        (prev) => {
          const openSession = prev.cashSessions.find((s) => s.status === 'open');
          if (!openSession) return prev;
          const variance = countedCash - openSession.theoreticalBalance;

          const notifs =
            variance !== 0
              ? [
                  {
                    id: `ntf-${Date.now()}`,
                    targetRoles: ['manager', 'owner'] as Role[],
                    title: `Cash Register Variance (${variance > 0 ? '+' : ''}${variance} F)`,
                    message: `${openSession.cashierName} closed drawer with counted ${countedCash} F vs theoretical ${openSession.theoreticalBalance} F.`,
                    category: 'cash' as const,
                    severity: 'warning' as const,
                    read: false,
                    createdAt: new Date().toISOString(),
                  },
                  ...prev.notifications,
                ]
              : prev.notifications;

          return {
            ...prev,
            cashSessions: prev.cashSessions.map((s) =>
              s.id === openSession.id
                ? {
                    ...s,
                    status: 'closed',
                    closedAt: new Date().toISOString(),
                    countedCash,
                    variance,
                    notes,
                  }
                : s
            ),
            notifications: notifs,
          };
        },
        { action: 'CLOSE_REGISTER', entity: 'CashRegister', summary: `Closed drawer · counted ${countedCash} F` }
      );
      pushToast({
        title: 'Cash Session Closed & Archived',
        description: 'Reconciliation snapshot saved to Cash History and Manager reports.',
        tone: 'success',
      });
    },
    [commitState, pushToast]
  );

  const acceptOrder = useCallback(
    (orderId: string) => {
      commitState(
        (prev) => {
          const bartender = prev.team.find((m) => m.role === 'bartender') || prev.team[0];
          return {
            ...prev,
            orders: prev.orders.map((o) =>
              o.id === orderId
                ? {
                    ...o,
                    fulfillmentStatus: 'Accepted',
                    bartenderId: bartender.id,
                    bartenderName: bartender.name,
                    acceptedAt: new Date().toISOString(),
                  }
                : o
            ),
          };
        },
        { action: 'ACCEPT_ORDER', entity: orderId, summary: 'Bartender accepted order' }
      );
    },
    [commitState]
  );

  const startOrderPrep = useCallback(
    (orderId: string) => {
      commitState(
        (prev) => {
          const bartender = prev.team.find((m) => m.role === 'bartender') || prev.team[0];
          return {
            ...prev,
            orders: prev.orders.map((o) =>
              o.id === orderId
                ? {
                    ...o,
                    fulfillmentStatus: 'Preparing',
                    bartenderId: o.bartenderId || bartender.id,
                    bartenderName: o.bartenderName || bartender.name,
                    acceptedAt: o.acceptedAt || new Date().toISOString(),
                    prepStartedAt: new Date().toISOString(),
                  }
                : o
            ),
          };
        },
        { action: 'START_PREP', entity: orderId, summary: 'Bartender started preparation' }
      );
    },
    [commitState]
  );

  const markOrderReady = useCallback(
    (orderId: string) => {
      commitState(
        (prev) => {
          const order = prev.orders.find((o) => o.id === orderId);
          if (!order) return prev;
          const bartender = prev.team.find((m) => m.role === 'bartender') || prev.team[0];
          const notif: AppNotification = {
            id: `ntf-${Date.now()}`,
            targetRoles: ['cashier', 'staff', 'manager'],
            title: `Order ${order.ticketCode} Ready for Pickup`,
            message: `${order.barName} finished preparing ${order.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}.`,
            category: 'order',
            severity: 'success',
            read: false,
            createdAt: new Date().toISOString(),
          };
          return {
            ...prev,
            orders: prev.orders.map((o) =>
              o.id === orderId
                ? {
                    ...o,
                    fulfillmentStatus: 'Ready',
                    readyAt: new Date().toISOString(),
                    bartenderId: o.bartenderId || bartender.id,
                    bartenderName: o.bartenderName || bartender.name,
                  }
                : o
            ),
            team: prev.team.map((m) =>
              m.id === (order.bartenderId || bartender.id)
                ? { ...m, ordersHandled: m.ordersHandled + 1, lastActiveAt: new Date().toISOString() }
                : m
            ),
            notifications: [notif, ...prev.notifications],
          };
        },
        { action: 'ORDER_READY', entity: orderId, summary: 'Order marked Ready for pickup' }
      );
      pushToast({
        title: 'Order Marked Ready',
        description: 'Cashier and Pickup Staff notified in real time.',
        tone: 'success',
      });
    },
    [commitState, pushToast]
  );

  const reportProductStock = useCallback(
    (
      productId: string,
      proposedQty: number,
      reason: string,
      type: 'adjustment' | 'rupture' | 'anomaly'
    ) => {
      commitState(
        (prev) => {
          const prod = prev.products.find((p) => p.id === productId);
          if (!prod) return prev;
          const bar = prev.bars.find((b) => b.id === prod.barId);
          const actor = prev.team.find((m) => m.role === prev.activeRole) || prev.team[0];
          const delta = Math.abs(proposedQty - prod.stock);
          const requiresOwner = delta >= 15 || prod.price >= 50000;

          const req: StockAdjustmentRequest = {
            id: `adj-${Date.now()}`,
            productId: prod.id,
            productName: prod.name,
            barId: prod.barId,
            barName: bar?.name || 'Bar Station',
            currentQty: prod.stock,
            proposedQty,
            reason,
            type,
            requiresOwner,
            status: 'Pending',
            requestedBy: actor.name,
            requestedRole: prev.activeRole,
            createdAt: new Date().toISOString(),
          };

          // Immediate out-of-stock flag if bartender declares rupture
          const updatedProducts =
            type === 'rupture'
              ? prev.products.map((p) =>
                  p.id === productId ? { ...p, stock: 0, isOutOfStock: true } : p
                )
              : prev.products;

          const notif: AppNotification = {
            id: `ntf-${Date.now()}`,
            targetRoles: requiresOwner ? ['owner', 'manager', 'cashier'] : ['manager', 'cashier'],
            title:
              type === 'rupture'
                ? `Out-of-Stock Alert: ${prod.name}`
                : type === 'anomaly'
                  ? `Stock Anomaly Flagged: ${prod.name}`
                  : `Stock Adjustment Proposed: ${prod.name}`,
            message: `${actor.name} (${prev.activeRole}) reported ${proposedQty} units · ${reason}`,
            category: 'stock',
            severity: type === 'rupture' ? 'error' : 'warning',
            read: false,
            createdAt: new Date().toISOString(),
          };

          return {
            ...prev,
            products: updatedProducts,
            stockAdjustments: [req, ...prev.stockAdjustments],
            notifications: [notif, ...prev.notifications],
          };
        },
        { action: 'STOCK_REPORT', entity: productId, summary: `${type}: ${reason}` }
      );
      pushToast({
        title: type === 'rupture' ? 'Out-of-Stock Broadcasted' : 'Stock Report Submitted',
        description: 'Visible immediately to POS Cashiers, Managers & Owner.',
        tone: type === 'rupture' ? 'warning' : 'info',
      });
    },
    [commitState, pushToast]
  );

  const reviewStockAdjustment = useCallback(
    (adjustmentId: string, decision: 'Approved' | 'Rejected') => {
      commitState(
        (prev) => {
          const adj = prev.stockAdjustments.find((a) => a.id === adjustmentId);
          if (!adj || adj.status !== 'Pending') return prev;
          const reviewer = prev.team.find((m) => m.role === prev.activeRole)?.name || 'Supervisor';

          const updatedProducts =
            decision === 'Approved'
              ? prev.products.map((p) =>
                  p.id === adj.productId
                    ? {
                        ...p,
                        stock: adj.proposedQty,
                        isOutOfStock: adj.proposedQty === 0,
                      }
                    : p
                )
              : prev.products;

          return {
            ...prev,
            products: updatedProducts,
            stockAdjustments: prev.stockAdjustments.map((a) =>
              a.id === adjustmentId ? { ...a, status: decision, reviewedBy: reviewer } : a
            ),
          };
        },
        { action: 'REVIEW_STOCK', entity: adjustmentId, summary: `Stock adjustment ${decision}` }
      );
      pushToast({
        title: `Stock Adjustment ${decision}`,
        description: decision === 'Approved' ? 'Inventory counts updated across all bars.' : 'Adjustment rejected.',
        tone: decision === 'Approved' ? 'success' : 'info',
      });
    },
    [commitState, pushToast]
  );

  const createIncident = useCallback(
    (title: string, severity: 'Low' | 'Medium' | 'High', barId: string | undefined, notes: string) => {
      commitState(
        (prev) => {
          const actor = prev.team.find((m) => m.role === prev.activeRole)?.name || 'Event Manager';
          const inc: IncidentReport = {
            id: `inc-${Date.now()}`,
            eventId: prev.activeEventId,
            barId,
            title,
            severity,
            status: 'Open',
            reportedBy: actor,
            createdAt: new Date().toISOString(),
            notes,
          };
          return {
            ...prev,
            incidents: [inc, ...prev.incidents],
          };
        },
        { action: 'CREATE_INCIDENT', entity: 'Incident', summary: title }
      );
      pushToast({
        title: 'Incident Logged',
        description: 'Added to operational supervision log.',
        tone: 'warning',
      });
    },
    [commitState, pushToast]
  );

  const resolveIncident = useCallback(
    (incidentId: string) => {
      commitState(
        (prev) => ({
          ...prev,
          incidents: prev.incidents.map((i) =>
            i.id === incidentId ? { ...i, status: 'Resolved' } : i
          ),
        }),
        { action: 'RESOLVE_INCIDENT', entity: incidentId, summary: 'Marked incident resolved' }
      );
    },
    [commitState]
  );

  const proposeEventClosure = useCallback(
    (eventId: string) => {
      commitState(
        (prev) => {
          const managerName = prev.team.find((m) => m.role === 'manager')?.name || 'Event Manager';
          const evt = prev.events.find((e) => e.id === eventId);
          const notif: AppNotification = {
            id: `ntf-${Date.now()}`,
            targetRoles: ['owner'],
            title: `Event Closure Proposed: ${evt?.name || ''}`,
            message: `${managerName} proposed final closure. Owner approval required to lock event.`,
            category: 'system',
            severity: 'warning',
            read: false,
            createdAt: new Date().toISOString(),
          };
          return {
            ...prev,
            events: prev.events.map((e) =>
              e.id === eventId ? { ...e, status: 'Closure Proposed', proposedBy: managerName } : e
            ),
            notifications: [notif, ...prev.notifications],
          };
        },
        { action: 'PROPOSE_CLOSURE', entity: eventId, summary: 'Manager proposed event closure' }
      );
      pushToast({
        title: 'Closure Proposal Sent',
        description: 'Awaiting final Owner confirmation.',
        tone: 'info',
      });
    },
    [commitState, pushToast]
  );

  const confirmEventClosure = useCallback(
    (eventId: string) => {
      commitState(
        (prev) => {
          const ownerName = prev.team.find((m) => m.role === 'owner')?.name || 'Owner';
          return {
            ...prev,
            events: prev.events.map((e) =>
              e.id === eventId ? { ...e, status: 'Closed', closedBy: ownerName } : e
            ),
          };
        },
        { action: 'CONFIRM_CLOSURE', entity: eventId, summary: 'Owner confirmed final event closure' }
      );
      pushToast({
        title: 'Event Finalized & Closed',
        description: 'Final reports locked and archived.',
        tone: 'success',
      });
    },
    [commitState, pushToast]
  );

  const addTeamMember = useCallback(
    (name: string, email: string, role: Role, barId?: string) => {
      commitState(
        (prev) => {
          const member: TeamMember = {
            id: `usr-${Date.now()}`,
            name,
            email,
            role,
            assignedEventId: prev.activeEventId,
            assignedBarId: barId,
            status: 'Active',
            ordersHandled: 0,
            avgSpeedSeconds: 0,
            lastActiveAt: new Date().toISOString(),
          };
          return { ...prev, team: [member, ...prev.team] };
        },
        { action: 'INVITE_MEMBER', entity: email, summary: `Added ${name} as ${role}` }
      );
      pushToast({ title: 'Team Member Added', description: `${name} assigned to active event.`, tone: 'success' });
    },
    [commitState, pushToast]
  );

  const updateTeamMemberRole = useCallback(
    (memberId: string, role: Role, barId?: string) => {
      commitState(
        (prev) => ({
          ...prev,
          team: prev.team.map((m) =>
            m.id === memberId ? { ...m, role, assignedBarId: barId ?? m.assignedBarId } : m
          ),
        }),
        { action: 'UPDATE_ROLE', entity: memberId, summary: `Changed role to ${role}` }
      );
    },
    [commitState]
  );

  const removeTeamMember = useCallback(
    (memberId: string) => {
      commitState(
        (prev) => ({
          ...prev,
          team: prev.team.filter((m) => m.id !== memberId),
        }),
        { action: 'REMOVE_MEMBER', entity: memberId, summary: 'Removed member from organization' }
      );
    },
    [commitState]
  );

  const addBarStation = useCallback(
    (name: string, zone: string, capacityPerHour: number) => {
      commitState(
        (prev) => {
          const bar: BarStation = {
            id: `bar-${Date.now()}`,
            eventId: prev.activeEventId,
            name,
            zone,
            status: 'Active',
            capacityPerHour,
          };
          return { ...prev, bars: [...prev.bars, bar] };
        },
        { action: 'ADD_BAR', entity: name, summary: `Created bar station ${name}` }
      );
      pushToast({ title: 'Bar Station Created', description: `${name} is now active.`, tone: 'success' });
    },
    [commitState, pushToast]
  );

  const upsertProduct = useCallback(
    (product: Omit<Product, 'id'> & { id?: string }) => {
      commitState(
        (prev) => {
          const resolvedImage =
            product.imageUrl?.trim() || getDefaultProductImage(product.id, product.category);
          if (product.id) {
            return {
              ...prev,
              products: prev.products.map((p) =>
                p.id === product.id
                  ? { ...p, ...product, id: product.id, imageUrl: resolvedImage }
                  : p
              ),
            };
          }
          const created: Product = {
            ...product,
            id: `prd-${Date.now()}`,
            imageUrl: resolvedImage,
          };
          return { ...prev, products: [created, ...prev.products] };
        },
        { action: 'UPSERT_PRODUCT', entity: product.name, summary: `${product.name} (${product.price} F)` }
      );
      pushToast({ title: 'Catalog Updated', description: `${product.name} saved.`, tone: 'success' });
    },
    [commitState, pushToast]
  );

  const createEvent = useCallback(
    (name: string, venue: string, dateLabel: string, targetRevenue: number) => {
      const id = `evt-${Date.now()}`;
      commitState(
        (prev) => {
          const evt: EventRecord = {
            id,
            name,
            venue,
            dateLabel,
            status: 'Active',
            targetRevenue,
          };
          return { ...prev, events: [evt, ...prev.events], activeEventId: id };
        },
        { action: 'CREATE_EVENT', entity: name, summary: `Created event ${name}` }
      );
      pushToast({ title: 'Event Created', description: `${name} is now the active workspace.`, tone: 'success' });
    },
    [commitState, pushToast]
  );

  const getCurrentActor = useCallback((s: AveronState) => {
    return s.team.find((m) => m.role === s.activeRole) || s.team[0];
  }, []);

  const appendAudit = (
    prev: AveronState,
    entry: Omit<AuditLogEntry, 'id' | 'createdAt'>
  ): AuditLogEntry[] => {
    const newEntry: AuditLogEntry = {
      ...entry,
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: new Date().toISOString(),
    };
    return [newEntry, ...prev.auditLogs].slice(0, 120);
  };

  const setDutyStatus = useCallback(
    (status: DutyStatus) => {
      commitState(
        (prev) => {
          const actor = getCurrentActor(prev);
          if (!actor) return prev;
          return {
            ...prev,
            team: prev.team.map((m) =>
              m.id === actor.id
                ? {
                    ...m,
                    dutyStatus: status,
                    status: status === 'On Duty' ? 'Active' : 'On Break',
                    lastActiveAt: new Date().toISOString(),
                  }
                : m
            ),
            auditLogs: appendAudit(prev, {
              action: 'DUTY_STATUS_CHANGED',
              actorId: actor.id,
              actorName: actor.name,
              actorRole: prev.activeRole,
              entityType: 'profile',
              entityId: actor.id,
              summary: `${actor.name} switched duty status to ${status}.`,
            }),
          };
        },
        { action: 'DUTY_STATUS', entity: 'Staff', summary: `Duty status: ${status}` }
      );
      pushToast({
        title: `Duty Status: ${status}`,
        description: status === 'On Duty' ? 'You are now visible as active on the floor.' : 'Marked off duty / on break.',
        tone: status === 'On Duty' ? 'success' : 'info',
      });
    },
    [commitState, getCurrentActor, pushToast]
  );

  const updateStaffTaskStatus = useCallback(
    (taskId: string, status: TaskStatus) => {
      const actor = getCurrentActor(state);
      const targetTask = state.staffTasks.find((t) => t.id === taskId);
      const check = canStaffModifyTask(state.activeRole, actor.id, targetTask);

      if (!check.allowed) {
        commitState((prev) => ({
          ...prev,
          auditLogs: appendAudit(prev, {
            action: 'SECURITY_DENIED_TASK_UPDATE',
            actorId: actor.id,
            actorName: actor.name,
            actorRole: prev.activeRole,
            entityType: 'security',
            entityId: taskId,
            summary: check.reason || 'Unauthorized task update attempt blocked.',
          }),
        }));
        pushToast({
          title: 'Action Blocked',
          description: check.reason || 'You are not authorized to update this task.',
          tone: 'error',
        });
        return;
      }

      if (status === 'Cancelled' && state.activeRole === 'staff') {
        pushToast({
          title: 'Action Denied',
          description: 'Only a Manager or Party Owner can cancel an assigned task.',
          tone: 'error',
        });
        return;
      }

      commitState(
        (prev) => {
          const nowIso = new Date().toISOString();
          const current = prev.staffTasks.find((t) => t.id === taskId);
          if (!current) return prev;

          const nextApproval =
            status === 'Completed'
              ? current.requiresApproval
                ? 'Pending Review'
                : 'Not Required'
              : current.approvalStatus;

          const notif: AppNotification | null =
            status === 'Completed'
              ? {
                  id: `ntf-${Date.now()}`,
                  targetRoles: ['manager', 'owner'],
                  title: current.requiresApproval
                    ? `Task Awaiting Review: ${current.title}`
                    : `Task Completed: ${current.title}`,
                  message: `${actor.name} marked this ${current.category} task as Completed.`,
                  category: 'task',
                  severity: current.requiresApproval ? 'warning' : 'success',
                  read: false,
                  createdAt: nowIso,
                  entityType: 'task',
                  entityId: taskId,
                  deepLinkTab: 'tasks',
                }
              : null;

          return {
            ...prev,
            staffTasks: prev.staffTasks.map((t) =>
              t.id === taskId
                ? {
                    ...t,
                    status,
                    approvalStatus: nextApproval,
                    startedAt: status === 'In Progress' ? t.startedAt || nowIso : t.startedAt,
                    completedAt: status === 'Completed' ? nowIso : t.completedAt,
                  }
                : t
            ),
            notifications: notif ? [notif, ...prev.notifications] : prev.notifications,
            auditLogs: appendAudit(prev, {
              action: 'TASK_STATUS_UPDATED',
              actorId: actor.id,
              actorName: actor.name,
              actorRole: prev.activeRole,
              entityType: 'task',
              entityId: taskId,
              summary: `${actor.name} changed "${current.title}" to ${status}.`,
            }),
          };
        },
        { action: 'UPDATE_TASK_STATUS', entity: taskId, summary: `Task status → ${status}` }
      );

      pushToast({
        title: `Task Updated: ${status}`,
        description:
          status === 'Completed' && targetTask?.requiresApproval
            ? 'Submitted for Manager/Owner completion review.'
            : 'Progress synced with management.',
        tone: 'success',
      });
    },
    [state, commitState, getCurrentActor, pushToast]
  );

  const submitTaskReport = useCallback(
    (taskId: string, type: 'problem' | 'assistance', message: string) => {
      const trimmed = message.trim();
      if (!trimmed) return;
      const actor = getCurrentActor(state);
      const targetTask = state.staffTasks.find((t) => t.id === taskId);
      const check = canStaffModifyTask(state.activeRole, actor.id, targetTask);

      if (!check.allowed || !targetTask) {
        pushToast({
          title: 'Report Rejected',
          description: check.reason || 'You can only submit reports on tasks assigned to you.',
          tone: 'error',
        });
        return;
      }

      const report: TaskReport = {
        id: `rep-${Date.now()}`,
        taskId,
        type,
        message: trimmed,
        reportedById: actor.id,
        reportedByName: actor.name,
        createdAt: new Date().toISOString(),
      };

      commitState(
        (prev) => {
          const linkedIssue: OperationalIssue = {
            id: `iss-${Date.now()}`,
            eventId: targetTask.eventId,
            title:
              type === 'problem'
                ? `Task Problem: ${targetTask.title}`
                : `Assistance Needed: ${targetTask.title}`,
            description: trimmed,
            category: type === 'problem' ? 'Operational Difficulty' : 'Assistance Request',
            priority: targetTask.priority === 'Urgent' || type === 'problem' ? 'High' : 'Medium',
            status: 'Open',
            spaceId: targetTask.spaceId,
            location: targetTask.location,
            linkedTaskId: taskId,
            reportedById: actor.id,
            reportedByName: actor.name,
            reportedByRole: prev.activeRole,
            comments: [],
            createdAt: report.createdAt,
            updatedAt: report.createdAt,
          };

          return {
            ...prev,
            staffTasks: prev.staffTasks.map((t) =>
              t.id === taskId ? { ...t, reports: [report, ...t.reports] } : t
            ),
            operationalIssues: [linkedIssue, ...prev.operationalIssues],
            notifications: [
              {
                id: `ntf-${Date.now()}`,
                targetRoles: ['manager', 'owner'],
                title:
                  type === 'problem'
                    ? `Problem Reported: ${targetTask.title}`
                    : `Assistance Requested: ${targetTask.title}`,
                message: `${actor.name}: ${trimmed}`,
                category: 'issue',
                severity: type === 'problem' ? 'error' : 'warning',
                read: false,
                createdAt: report.createdAt,
                entityType: 'issue',
                entityId: linkedIssue.id,
                deepLinkTab: 'issues',
              },
              ...prev.notifications,
            ],
            auditLogs: appendAudit(prev, {
              action: type === 'problem' ? 'TASK_PROBLEM_REPORTED' : 'TASK_ASSISTANCE_REQUESTED',
              actorId: actor.id,
              actorName: actor.name,
              actorRole: prev.activeRole,
              entityType: 'task',
              entityId: taskId,
              summary: `${actor.name} submitted ${type} report on "${targetTask.title}".`,
            }),
          };
        },
        { action: 'TASK_REPORT', entity: taskId, summary: `${type}: ${trimmed}` }
      );

      pushToast({
        title: type === 'problem' ? 'Problem Report Sent' : 'Assistance Requested',
        description: 'Event Manager and Party Owner have been notified.',
        tone: type === 'problem' ? 'warning' : 'info',
      });
    },
    [state, commitState, getCurrentActor, pushToast]
  );

  const markAnnouncementRead = useCallback(
    (announcementId: string) => {
      commitState((prev) => {
        const actor = getCurrentActor(prev);
        if (!actor) return prev;
        return {
          ...prev,
          announcements: prev.announcements.map((a) =>
            a.id === announcementId && !a.readByIds.includes(actor.id)
              ? { ...a, readByIds: [...a.readByIds, actor.id] }
              : a
          ),
        };
      });
    },
    [commitState, getCurrentActor]
  );

  const markAllAnnouncementsRead = useCallback(() => {
    commitState((prev) => {
      const actor = getCurrentActor(prev);
      if (!actor) return prev;
      return {
        ...prev,
        announcements: prev.announcements.map((a) =>
          a.eventId === prev.activeEventId && !a.readByIds.includes(actor.id)
            ? { ...a, readByIds: [...a.readByIds, actor.id] }
            : a
        ),
      };
    });
  }, [commitState, getCurrentActor]);

  const updateStaffProfile = useCallback(
    (updates: { name?: string; phone?: string; avatarUrl?: string | null }) => {
      commitState(
        (prev) => {
          const actor = getCurrentActor(prev);
          if (!actor) return prev;
          // Strict whitelist: Staff CANNOT modify role, permissions, email, event, or categories
          const safeName = updates.name?.trim() || actor.name;
          const safePhone = updates.phone !== undefined ? updates.phone.trim() : actor.phone;
          const safeAvatar =
            updates.avatarUrl === null ? undefined : updates.avatarUrl ?? actor.avatarUrl;
          return {
            ...prev,
            team: prev.team.map((m) =>
              m.id === actor.id
                ? {
                    ...m,
                    name: safeName,
                    phone: safePhone,
                    avatarUrl: safeAvatar,
                  }
                : m
            ),
            auditLogs: appendAudit(prev, {
              action: 'PROFILE_UPDATED',
              actorId: actor.id,
              actorName: safeName,
              actorRole: prev.activeRole,
              entityType: 'profile',
              entityId: actor.id,
              summary: `${safeName} updated permitted personal profile fields.`,
            }),
          };
        },
        { action: 'UPDATE_PROFILE', entity: 'StaffProfile', summary: 'Updated personal profile' }
      );
      pushToast({
        title: 'Profile Updated',
        description: 'Your personal contact details have been saved.',
        tone: 'success',
      });
    },
    [commitState, getCurrentActor, pushToast]
  );

  const updateStaffPreferences = useCallback(
    (prefs: Partial<StaffPreferences>) => {
      if (prefs.language) persistLocale(prefs.language);
      commitState((prev) => ({
        ...prev,
        staffPreferences: { ...prev.staffPreferences, ...prefs },
        rolePreferences: prefs.language
          ? {
              owner: { ...prev.rolePreferences.owner, language: prefs.language },
              manager: { ...prev.rolePreferences.manager, language: prefs.language },
              cashier: { ...prev.rolePreferences.cashier, language: prefs.language },
              bartender: { ...prev.rolePreferences.bartender, language: prefs.language },
              staff: { ...prev.rolePreferences.staff, language: prefs.language },
            }
          : prev.rolePreferences,
      }));
    },
    [commitState]
  );

  // Management-Only Actions (strictly rejected for Staff)
  const createStaffTask = useCallback(
    (input: {
      title: string;
      description: string;
      category: TaskCategory;
      priority: TaskPriority;
      assignedToIds: string[];
      startDate?: string;
      deadline: string;
      instructions?: string;
      location?: string;
      spaceId?: string;
      attachmentUrl?: string;
      requiresApproval?: boolean;
    }): boolean => {
      if (!hasPermission(state.activeRole, 'tasks:create')) {
        const actor = getCurrentActor(state);
        commitState((prev) => ({
          ...prev,
          auditLogs: appendAudit(prev, {
            action: 'SECURITY_DENIED_TASK_CREATE',
            actorId: actor.id,
            actorName: actor.name,
            actorRole: prev.activeRole,
            entityType: 'security',
            entityId: 'staffTasks',
            summary: 'Unauthorized attempt to create a task blocked by RBAC.',
          }),
        }));
        pushToast({
          title: 'Permission Denied',
          description: 'Only Party Owners and Managers can create and assign tasks.',
          tone: 'error',
        });
        return false;
      }

      commitState(
        (prev) => {
          const actor = getCurrentActor(prev);
          const nowIso = new Date().toISOString();
          const newTask: StaffTask = {
            id: `tsk-${Date.now()}`,
            eventId: prev.activeEventId,
            title: input.title.trim(),
            description: input.description.trim(),
            category: input.category,
            priority: input.priority,
            assignedById: actor.id,
            assignedByName: actor.name,
            assignedByRole: prev.activeRole === 'owner' ? 'owner' : 'manager',
            assignedToIds: input.assignedToIds,
            assignedAt: nowIso,
            startDate: input.startDate || nowIso,
            deadline: input.deadline,
            status: 'Pending',
            instructions: input.instructions?.trim(),
            location: input.location?.trim(),
            spaceId: input.spaceId,
            attachmentUrl: input.attachmentUrl,
            requiresApproval: Boolean(input.requiresApproval),
            approvalStatus: 'Not Required',
            reports: [],
            comments: [],
          };
          return {
            ...prev,
            staffTasks: [newTask, ...prev.staffTasks],
            notifications: [
              {
                id: `ntf-${Date.now()}`,
                targetRoles: ['staff'],
                targetMemberIds: input.assignedToIds,
                title: `New Assignment: ${newTask.title}`,
                message: `${actor.name} assigned a ${newTask.priority} ${newTask.category} task.`,
                category: 'task',
                severity: newTask.priority === 'Urgent' ? 'error' : 'info',
                read: false,
                createdAt: nowIso,
                entityType: 'task',
                entityId: newTask.id,
                deepLinkTab: 'tasks',
              },
              ...prev.notifications,
            ],
            auditLogs: appendAudit(prev, {
              action: 'TASK_CREATED',
              actorId: actor.id,
              actorName: actor.name,
              actorRole: prev.activeRole,
              entityType: 'task',
              entityId: newTask.id,
              summary: `Created & assigned "${newTask.title}" (${newTask.category}).`,
            }),
          };
        },
        { action: 'CREATE_TASK', entity: input.title, summary: `Assigned ${input.category} task` }
      );
      pushToast({
        title: 'Task Created & Assigned',
        description: 'Assigned staff members have been notified with a direct link.',
        tone: 'success',
      });
      return true;
    },
    [state, commitState, getCurrentActor, pushToast]
  );

  const updateStaffTask = useCallback(
    (
      taskId: string,
      updates: Partial<
        Pick<
          StaffTask,
          | 'title'
          | 'description'
          | 'category'
          | 'priority'
          | 'assignedToIds'
          | 'startDate'
          | 'deadline'
          | 'instructions'
          | 'location'
          | 'spaceId'
          | 'attachmentUrl'
          | 'requiresApproval'
          | 'status'
        >
      >
    ): boolean => {
      if (!hasPermission(state.activeRole, 'tasks:edit')) {
        pushToast({
          title: 'Permission Denied',
          description: 'Only management can edit or reassign tasks.',
          tone: 'error',
        });
        return false;
      }
      commitState(
        (prev) => {
          const actor = getCurrentActor(prev);
          const existing = prev.staffTasks.find((t) => t.id === taskId);
          if (!existing) return prev;
          const nowIso = new Date().toISOString();
          const deadlineChanged = updates.deadline && updates.deadline !== existing.deadline;
          const reassigned =
            updates.assignedToIds &&
            updates.assignedToIds.join(',') !== existing.assignedToIds.join(',');
          const recipientIds = updates.assignedToIds || existing.assignedToIds;

          const notif: AppNotification = {
            id: `ntf-${Date.now()}`,
            targetRoles: ['staff'],
            targetMemberIds: recipientIds,
            title: reassigned
              ? `Task Reassigned: ${updates.title || existing.title}`
              : deadlineChanged
                ? `Task Deadline Updated: ${updates.title || existing.title}`
                : updates.status === 'Cancelled'
                  ? `Task Cancelled: ${existing.title}`
                  : `Task Updated: ${updates.title || existing.title}`,
            message: `${actor.name} updated this task assignment.`,
            category: 'task',
            severity: updates.status === 'Cancelled' ? 'warning' : 'info',
            read: false,
            createdAt: nowIso,
            entityType: 'task',
            entityId: taskId,
            deepLinkTab: 'tasks',
          };

          return {
            ...prev,
            staffTasks: prev.staffTasks.map((t) => (t.id === taskId ? { ...t, ...updates } : t)),
            notifications: [notif, ...prev.notifications],
            auditLogs: appendAudit(prev, {
              action: 'TASK_UPDATED',
              actorId: actor.id,
              actorName: actor.name,
              actorRole: prev.activeRole,
              entityType: 'task',
              entityId: taskId,
              summary: `${actor.name} updated "${existing.title}".`,
            }),
          };
        },
        { action: 'UPDATE_TASK', entity: taskId, summary: 'Updated task assignment' }
      );
      pushToast({ title: 'Task Updated', description: 'Changes synced with assigned team.', tone: 'success' });
      return true;
    },
    [state.activeRole, commitState, getCurrentActor, pushToast]
  );

  const addTaskComment = useCallback(
    (taskId: string, body: string) => {
      const trimmed = body.trim();
      if (!trimmed) return;
      commitState(
        (prev) => {
          const actor = getCurrentActor(prev);
          const task = prev.staffTasks.find((t) => t.id === taskId);
          if (!task) return prev;
          const nowIso = new Date().toISOString();
          const comment: TaskComment = {
            id: `tcm-${Date.now()}`,
            taskId,
            authorId: actor.id,
            authorName: actor.name,
            authorRole: prev.activeRole,
            body: trimmed,
            createdAt: nowIso,
          };
          const notifyRoles: Role[] =
            prev.activeRole === 'staff' ? ['manager', 'owner'] : ['staff'];
          return {
            ...prev,
            staffTasks: prev.staffTasks.map((t) =>
              t.id === taskId ? { ...t, comments: [...(t.comments || []), comment] } : t
            ),
            notifications: [
              {
                id: `ntf-${Date.now()}`,
                targetRoles: notifyRoles,
                targetMemberIds: prev.activeRole === 'staff' ? undefined : task.assignedToIds,
                title: `New Comment on: ${task.title}`,
                message: `${actor.name}: ${trimmed}`,
                category: 'task',
                severity: 'info',
                read: false,
                createdAt: nowIso,
                entityType: 'task',
                entityId: taskId,
                deepLinkTab: 'tasks',
              },
              ...prev.notifications,
            ],
          };
        },
        { action: 'TASK_COMMENT', entity: taskId, summary: 'Added comment to task' }
      );
    },
    [commitState, getCurrentActor]
  );

  const deleteStaffTask = useCallback(
    (taskId: string): boolean => {
      if (!hasPermission(state.activeRole, 'tasks:delete')) {
        pushToast({
          title: 'Permission Denied',
          description: 'Staff members cannot delete operational tasks.',
          tone: 'error',
        });
        return false;
      }
      commitState((prev) => {
        const actor = getCurrentActor(prev);
        return {
          ...prev,
          staffTasks: prev.staffTasks.filter((t) => t.id !== taskId),
          auditLogs: appendAudit(prev, {
            action: 'TASK_DELETED',
            actorId: actor.id,
            actorName: actor.name,
            actorRole: prev.activeRole,
            entityType: 'task',
            entityId: taskId,
            summary: `Deleted task ${taskId}.`,
          }),
        };
      });
      return true;
    },
    [state.activeRole, commitState, getCurrentActor, pushToast]
  );

  const reviewStaffTaskApproval = useCallback(
    (taskId: string, decision: 'Approved' | 'Changes Requested'): boolean => {
      if (!hasPermission(state.activeRole, 'tasks:approve_completion')) {
        pushToast({
          title: 'Permission Denied',
          description: 'Only management can approve or reopen completed tasks.',
          tone: 'error',
        });
        return false;
      }
      commitState((prev) => {
        const actor = getCurrentActor(prev);
        const target = prev.staffTasks.find((t) => t.id === taskId);
        const nowIso = new Date().toISOString();
        return {
          ...prev,
          staffTasks: prev.staffTasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  approvalStatus: decision,
                  status: decision === 'Changes Requested' ? 'In Progress' : t.status,
                }
              : t
          ),
          notifications: target
            ? [
                {
                  id: `ntf-${Date.now()}`,
                  targetRoles: ['staff'],
                  targetMemberIds: target.assignedToIds,
                  title:
                    decision === 'Approved'
                      ? `Task Approved: ${target.title}`
                      : `Changes Requested: ${target.title}`,
                  message:
                    decision === 'Approved'
                      ? `${actor.name} approved your completed task.`
                      : `${actor.name} reopened this task and requested corrections.`,
                  category: 'task',
                  severity: decision === 'Approved' ? 'success' : 'warning',
                  read: false,
                  createdAt: nowIso,
                  entityType: 'task',
                  entityId: taskId,
                  deepLinkTab: 'tasks',
                },
                ...prev.notifications,
              ]
            : prev.notifications,
          auditLogs: appendAudit(prev, {
            action: 'TASK_APPROVAL_REVIEWED',
            actorId: actor.id,
            actorName: actor.name,
            actorRole: prev.activeRole,
            entityType: 'task',
            entityId: taskId,
            summary: `Marked task ${taskId} as ${decision}.`,
          }),
        };
      });
      pushToast({
        title: decision === 'Approved' ? 'Completion Approved' : 'Corrections Requested',
        description: 'Assigned staff member has been notified.',
        tone: decision === 'Approved' ? 'success' : 'warning',
      });
      return true;
    },
    [state.activeRole, commitState, getCurrentActor, pushToast]
  );

  const publishAnnouncement = useCallback(
    (title: string, body: string, type: AnnouncementType, targetRoles?: Role[]): boolean => {
      if (!hasPermission(state.activeRole, 'announcements:publish')) {
        pushToast({
          title: 'Permission Denied',
          description: 'Staff members cannot publish event announcements.',
          tone: 'error',
        });
        return false;
      }
      commitState((prev) => {
        const actor = getCurrentActor(prev);
        const nowIso = new Date().toISOString();
        const ann: EventAnnouncement = {
          id: `ann-${Date.now()}`,
          eventId: prev.activeEventId,
          title: title.trim(),
          body: body.trim(),
          type,
          targetRoles: targetRoles && targetRoles.length > 0 ? targetRoles : ['staff', 'cashier', 'bartender', 'manager', 'owner'],
          publishedByName: actor.name,
          publishedByRole: prev.activeRole === 'owner' ? 'owner' : 'manager',
          createdAt: nowIso,
          readByIds: [actor.id],
        };
        return {
          ...prev,
          announcements: [ann, ...prev.announcements],
          notifications: [
            {
              id: `ntf-${Date.now()}`,
              targetRoles: ann.targetRoles || ['staff', 'cashier', 'bartender', 'manager'],
              title: `${type === 'Urgent' ? 'URGENT: ' : ''}${ann.title}`,
              message: `${actor.name} published an event announcement.`,
              category: 'announcement',
              severity: type === 'Urgent' ? 'error' : type === 'Schedule Change' ? 'warning' : 'info',
              read: false,
              createdAt: nowIso,
              entityType: 'announcement',
              entityId: ann.id,
              deepLinkTab: 'announcements',
            },
            ...prev.notifications,
          ],
          auditLogs: appendAudit(prev, {
            action: 'ANNOUNCEMENT_PUBLISHED',
            actorId: actor.id,
            actorName: actor.name,
            actorRole: prev.activeRole,
            entityType: 'announcement',
            entityId: ann.id,
            summary: `Published ${type} announcement: "${ann.title}".`,
          }),
        };
      });
      pushToast({
        title: 'Announcement Published',
        description: 'Sent to the selected event team in real time.',
        tone: 'success',
      });
      return true;
    },
    [state.activeRole, commitState, getCurrentActor, pushToast]
  );

  const updateStaffAssignments = useCallback(
    (memberId: string, categories: StaffAssignmentCategory[]): boolean => {
      if (!hasPermission(state.activeRole, 'staff_management:manage')) {
        pushToast({
          title: 'Permission Denied',
          description: 'Only management can change staff assignment categories.',
          tone: 'error',
        });
        return false;
      }
      commitState((prev) => {
        const actor = getCurrentActor(prev);
        return {
          ...prev,
          team: prev.team.map((m) =>
            m.id === memberId ? { ...m, staffCategories: categories } : m
          ),
          auditLogs: appendAudit(prev, {
            action: 'ASSIGNMENT_UPDATED',
            actorId: actor.id,
            actorName: actor.name,
            actorRole: prev.activeRole,
            entityType: 'assignment',
            entityId: memberId,
            summary: `Updated assignment categories to ${categories.join(', ')}.`,
          }),
        };
      });
      pushToast({
        title: 'Assignments Updated',
        description: `Categories set to ${categories.join(', ')}.`,
        tone: 'success',
      });
      return true;
    },
    [state.activeRole, commitState, getCurrentActor, pushToast]
  );

  /* --- Venue Spaces & Interactive Layout Actions --- */
  const upsertEventSpace = useCallback(
    (space: Omit<EventSpace, 'id' | 'eventId' | 'updatedAt'> & { id?: string }): boolean => {
      if (!hasPermission(state.activeRole, 'spaces:manage', state.managerDelegation)) {
        pushToast({
          title: 'Owner Permission Required',
          description: 'Only the Party Owner (or delegated Manager) can edit event spaces.',
          tone: 'error',
        });
        return false;
      }
      commitState(
        (prev) => {
          const actor = getCurrentActor(prev);
          const nowIso = new Date().toISOString();
          const id = space.id || `spc-${Date.now()}`;
          const nextSpace: EventSpace = {
            ...space,
            id,
            eventId: prev.activeEventId,
            mapX: space.mapX ?? 50,
            mapY: space.mapY ?? 50,
            updatedAt: nowIso,
          };
          const exists = prev.eventSpaces.some((s) => s.id === id);
          const nextSpaces = exists
            ? prev.eventSpaces.map((s) => (s.id === id ? nextSpace : s))
            : [...prev.eventSpaces, nextSpace];

          return {
            ...prev,
            eventSpaces: nextSpaces,
            notifications: [
              {
                id: `ntf-${Date.now()}`,
                targetRoles: ['staff', 'manager', 'cashier', 'bartender'],
                title: exists ? `Venue Space Updated: ${nextSpace.name}` : `New Event Space: ${nextSpace.name}`,
                message: `${actor.name} updated instructions for ${nextSpace.name}.`,
                category: 'venue',
                severity: 'info',
                read: false,
                createdAt: nowIso,
                entityType: 'space',
                entityId: id,
                deepLinkTab: prev.activeRole === 'staff' ? 'event_info' : 'spaces',
              },
              ...prev.notifications,
            ],
            auditLogs: appendAudit(prev, {
              action: exists ? 'SPACE_UPDATED' : 'SPACE_CREATED',
              actorId: actor.id,
              actorName: actor.name,
              actorRole: prev.activeRole,
              entityType: 'space',
              entityId: id,
              summary: `${actor.name} ${exists ? 'updated' : 'created'} space "${nextSpace.name}".`,
            }),
          };
        },
        { action: 'UPSERT_SPACE', entity: space.name, summary: `Saved venue space ${space.name}` }
      );
      pushToast({
        title: space.id ? 'Space Updated' : 'Space Created',
        description: 'Venue layout and team notifications updated.',
        tone: 'success',
      });
      return true;
    },
    [state.activeRole, state.managerDelegation, commitState, getCurrentActor, pushToast]
  );

  const deleteEventSpace = useCallback(
    (spaceId: string): boolean => {
      if (!hasPermission(state.activeRole, 'spaces:manage', state.managerDelegation)) {
        pushToast({ title: 'Permission Denied', description: 'Only the Owner can remove spaces.', tone: 'error' });
        return false;
      }
      commitState((prev) => ({
        ...prev,
        eventSpaces: prev.eventSpaces.filter((s) => s.id !== spaceId),
        spaceConnections: prev.spaceConnections.filter(
          (c) => c.fromSpaceId !== spaceId && c.toSpaceId !== spaceId
        ),
      }));
      pushToast({ title: 'Space Removed', description: 'Deleted space and its route connections.', tone: 'info' });
      return true;
    },
    [state.activeRole, state.managerDelegation, commitState, pushToast]
  );

  const setEventFloorPlan = useCallback(
    (imageUrl: string | undefined): boolean => {
      if (!hasPermission(state.activeRole, 'spaces:manage', state.managerDelegation)) {
        pushToast({ title: 'Permission Denied', description: 'Only the Owner can upload the floor plan.', tone: 'error' });
        return false;
      }
      commitState((prev) => ({
        ...prev,
        events: prev.events.map((e) =>
          e.id === prev.activeEventId ? { ...e, floorPlanImageUrl: imageUrl } : e
        ),
      }));
      pushToast({
        title: imageUrl ? 'Floor Plan Uploaded' : 'Floor Plan Cleared',
        description: 'Interactive zone markers remain mapped to the venue layout.',
        tone: 'success',
      });
      return true;
    },
    [state.activeRole, state.managerDelegation, commitState, pushToast]
  );

  const updateSpacePosition = useCallback(
    (spaceId: string, mapX: number, mapY: number): boolean => {
      if (!hasPermission(state.activeRole, 'spaces:manage', state.managerDelegation)) return false;
      const clampedX = Math.max(4, Math.min(96, mapX));
      const clampedY = Math.max(4, Math.min(96, mapY));
      commitState((prev) => ({
        ...prev,
        eventSpaces: prev.eventSpaces.map((s) =>
          s.id === spaceId ? { ...s, mapX: clampedX, mapY: clampedY } : s
        ),
      }));
      return true;
    },
    [state.activeRole, state.managerDelegation, commitState]
  );

  const addSpaceConnection = useCallback(
    (fromSpaceId: string, toSpaceId: string, routeType: SpaceRouteType, label?: string): boolean => {
      if (!hasPermission(state.activeRole, 'spaces:manage', state.managerDelegation)) return false;
      if (fromSpaceId === toSpaceId) return false;
      commitState((prev) => {
        const conn: SpaceConnection = {
          id: `con-${Date.now()}`,
          eventId: prev.activeEventId,
          fromSpaceId,
          toSpaceId,
          routeType,
          label: label?.trim(),
        };
        return { ...prev, spaceConnections: [...prev.spaceConnections, conn] };
      });
      pushToast({ title: 'Route Connected', description: 'Added movement path to venue layout.', tone: 'success' });
      return true;
    },
    [state.activeRole, state.managerDelegation, commitState, pushToast]
  );

  const deleteSpaceConnection = useCallback(
    (connectionId: string): boolean => {
      if (!hasPermission(state.activeRole, 'spaces:manage', state.managerDelegation)) return false;
      commitState((prev) => ({
        ...prev,
        spaceConnections: prev.spaceConnections.filter((c) => c.id !== connectionId),
      }));
      return true;
    },
    [state.activeRole, state.managerDelegation, commitState]
  );

  const assignStaffToSpace = useCallback(
    (spaceId: string, staffIds: string[], responsibleManagerId?: string): boolean => {
      if (!hasPermission(state.activeRole, 'spaces:assign', state.managerDelegation)) {
        pushToast({
          title: 'Permission Required',
          description: 'Space assignment permission is restricted by the Party Owner.',
          tone: 'error',
        });
        return false;
      }
      commitState((prev) => {
        const actor = getCurrentActor(prev);
        const space = prev.eventSpaces.find((s) => s.id === spaceId);
        if (!space) return prev;
        const nowIso = new Date().toISOString();
        const newlyAdded = staffIds.filter((id) => !space.assignedStaffIds.includes(id));
        return {
          ...prev,
          eventSpaces: prev.eventSpaces.map((s) =>
            s.id === spaceId
              ? {
                  ...s,
                  assignedStaffIds: staffIds,
                  responsibleManagerId: responsibleManagerId ?? s.responsibleManagerId,
                  updatedAt: nowIso,
                }
              : s
          ),
          notifications:
            newlyAdded.length > 0
              ? [
                  {
                    id: `ntf-${Date.now()}`,
                    targetRoles: ['staff', 'cashier', 'bartender'],
                    targetMemberIds: newlyAdded,
                    title: `Working Area Assigned: ${space.name}`,
                    message: `${actor.name} assigned you to ${space.name} (${space.location}).`,
                    category: 'venue',
                    severity: 'info',
                    read: false,
                    createdAt: nowIso,
                    entityType: 'space',
                    entityId: spaceId,
                    deepLinkTab: 'event_info',
                  },
                  ...prev.notifications,
                ]
              : prev.notifications,
          auditLogs: appendAudit(prev, {
            action: 'SPACE_ASSIGNMENT_UPDATED',
            actorId: actor.id,
            actorName: actor.name,
            actorRole: prev.activeRole,
            entityType: 'space',
            entityId: spaceId,
            summary: `Updated team assignment for "${space.name}" (${staffIds.length} members).`,
          }),
        };
      });
      pushToast({ title: 'Space Assignment Saved', description: 'Assigned members notified.', tone: 'success' });
      return true;
    },
    [state.activeRole, state.managerDelegation, commitState, getCurrentActor, pushToast]
  );

  const updateManagerDelegation = useCallback(
    (updates: Partial<ManagerDelegatedPermissions>): boolean => {
      if (!hasPermission(state.activeRole, 'delegation:manage')) {
        pushToast({
          title: 'Owner Only',
          description: 'Only the Party Owner can change delegated management permissions.',
          tone: 'error',
        });
        return false;
      }
      commitState((prev) => ({
        ...prev,
        managerDelegation: { ...prev.managerDelegation, ...updates },
      }));
      pushToast({
        title: 'Delegated Permissions Updated',
        description: 'Event Manager operational privileges saved.',
        tone: 'success',
      });
      return true;
    },
    [state.activeRole, commitState, pushToast]
  );

  /* --- Operational Issues Actions --- */
  const createOperationalIssue = useCallback(
    (input: {
      title: string;
      description: string;
      category: IssueCategory;
      priority: TaskPriority;
      spaceId?: string;
      location?: string;
      linkedTaskId?: string;
    }) => {
      commitState(
        (prev) => {
          const actor = getCurrentActor(prev);
          const nowIso = new Date().toISOString();
          const issue: OperationalIssue = {
            id: `iss-${Date.now()}`,
            eventId: prev.activeEventId,
            title: input.title.trim(),
            description: input.description.trim(),
            category: input.category,
            priority: input.priority,
            status: 'Open',
            spaceId: input.spaceId,
            location: input.location?.trim(),
            linkedTaskId: input.linkedTaskId,
            reportedById: actor.id,
            reportedByName: actor.name,
            reportedByRole: prev.activeRole,
            comments: [],
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          return {
            ...prev,
            operationalIssues: [issue, ...prev.operationalIssues],
            notifications: [
              {
                id: `ntf-${Date.now()}`,
                targetRoles: ['manager', 'owner'],
                title: `New Issue: ${issue.title}`,
                message: `${actor.name} (${issue.category}) reported an issue.`,
                category: 'issue',
                severity: issue.priority === 'Urgent' ? 'error' : 'warning',
                read: false,
                createdAt: nowIso,
                entityType: 'issue',
                entityId: issue.id,
                deepLinkTab: 'issues',
              },
              ...prev.notifications,
            ],
            auditLogs: appendAudit(prev, {
              action: 'ISSUE_REPORTED',
              actorId: actor.id,
              actorName: actor.name,
              actorRole: prev.activeRole,
              entityType: 'issue',
              entityId: issue.id,
              summary: `${actor.name} reported "${issue.title}".`,
            }),
          };
        },
        { action: 'CREATE_ISSUE', entity: input.title, summary: `Reported ${input.category} issue` }
      );
      pushToast({ title: 'Issue Reported', description: 'Sent directly to Event Manager and Owner.', tone: 'warning' });
    },
    [commitState, getCurrentActor, pushToast]
  );

  const assignIssue = useCallback(
    (issueId: string, memberId: string): boolean => {
      if (!hasPermission(state.activeRole, 'issues:manage')) return false;
      commitState((prev) => {
        const assignee = prev.team.find((m) => m.id === memberId);
        const issue = prev.operationalIssues.find((i) => i.id === issueId);
        if (!assignee || !issue) return prev;
        const nowIso = new Date().toISOString();
        return {
          ...prev,
          operationalIssues: prev.operationalIssues.map((i) =>
            i.id === issueId
              ? {
                  ...i,
                  assignedToId: assignee.id,
                  assignedToName: assignee.name,
                  status: i.status === 'Open' ? 'In Progress' : i.status,
                  updatedAt: nowIso,
                }
              : i
          ),
          notifications: [
            {
              id: `ntf-${Date.now()}`,
              targetRoles: [assignee.role],
              targetMemberIds: [assignee.id],
              title: `Issue Assigned to You`,
              message: `Please resolve: ${issue.title}`,
              category: 'issue',
              severity: 'warning',
              read: false,
              createdAt: nowIso,
              entityType: 'issue',
              entityId: issueId,
              deepLinkTab: assignee.role === 'staff' ? 'tasks' : 'issues',
            },
            ...prev.notifications,
          ],
        };
      });
      pushToast({ title: 'Issue Assigned', description: 'Responsible team member notified.', tone: 'success' });
      return true;
    },
    [state.activeRole, commitState, pushToast]
  );

  const updateIssueStatus = useCallback(
    (issueId: string, status: IssueStatus): boolean => {
      if (!hasPermission(state.activeRole, 'issues:manage')) return false;
      commitState((prev) => {
        const issue = prev.operationalIssues.find((i) => i.id === issueId);
        if (!issue) return prev;
        const nowIso = new Date().toISOString();
        return {
          ...prev,
          operationalIssues: prev.operationalIssues.map((i) =>
            i.id === issueId ? { ...i, status, updatedAt: nowIso } : i
          ),
          notifications:
            status === 'Resolved' || status === 'Closed'
              ? [
                  {
                    id: `ntf-${Date.now()}`,
                    targetRoles: [issue.reportedByRole, 'manager', 'owner'],
                    targetMemberIds: [issue.reportedById],
                    title: `Issue ${status}: ${issue.title}`,
                    message: `Operational issue marked ${status}.`,
                    category: 'issue',
                    severity: 'success',
                    read: false,
                    createdAt: nowIso,
                    entityType: 'issue',
                    entityId: issueId,
                    deepLinkTab: 'issues',
                  },
                  ...prev.notifications,
                ]
              : prev.notifications,
        };
      });
      pushToast({ title: `Issue ${status}`, description: 'Updated across management feed.', tone: 'success' });
      return true;
    },
    [state.activeRole, commitState, pushToast]
  );

  const addIssueComment = useCallback(
    (issueId: string, body: string) => {
      const trimmed = body.trim();
      if (!trimmed) return;
      commitState((prev) => {
        const actor = getCurrentActor(prev);
        const comment: IssueComment = {
          id: `icm-${Date.now()}`,
          issueId,
          authorId: actor.id,
          authorName: actor.name,
          authorRole: prev.activeRole,
          body: trimmed,
          createdAt: new Date().toISOString(),
        };
        return {
          ...prev,
          operationalIssues: prev.operationalIssues.map((i) =>
            i.id === issueId
              ? { ...i, comments: [...i.comments, comment], updatedAt: comment.createdAt }
              : i
          ),
        };
      });
    },
    [commitState, getCurrentActor]
  );

  /* --- Team Communication Actions --- */
  const createConversation = useCallback(
    (type: ConversationType, title: string, participantIds: string[]): string | null => {
      const actor = getCurrentActor(state);
      const uniqueIds = Array.from(new Set([actor.id, ...participantIds]));
      if (uniqueIds.length < 2 && type === 'direct') return null;

      // Reuse existing direct conversation between same 2 participants
      if (type === 'direct' && uniqueIds.length === 2) {
        const existing = state.conversations.find(
          (c) =>
            c.type === 'direct' &&
            c.participantIds.length === 2 &&
            uniqueIds.every((id) => c.participantIds.includes(id))
        );
        if (existing) return existing.id;
      }

      const id = `cnv-${Date.now()}`;
      const nowIso = new Date().toISOString();
      commitState((prev) => {
        const conv: TeamConversation = {
          id,
          eventId: prev.activeEventId,
          type,
          title: title.trim() || 'Team Conversation',
          participantIds: uniqueIds,
          createdById: actor.id,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const others = uniqueIds.filter((pid) => pid !== actor.id);
        const otherRoles = Array.from(
          new Set(prev.team.filter((m) => others.includes(m.id)).map((m) => m.role))
        );
        return {
          ...prev,
          conversations: [conv, ...prev.conversations],
          notifications:
            others.length > 0 && type === 'group'
              ? [
                  {
                    id: `ntf-${Date.now()}`,
                    targetRoles: otherRoles,
                    targetMemberIds: others,
                    title: `Added to Group: ${conv.title}`,
                    message: `${actor.name} added you to a team conversation.`,
                    category: 'message',
                    severity: 'info',
                    read: false,
                    createdAt: nowIso,
                    entityType: 'conversation',
                    entityId: id,
                    deepLinkTab: 'messages',
                  },
                  ...prev.notifications,
                ]
              : prev.notifications,
        };
      });
      return id;
    },
    [state, commitState, getCurrentActor]
  );

  const sendMessage = useCallback(
    (conversationId: string, body: string, attachmentUrl?: string, attachmentName?: string) => {
      const trimmed = body.trim();
      if (!trimmed && !attachmentUrl) return;
      commitState((prev) => {
        const actor = getCurrentActor(prev);
        const conv = prev.conversations.find((c) => c.id === conversationId);
        if (!conv || !canAccessConversation(prev.activeRole, actor.id, conv)) return prev;
        const nowIso = new Date().toISOString();
        const msg: ChatMessage = {
          id: `msg-${Date.now()}`,
          conversationId,
          senderId: actor.id,
          senderName: actor.name,
          senderRole: prev.activeRole,
          body: trimmed || (attachmentName ? `Attached: ${attachmentName}` : 'Attachment'),
          attachmentUrl,
          attachmentName,
          createdAt: nowIso,
          readByIds: [actor.id],
        };
        const recipients = conv.participantIds.filter((id) => id !== actor.id);
        const recipientRoles = Array.from(
          new Set(prev.team.filter((m) => recipients.includes(m.id)).map((m) => m.role))
        );

        return {
          ...prev,
          messages: [...prev.messages, msg],
          conversations: prev.conversations.map((c) =>
            c.id === conversationId ? { ...c, updatedAt: nowIso } : c
          ),
          notifications:
            recipients.length > 0
              ? [
                  {
                    id: `ntf-${Date.now()}`,
                    targetRoles: recipientRoles,
                    targetMemberIds: recipients,
                    title: `New Message from ${actor.name}`,
                    message: msg.body.slice(0, 90),
                    category: 'message',
                    severity: 'info',
                    read: false,
                    createdAt: nowIso,
                    entityType: 'conversation',
                    entityId: conversationId,
                    deepLinkTab: 'messages',
                  },
                  ...prev.notifications,
                ]
              : prev.notifications,
        };
      });
    },
    [commitState, getCurrentActor]
  );

  const markConversationRead = useCallback(
    (conversationId: string) => {
      commitState((prev) => {
        const actor = getCurrentActor(prev);
        if (!actor) return prev;
        return {
          ...prev,
          messages: prev.messages.map((m) =>
            m.conversationId === conversationId && !m.readByIds.includes(actor.id)
              ? { ...m, readByIds: [...m.readByIds, actor.id] }
              : m
          ),
        };
      });
    },
    [commitState, getCurrentActor]
  );

  /* --- Unified Profile & Role-Specific Settings --- */
  const updateMemberProfile = updateStaffProfile;

  const updateRolePreferences = useCallback(
    (role: Role, prefs: Partial<RolePreferences>) => {
      if (prefs.language) persistLocale(prefs.language);
      commitState((prev) => ({
        ...prev,
        rolePreferences: prefs.language
          ? {
              owner: { ...prev.rolePreferences.owner, ...(role === 'owner' ? prefs : {}), language: prefs.language },
              manager: { ...prev.rolePreferences.manager, ...(role === 'manager' ? prefs : {}), language: prefs.language },
              cashier: { ...prev.rolePreferences.cashier, ...(role === 'cashier' ? prefs : {}), language: prefs.language },
              bartender: { ...prev.rolePreferences.bartender, ...(role === 'bartender' ? prefs : {}), language: prefs.language },
              staff: { ...prev.rolePreferences.staff, ...(role === 'staff' ? prefs : {}), language: prefs.language },
            }
          : {
              ...prev.rolePreferences,
              [role]: { ...prev.rolePreferences[role], ...prefs },
            },
        staffPreferences: {
          ...prev.staffPreferences,
          ...(prefs.language ? { language: prefs.language } : {}),
          ...(role === 'staff'
            ? {
                ...(prefs.themePreference ? { themePreference: prefs.themePreference } : {}),
                ...(prefs.notifyNewAssignments !== undefined
                  ? { notifyNewAssignments: prefs.notifyNewAssignments }
                  : {}),
                ...(prefs.notifyUrgentAnnouncements !== undefined
                  ? { notifyUrgentAnnouncements: prefs.notifyUrgentAnnouncements }
                  : {}),
                ...(prefs.notifyScheduleChanges !== undefined
                  ? { notifyScheduleChanges: prefs.notifyScheduleChanges }
                  : {}),
              }
            : {}),
        },
      }));
    },
    [commitState]
  );

  const clearDeepLink = useCallback(() => setPendingDeepLink(null), []);
  const triggerDeepLink = useCallback((target: Omit<DeepLinkTarget, 'nonce'>) => {
    setPendingDeepLink({ ...target, nonce: Date.now() });
  }, []);

  const markNotificationRead = useCallback(
    (id: string) => {
      commitState((prev) => {
        const actor = getCurrentActor(prev);
        return {
          ...prev,
          notifications: prev.notifications.map((n) =>
            n.id === id
              ? {
                  ...n,
                  read: true,
                  readByIds: actor
                    ? Array.from(new Set([...(n.readByIds || []), actor.id]))
                    : n.readByIds,
                }
              : n
          ),
        };
      });
    },
    [commitState, getCurrentActor]
  );

  const markAllNotificationsRead = useCallback(
    (role: Role) => {
      commitState((prev) => {
        const actor = getCurrentActor(prev);
        return {
          ...prev,
          notifications: prev.notifications.map((n) => {
            const targeted =
              n.targetRoles.includes(role) &&
              (!n.targetMemberIds || (actor && n.targetMemberIds.includes(actor.id)));
            if (!targeted) return n;
            return {
              ...n,
              read: true,
              readByIds: actor
                ? Array.from(new Set([...(n.readByIds || []), actor.id]))
                : n.readByIds,
            };
          }),
        };
      });
    },
    [commitState, getCurrentActor]
  );

  const locale: Locale = state.rolePreferences[state.activeRole]?.language ?? 'en';

  const value = useMemo<AveronContextValue>(
    () => ({
      state,
      locale,
      hydrated,
      isOnline: browserOnline,
      effectiveOnline,
      isSyncing,
      toasts,
      dismissToast,
      pushToast,
      syncNow,
      resetDemoData,
      setActiveRole,
      setActiveEventId,
      createOrder,
      retryOrderPayment,
      requestOrderRefund,
      authorizeOrderRefund,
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
      addTeamMember,
      updateTeamMemberRole,
      removeTeamMember,
      addBarStation,
      upsertProduct,
      createEvent,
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
      pendingDeepLink,
      clearDeepLink,
      triggerDeepLink,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [
      state,
      locale,
      hydrated,
      browserOnline,
      effectiveOnline,
      isSyncing,
      toasts,
      dismissToast,
      pushToast,
      syncNow,
      resetDemoData,
      setActiveRole,
      setActiveEventId,
      createOrder,
      retryOrderPayment,
      requestOrderRefund,
      authorizeOrderRefund,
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
      addTeamMember,
      updateTeamMemberRole,
      removeTeamMember,
      addBarStation,
      upsertProduct,
      createEvent,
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
      pendingDeepLink,
      clearDeepLink,
      triggerDeepLink,
      markNotificationRead,
      markAllNotificationsRead,
    ]
  );

  return <AveronContext.Provider value={value}>{children}</AveronContext.Provider>;
}

export function useAveron() {
  const ctx = useContext(AveronContext);
  if (!ctx) throw new Error('useAveron must be used inside AveronProvider');
  return ctx;
}
