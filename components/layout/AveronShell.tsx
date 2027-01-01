'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  Archive,
  BarChart3,
  Bell,
  Calendar,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  CloudOff,
  Compass,
  CreditCard,
  LayoutDashboard,
  Megaphone,
  Menu,
  MessageSquare,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Settings,
  ShoppingBag,
  Store,
  Sun,
  User,
  Users,
  Wallet,
  Wifi,
  Wine,
  X,
} from 'lucide-react';
import { Role } from '@/types/averon';
import { useAveron } from '@/lib/averon-store';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import { AveronLogo } from '@/components/brand/AveronLogo';
import { AveronButton, AveronIconButton } from '@/components/ui/averon-button';
import { COPY } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

export function getRoleNavigation(
  role: Role,
  unreadNotifications: number,
  pendingOrdersCount: number,
  staffActiveTasks = 0,
  staffUnreadAnnouncements = 0,
  openIssuesCount = 0,
  unreadMessagesCount = 0
): NavSection[] {
  const personal: NavSection = {
    title: 'Personal',
    items: [
      { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadNotifications },
      { id: 'account', label: 'My Profile', icon: User },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  };

  if (role === 'cashier') {
    return [
      {
        title: 'Workspace',
        items: [
          { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
          { id: 'pos', label: 'Point of Sale', icon: ShoppingBag },
          { id: 'catalog', label: 'Catalog', icon: Package },
          { id: 'transactions', label: 'Transactions', icon: CreditCard },
        ],
      },
      {
        title: 'Cash Management',
        items: [
          { id: 'cash_register', label: 'Cash Register', icon: Wallet },
          { id: 'cash_history', label: 'Cash History', icon: Archive },
        ],
      },
      personal,
    ];
  }

  if (role === 'owner') {
    return [
      {
        title: 'Overview',
        items: [
          { id: 'dashboard', label: 'General Metrics', icon: LayoutDashboard },
          { id: 'events_bars', label: 'Events & Bars', icon: Store },
          { id: 'sales', label: 'Sales & Ledger', icon: CreditCard },
        ],
      },
      {
        title: 'Event Operations',
        items: [
          { id: 'spaces', label: 'Event Spaces', icon: Compass },
          { id: 'tasks', label: 'Tasks', icon: ClipboardList },
          { id: 'messages', label: 'Communication', icon: MessageSquare, badge: unreadMessagesCount },
          { id: 'issues', label: 'Issues & Reports', icon: AlertTriangle, badge: openIssuesCount },
        ],
      },
      {
        title: 'Organization',
        items: [
          { id: 'team', label: 'Team & Roles', icon: Users },
          { id: 'catalog', label: 'Products & Prices', icon: Package },
          { id: 'reports', label: 'Stock & Reports', icon: BarChart3 },
        ],
      },
      personal,
    ];
  }

  if (role === 'manager') {
    return [
      {
        title: 'Operations',
        items: [
          { id: 'dashboard', label: 'Operations', icon: Activity },
          { id: 'bars_teams', label: 'Bars & Teams', icon: Users },
          { id: 'orders_refunds', label: 'Orders & Refunds', icon: CreditCard },
        ],
      },
      {
        title: 'Coordination',
        items: [
          { id: 'staff_mgmt', label: 'Staff', icon: Users },
          { id: 'tasks', label: 'Tasks', icon: ClipboardList },
          { id: 'messages', label: 'Communication', icon: MessageSquare, badge: unreadMessagesCount },
          { id: 'issues', label: 'Issues & Reports', icon: AlertTriangle, badge: openIssuesCount },
          { id: 'spaces', label: 'Venue Map', icon: Compass },
        ],
      },
      {
        title: 'Supervision',
        items: [
          { id: 'stock', label: 'Stock Approvals', icon: Package },
          { id: 'incidents', label: 'Incidents & Closure', icon: AlertTriangle },
        ],
      },
      personal,
    ];
  }

  if (role === 'bartender') {
    return [
      {
        title: 'Bar Station',
        items: [
          { id: 'queue', label: 'Bar Queue', icon: Wine, badge: pendingOrdersCount },
          { id: 'stock', label: 'Bar Stock', icon: Package },
          { id: 'history', label: 'Prepared History', icon: ClipboardCheck },
        ],
      },
      personal,
    ];
  }

  // Staff workspace preserving existing 6 items + Team Messages
  return [
    {
      title: 'Staff Workspace',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'tasks', label: 'My Tasks', icon: ClipboardList, badge: staffActiveTasks },
        { id: 'event_info', label: 'Event Information', icon: Calendar },
        { id: 'announcements', label: 'Announcements', icon: Megaphone, badge: staffUnreadAnnouncements },
        { id: 'messages', label: 'Messages', icon: MessageSquare, badge: unreadMessagesCount },
      ],
    },
    {
      title: 'Account',
      items: [
        { id: 'profile', label: 'My Profile', icon: User },
        { id: 'settings', label: 'Settings', icon: Settings },
      ],
    },
  ];
}

const ROLE_VALUES: Role[] = ['owner', 'manager', 'cashier', 'bartender', 'staff'];

interface AveronShellProps {
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  pageTitle: string;
  isDark: boolean;
  onToggleDark: () => void;
  onOpenOnboarding?: () => void;
  children: React.ReactNode;
}

export function AveronShell({
  activeTab,
  onSelectTab,
  pageTitle,
  isDark,
  onToggleDark,
  onOpenOnboarding,
  children,
}: AveronShellProps) {
  const {
    state,
    sessionUser,
    signOut,
    setActiveMemberId,
    setActiveOrganizationId,
    setActiveEventId,
    effectiveOnline,
    syncNow,
    isSyncing,
    toasts,
    dismissToast,
    locale,
    backendReady,
    backendEmpty,
    hydrated,
    simulateOffline,
    setSimulateOffline,
  } = useAveron();
  const t = COPY[locale];

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  // ADR-SHR-04 — infobulle du rail replié (comportement ChatGPT) : la
  // sidebar desktop est en `overflow-hidden` pendant l'animation de
  // largeur, une infobulle interne serait donc rognée. Elle est rendue
  // en portail, à droite du bouton survolé/focalisé, après 280 ms au
  // survol (immédiate au clavier). Le fondu est en CSS pur
  // (`.neda-rail-tooltip`, globals.css) : transform + opacity seuls.
  const [railTip, setRailTip] = React.useState<{
    label: string;
    x: number;
    y: number;
    immediate: boolean;
  } | null>(null);
  const showRailTip =
    (label: string) =>
    (event: React.SyntheticEvent<HTMLElement>) => {
      if (!collapsed) return;
      const rect = event.currentTarget.getBoundingClientRect();
      setRailTip({
        label,
        x: rect.right + 10,
        y: rect.top + rect.height / 2,
        immediate: event.type === 'focus',
      });
    };
  const hideRailTip = () => setRailTip(null);
  const onToggleCollapse = () => setCollapsed((prev) => !prev);
  const handleToggleCollapse = () => {
    hideRailTip();
    onToggleCollapse();
  };

  const currentActor = state.team.find((m) => m.role === state.activeRole) || state.team[0];

  const unreadNotifs = state.notifications.filter((n) => {
    if (!n.targetRoles.includes(state.activeRole)) return false;
    if (n.targetMemberIds && currentActor && !n.targetMemberIds.includes(currentActor.id)) {
      return false;
    }
    return !n.read && !(currentActor && n.readByIds?.includes(currentActor.id));
  }).length;

  const openIssuesCount = state.operationalIssues.filter(
    (i) => i.eventId === state.activeEventId && (i.status === 'Open' || i.status === 'In Progress')
  ).length;

  const visibleConversationIds = new Set(
    state.conversations
      .filter((c) => {
        if (c.eventId !== state.activeEventId || !currentActor) return false;
        if (c.type === 'management' && state.activeRole !== 'owner' && state.activeRole !== 'manager') {
          return false;
        }
        return c.participantIds.includes(currentActor.id) || state.activeRole === 'owner';
      })
      .map((c) => c.id)
  );

  const unreadMessagesCount = currentActor
    ? state.messages.filter(
        (m) =>
          visibleConversationIds.has(m.conversationId) &&
          m.senderId !== currentActor.id &&
          !m.readByIds.includes(currentActor.id)
      ).length
    : 0;

  const pendingBarOrders = state.orders.filter(
    (o) =>
      o.eventId === state.activeEventId &&
      o.paymentStatus === 'Completed' &&
      (o.fulfillmentStatus === 'Pending' ||
        o.fulfillmentStatus === 'Accepted' ||
        o.fulfillmentStatus === 'Preparing')
  ).length;

  const staffMember = state.team.find((m) => m.role === 'staff');
  const staffActiveTasks = staffMember
    ? state.staffTasks.filter(
        (t) =>
          t.eventId === state.activeEventId &&
          t.assignedToIds.includes(staffMember.id) &&
          (t.status === 'Pending' || t.status === 'In Progress')
      ).length
    : 0;
  const staffUnreadAnnouncements = staffMember
    ? state.announcements.filter(
        (a) =>
          a.eventId === state.activeEventId && !a.readByIds.includes(staffMember.id)
      ).length
    : 0;

  const rawSections = getRoleNavigation(
    state.activeRole,
    unreadNotifs,
    pendingBarOrders,
    staffActiveTasks,
    staffUnreadAnnouncements,
    openIssuesCount,
    unreadMessagesCount
  );
  // Libellés canoniques EN de getRoleNavigation traduits via COPY[locale].
  const sectionTitleFor = (title: string) =>
    ({
      Personal: t.nav.sections.personal,
      Workspace: t.nav.sections.workspace,
      'Cash Management': t.nav.sections.cashManagement,
      Overview: t.nav.sections.overview,
      'Event Operations': t.nav.sections.eventOperations,
      Organization: t.nav.sections.organization,
      Operations: t.nav.sections.operations,
      Coordination: t.nav.sections.coordination,
      Supervision: t.nav.sections.supervision,
      'Bar Station': t.nav.sections.barStation,
      'Staff Workspace': t.nav.sections.staffWorkspace,
      Account: t.nav.sections.account,
    })[title] ?? title;
  const itemLabelFor = (item: NavItem) => {
    if (item.id === 'dashboard') {
      if (state.activeRole === 'owner') return t.nav.items.ownerDashboard;
      if (state.activeRole === 'manager') return t.nav.items.managerDashboard;
      return t.nav.items.dashboard;
    }
    const byLabel: Record<string, string> = {
      Notifications: t.nav.items.notifications,
      'My Profile': t.nav.items.profile,
      Settings: t.nav.items.settings,
      'Point of Sale': t.nav.items.pos,
      Catalog: t.nav.items.catalog,
      'Products & Prices': t.nav.items.ownerCatalog,
      Transactions: t.nav.items.transactions,
      'Cash Register': t.nav.items.cashRegister,
      'Cash History': t.nav.items.cashHistory,
      'Events & Bars': t.nav.items.eventsBars,
      'Sales & Ledger': t.nav.items.sales,
      'Event Spaces': t.nav.items.spaces,
      'Venue Map': t.nav.items.managerSpaces,
      Tasks: t.nav.items.tasks,
      'My Tasks': t.nav.items.staffTasks,
      Communication: t.nav.items.communication,
      Messages: t.nav.items.messages,
      'Issues & Reports': t.nav.items.issues,
      'Team & Roles': t.nav.items.team,
      'Stock & Reports': t.nav.items.reports,
      'Bars & Teams': t.nav.items.barsTeams,
      'Orders & Refunds': t.nav.items.ordersRefunds,
      Staff: t.nav.items.staffMgmt,
      'Stock Approvals': t.nav.items.stockApprovals,
      'Incidents & Closure': t.nav.items.incidents,
      'Bar Queue': t.nav.items.queue,
      'Bar Stock': t.nav.items.barStock,
      'Prepared History': t.nav.items.preparedHistory,
      'Event Information': t.nav.items.eventInfo,
      Announcements: t.nav.items.announcements,
    };
    return byLabel[item.label] ?? item.label;
  };
  const sections = rawSections.map((section) => ({
    title: sectionTitleFor(section.title),
    items: section.items.map((item) => ({ ...item, label: itemLabelFor(item) })),
  }));
  const allFlatItems = sections.flatMap((s) => s.items);
  const primaryMobileTabs = allFlatItems.slice(0, 4);
  const queuedCount = state.syncQueue.filter((q) => q.status === 'queued').length;

  // Escape key closes mobile drawer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const roleLabel = t.roles[state.activeRole] ?? t.roles.owner;
  const roleOptions = ROLE_VALUES.map((value) => ({ value, label: t.roles[value] }));

  // Re-clic sur l’entrée active = retour en haut (parité Hub MOB-02).
  const handleSelectTab = (tabId: string) => {
    if (tabId === activeTab) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    onSelectTab(tabId);
  };

  return (
    <div className="min-h-screen bg-[var(--averon-canvas)] text-[var(--averon-color-ink)] dark:bg-black dark:text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-[1600px] gap-0 shell-desktop:gap-4 shell-desktop:p-4">
        {/* Desktop & Tablet Sidebar */}
        <aside
          aria-label={t.shell.primaryWorkspaceNavigation}
          className={cn(
            'hidden shell-desktop:flex flex-col justify-between overflow-hidden rounded-[var(--radius-shell)] border border-[var(--averon-color-border)] bg-[var(--averon-surface)] shadow-[var(--averon-shadow-card)] transition-[width,padding] duration-[280ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none dark:border-slate-800 dark:bg-slate-900 sticky top-4 h-[calc(100dvh-2rem)] shrink-0',
            collapsed ? 'w-[74px] p-2' : 'w-[228px] p-4'
          )}
        >
          <div className="flex flex-col min-h-0 flex-1">
            {/* Brand Header */}
            <div
              className={cn(
                'flex items-center gap-2 pb-4',
                collapsed ? 'flex-col justify-center' : 'justify-between px-1.5'
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {collapsed ? (
                  <button
                    type="button"
                    onClick={handleToggleCollapse}
                    onMouseEnter={showRailTip(t.shell.expandSidebar)}
                    onMouseLeave={hideRailTip}
                    onFocus={showRailTip(t.shell.expandSidebar)}
                    onBlur={hideRailTip}
                    aria-label={t.shell.expandSidebar}
                    className="averon-hit group relative flex h-11 w-11 items-center justify-center rounded-full transition-transform hover:scale-[1.03]"
                  >
                    <span className="transition-opacity duration-150 group-hover:opacity-0 group-focus-visible:opacity-0">
                      <AveronLogo variant="icon" />
                    </span>
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                      <PanelLeftOpen className="h-4 w-4" />
                    </span>
                  </button>
                ) : (
                  <div className="min-w-0 space-y-1">
                    <AveronLogo variant="full" />
                    <div className="px-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      {roleLabel}
                    </div>
                  </div>
                )}
              </div>

              {!collapsed && (
                <AveronIconButton
                  label={t.shell.collapseSidebar}
                  variant="ghost"
                  onClick={handleToggleCollapse}
                  className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </AveronIconButton>
              )}
            </div>

            {/* Navigation Sections */}
            <nav className="mt-1 flex-1 space-y-5 overflow-y-auto overflow-x-hidden pr-0.5" aria-label="Primary">

              {sections.map((section) => (
                <div key={section.title}>
                  {!collapsed && (
                    <div className="mb-1 px-4 text-[11px] font-medium tracking-[0.02em] text-[var(--averon-color-subtle)] whitespace-nowrap">
                      {section.title}
                    </div>
                  )}
                  <div className="space-y-1.5">
                    {section.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      const tipLabel =
                        item.badge !== undefined && item.badge > 0
                          ? `${item.label} (${item.badge})`
                          : item.label;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            hideRailTip();
                            handleSelectTab(item.id);
                          }}
                          aria-current={isActive ? 'page' : undefined}
                          onMouseEnter={collapsed ? showRailTip(tipLabel) : undefined}
                          onMouseLeave={collapsed ? hideRailTip : undefined}
                          onFocus={collapsed ? showRailTip(tipLabel) : undefined}
                          onBlur={collapsed ? hideRailTip : undefined}
                          aria-label={collapsed ? tipLabel : undefined}
                          className={cn(
                            'relative flex w-full min-h-[44px] items-center justify-between gap-2.5 rounded-[var(--radius-control)] px-3.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap',
                            isActive
                              ? 'bg-slate-100 text-slate-950 font-semibold dark:bg-slate-800 dark:text-white'
                              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100',
                            collapsed && 'justify-center px-0'
                          )}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={cn(
                                'h-4 w-4 shrink-0',
                                isActive
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-400 dark:text-slate-500'
                              )}
                            />
                            <span
                              aria-hidden={collapsed || undefined}
                              className={cn(
                                'min-w-0 overflow-hidden whitespace-nowrap transition-[max-width,opacity,translate,margin] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none',
                                collapsed
                                  ? '-ml-2.5 max-w-0 translate-x-[-4px] opacity-0 duration-150'
                                  : 'max-w-[160px] translate-x-0 opacity-100 duration-200 delay-[100ms]'
                              )}
                            >
                              <span className="block truncate leading-snug">{item.label}</span>
                            </span>
                          </span>

                          {collapsed && item.badge !== undefined && item.badge > 0 && (
                            <span
                              aria-hidden="true"
                              className="absolute right-2 top-2 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900"
                            />
                          )}

                          {!collapsed && item.badge !== undefined && item.badge > 0 && (
                            <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-md bg-emerald-500/15 px-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </div>

          {/* Bottom Sync Status */}
          <div className="mt-4 pt-3">
            {(() => {
              const syncLabel = effectiveOnline
                ? queuedCount > 0
                  ? t.shell.syncPending(queuedCount)
                  : t.shell.syncedLive
                : t.shell.offlineRetry;
              return (
                <button
                  type="button"
                  onClick={syncNow}
                  disabled={isSyncing}
                  onMouseEnter={collapsed ? showRailTip(syncLabel) : undefined}
                  onMouseLeave={collapsed ? hideRailTip : undefined}
                  onFocus={collapsed ? showRailTip(syncLabel) : undefined}
                  onBlur={collapsed ? hideRailTip : undefined}
                  aria-label={collapsed ? syncLabel : undefined}
                  className={cn(
                    'flex w-full min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-control)] px-3.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap disabled:opacity-60',
                    effectiveOnline
                      ? 'bg-slate-50 text-slate-700 hover:bg-slate-100 dark:bg-slate-800/70 dark:text-slate-200'
                      : 'bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300',
                    collapsed && 'justify-center px-0'
                  )}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {effectiveOnline ? (
                      <Wifi className="h-4 w-4 shrink-0 text-emerald-500" />
                    ) : (
                      <CloudOff className="h-4 w-4 shrink-0 text-amber-500" />
                    )}
                    {!collapsed && <span className="truncate">{syncLabel}</span>}
                  </span>
                  {!collapsed && (
                    <RefreshCw className={cn('h-3.5 w-3.5 shrink-0 opacity-60', isSyncing && 'averon-spinner')} />
                  )}
                </button>
              );
            })()}
          </div>
        </aside>

        {/* ADR-SHR-04: Portal tooltip outside overflow-hidden rail */}
        {typeof document !== 'undefined' &&
          collapsed &&
          railTip &&
          createPortal(
            <div
              key={`${railTip.label}-${railTip.x}-${railTip.y}`}
              role="tooltip"
              style={{ left: railTip.x, top: railTip.y }}
              className={cn(
                'neda-rail-tooltip pointer-events-none fixed z-[100] select-none whitespace-nowrap rounded-full bg-[var(--averon-color-solid)] px-2.5 py-1 text-[12px] font-medium text-[var(--averon-color-on-solid)] shadow-[var(--averon-shadow-card)]',
                railTip.immediate && 'neda-rail-tooltip--immediate'
              )}
            >
              {railTip.label}
            </div>,
            document.body
          )}

        {/* Main Content Viewport */}
        <div className="flex min-w-0 flex-1 flex-col pb-[calc(5.5rem+var(--averon-safe-bottom))] shell-desktop:pb-4">
          {/* Top Header Bar */}
          <header className="averon-gutter-x sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-[#f5f6f8]/90 pb-3 pt-[max(0.75rem,var(--averon-safe-top))] backdrop-blur-md shell-desktop:static shell-desktop:border-none shell-desktop:bg-transparent shell-desktop:pb-2 shell-desktop:pt-[max(1rem,var(--averon-safe-top))] shell-desktop:backdrop-blur-none dark:border-slate-800 dark:bg-black/90">
            <div className="flex items-center gap-3 min-w-0">
              <AveronIconButton
                label={t.shell.openNavigation}
                variant="secondary"
                onClick={() => setMobileMenuOpen(true)}
                className="shell-desktop:hidden"
              >
                <Menu className="h-5 w-5" />
              </AveronIconButton>

              <div className="min-w-0">
                <h1 className="font-display text-lg sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                  {pageTitle}
                </h1>
              </div>
            </div>

            {/* Right Controls: Org Switcher, Event Switcher, Actor Switcher, Offline Toggle, Dark Mode, PWA Install */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {state.organizations.length > 1 && (
                <select
                  aria-label={locale === 'fr' ? 'Organisation active' : 'Active organization'}
                  value={state.activeOrganizationId}
                  onChange={(e) => setActiveOrganizationId(e.target.value)}
                  className="min-h-[44px] rounded-[var(--radius-control)] border border-slate-200 bg-white px-2.5 text-[13px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 max-w-[180px]"
                >
                  {state.organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                      {org.ownerMemberId && org.ownerMemberId === state.activeMemberId
                        ? locale === 'fr'
                          ? ' — Propriétaire'
                          : ' — Owner'
                        : ''}
                    </option>
                  ))}
                </select>
              )}
              {/* Event Selector */}
              <div className="relative hidden sm:block">
                <Calendar
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <select
                  aria-label={t.shell.selectActiveEvent}
                  value={state.activeEventId}
                  onChange={(e) => setActiveEventId(e.target.value)}
                  className="min-h-[44px] appearance-none rounded-[var(--radius-control)] border border-slate-200 bg-white pl-8 pr-8 text-[13px] font-medium text-slate-700 transition-colors hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 max-w-[190px] truncate"
                >
                  {state.events.map((evt) => (
                    <option key={evt.id} value={evt.id}>
                      {evt.name}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
              </div>

              {/* Session identity (P1) takes precedence over the demo actor picker */}
              {sessionUser ? (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setProfileOpen((v) => !v)}
                    aria-haspopup="menu"
                    aria-expanded={profileOpen}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-control)] border border-emerald-500/30 bg-white py-1.5 pl-1.5 pr-2.5 text-[13px] font-semibold text-slate-900 transition-colors hover:border-emerald-500 dark:border-emerald-500/40 dark:bg-slate-900 dark:text-white"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white" aria-hidden="true">
                      {(sessionUser.email ?? '?').charAt(0).toUpperCase()}
                    </span>
                    <span className="max-w-[170px] truncate">{sessionUser.email ?? sessionUser.id}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  </button>
                  {profileOpen && (
                    <>
                      <button
                        type="button"
                        aria-label={locale === 'fr' ? 'Fermer le menu profil' : 'Close profile menu'}
                        onClick={() => setProfileOpen(false)}
                        className="fixed inset-0 z-30 cursor-default"
                      />
                      <div
                        role="menu"
                        className="absolute right-0 top-full z-40 mt-2 w-72 rounded-2xl border border-slate-200/80 bg-white p-2 shadow-xl dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="px-3 py-2">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {state.team.find((m) => m.id === state.activeMemberId)?.name ?? sessionUser.email ?? sessionUser.id}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {sessionUser.email ?? sessionUser.id}
                            {state.activeMemberId ? ` · ${t.roles[state.activeRole] ?? state.activeRole}` : ''}
                          </p>
                        </div>
                        <div className="my-1 h-px bg-slate-100 dark:bg-slate-800" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setProfileOpen(false);
                            signOut();
                          }}
                          className="flex min-h-[44px] w-full items-center rounded-xl px-3 text-left text-sm font-medium text-rose-700 transition-colors hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40"
                        >
                          {locale === 'fr' ? 'Se déconnecter' : 'Sign out'}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
              <div className="relative">
                <select
                  aria-label={locale === 'fr' ? 'Agir en tant que' : 'Acting as'}
                  title={locale === 'fr' ? 'Agir en tant que (démo — authentification à venir)' : 'Acting as (demo — authentication coming later)'}
                  value={
                    state.activeMemberId ??
                    state.team.find((m) => m.role === state.activeRole)?.id ??
                    state.team[0]?.id ??
                    ''
                  }
                  onChange={(e) => setActiveMemberId(e.target.value)}
                  className="min-h-[44px] appearance-none rounded-[var(--radius-control)] border border-emerald-500/30 bg-white pl-3 pr-8 text-[13px] font-semibold text-slate-900 transition-colors hover:border-emerald-500 dark:border-emerald-500/40 dark:bg-slate-900 dark:text-white max-w-[210px]"
                >
                  {state.team.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {t.roles[m.role] ?? m.role}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
              </div>
              )}

              {/* Setup / Onboarding Launcher */}
              {onOpenOnboarding && (
                <AveronButton
                  variant="secondary"
                  size="sm"
                  onClick={onOpenOnboarding}
                  className="hidden sm:inline-flex"
                >
                  <ClipboardCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{t.shell.setupGuide}</span>
                </AveronButton>
              )}

              {/* Simulate Offline Toggle (real: queues ops in the outbox) */}
              <AveronIconButton
                label={locale === 'fr' ? 'Simuler le mode hors ligne' : 'Simulate offline mode'}
                variant="secondary"
                onClick={() => setSimulateOffline(!simulateOffline)}
                className={simulateOffline ? 'bg-amber-100 dark:bg-amber-950/60' : undefined}
              >
                <CloudOff className="h-4 w-4 text-amber-500" />
              </AveronIconButton>

              {/* Dark Mode Switch */}
              <AveronIconButton
                label={isDark ? t.shell.switchToLight : t.shell.switchToDark}
                variant="secondary"
                onClick={onToggleDark}
              >
                {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
              </AveronIconButton>

              <div className="hidden sm:block">
                <PWAInstallButton compact />
              </div>
            </div>
          </header>

          {/* Automatic Offline Notice Banner (appears only when connection is lost) */}
          {!effectiveOnline && (
            <div
              role="status"
              aria-live="polite"
              className="mx-[max(1rem,var(--averon-safe-left))] mr-[max(1rem,var(--averon-safe-right))] mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 sm:mx-[max(1.5rem,var(--averon-safe-left))] sm:mr-[max(1.5rem,var(--averon-safe-right))] shell-desktop:mx-[max(2rem,var(--averon-safe-left))] shell-desktop:mr-[max(2rem,var(--averon-safe-right))] dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <div className="flex items-center gap-2">
                <CloudOff className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  <strong>{t.shell.offlineBannerTitle}</strong> — {t.shell.offlineBannerDesc(queuedCount)}
                </span>
              </div>
              <button
                type="button"
                onClick={syncNow}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 font-semibold underline underline-offset-2 hover:no-underline disabled:opacity-60"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', isSyncing && 'averon-spinner')} />
                {isSyncing ? t.shell.checking : t.shell.retrySync}
              </button>
            </div>
          )}

          {hydrated && !backendReady && (
            <div
              role="status"
              className="mx-[max(1rem,var(--averon-safe-left))] mr-[max(1rem,var(--averon-safe-right))] mt-2 rounded-[var(--radius-control)] border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900 sm:mx-[max(1.5rem,var(--averon-safe-left))] sm:mr-[max(1.5rem,var(--averon-safe-right))] shell-desktop:mx-[max(2rem,var(--averon-safe-left))] shell-desktop:mr-[max(2rem,var(--averon-safe-right))] dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-200"
            >
              {locale === 'fr'
                ? 'Backend non connecté — mode démo local. Les données restent sur cet appareil jusqu’à l’application des migrations Supabase.'
                : 'Backend not connected — local demo mode. Data stays on this device until the Supabase migrations are applied.'}
            </div>
          )}
          {hydrated && backendReady && backendEmpty && (
            <div
              role="status"
              className="mx-[max(1rem,var(--averon-safe-left))] mr-[max(1rem,var(--averon-safe-right))] mt-2 rounded-[var(--radius-control)] border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900 sm:mx-[max(1.5rem,var(--averon-safe-left))] sm:mr-[max(1.5rem,var(--averon-safe-right))] shell-desktop:mx-[max(2rem,var(--averon-safe-left))] shell-desktop:mr-[max(2rem,var(--averon-safe-right))] dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              {locale === 'fr'
                ? 'Base connectée mais vide — terminez la configuration pour créer votre organisation.'
                : 'Database connected but empty — finish setup to create your organization.'}
            </div>
          )}

          {/* Animated Route View Container */}
          <main className="averon-gutter-x mt-3 flex-1">
            <AnimatePresence mode="wait">
              <motion.div
                key={`${state.activeRole}-${activeTab}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="mx-auto w-full max-w-[1380px]"
              >
                {children}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

      {/* Mobile Slide-Over Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex shell-desktop:hidden bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label={t.shell.navigation}
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-[min(288px,calc(100vw-3.5rem))] flex-col justify-between bg-white p-4 pb-[max(1rem,var(--averon-safe-bottom))] pt-[max(1rem,var(--averon-safe-top))] shadow-2xl dark:bg-slate-900"
            >
              <div className="overflow-y-auto">
                <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="space-y-1">
                    <AveronLogo variant="full" />
                    <div className="px-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {roleLabel}
                    </div>
                  </div>
                  <AveronIconButton
                    label={t.shell.closeNavigation}
                    variant="ghost"
                    onClick={() => setMobileMenuOpen(false)}
                    className="text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                  >
                    <X className="h-5 w-5" />
                  </AveronIconButton>
                </div>

                {/* Mobile Event Switcher */}
                <div className="mt-4">
                  <label className="text-[11px] font-semibold text-slate-400">{t.shell.activeEvent}</label>
                  <select
                    value={state.activeEventId}
                    onChange={(e) => setActiveEventId(e.target.value)}
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {state.events.map((evt) => (
                      <option key={evt.id} value={evt.id}>
                        {evt.name}
                      </option>
                    ))}
                  </select>
                </div>

                <nav className="mt-5 space-y-5">
                  {sections.map((section) => (
                    <div key={section.title}>
                      <div className="px-2 pb-1.5 text-[11px] font-semibold text-slate-400">
                        {section.title}
                      </div>
                      <div className="space-y-1">
                        {section.items.map((item) => {
                          const Icon = item.icon;
                          const isActive = activeTab === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              aria-current={isActive ? 'page' : undefined}
                              onClick={() => {
                                handleSelectTab(item.id);
                                setMobileMenuOpen(false);
                              }}
                              className={cn(
                                'flex w-full min-h-[44px] items-center justify-between rounded-[var(--radius-control)] px-3.5 py-2 text-[13px] font-medium',
                                isActive
                                  ? 'bg-slate-100 text-slate-950 font-semibold dark:bg-slate-800 dark:text-white'
                                  : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                              )}
                            >
                              <span className="flex items-center gap-3">
                                <Icon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                <span>{item.label}</span>
                              </span>
                              {item.badge !== undefined && item.badge > 0 && (
                                <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                                  {item.badge}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </nav>
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                {onOpenOnboarding && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenOnboarding();
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    {t.shell.setup}
                  </button>
                )}
                <PWAInstallButton />
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Bottom Thumb-Zone Tab Bar (<= 15% height cap) */}
      <nav
        aria-label={t.shell.mobileQuickNavigation}
        className="fixed bottom-[max(0.75rem,var(--averon-safe-bottom))] left-3 right-3 z-40 mx-auto grid max-w-[24rem] grid-cols-4 rounded-full border border-slate-200/80 bg-white/95 p-1.5 shadow-[var(--averon-shadow-raised)] backdrop-blur-md shell-desktop:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        {primaryMobileTabs.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => handleSelectTab(item.id)}
              className={cn(
                'relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[10px] font-medium transition-colors',
                isActive
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              )}
            >
              <Icon className="h-4.5 w-4.5" />
              <span className="truncate max-w-full">{item.label}</span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="absolute right-3 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-500 px-1 text-[9px] font-bold text-white tabular-nums">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Live Toast Feedback */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-[calc(5.75rem+var(--averon-safe-bottom))] right-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 shell-desktop:bottom-5"
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-auto flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-lg dark:border-slate-700 dark:bg-slate-900"
            >
              <div className="min-w-0">
                <div
                  className={cn(
                    'text-xs font-semibold',
                    t.tone === 'success' && 'text-emerald-700 dark:text-emerald-400',
                    t.tone === 'error' && 'text-rose-700 dark:text-rose-400',
                    t.tone === 'warning' && 'text-amber-700 dark:text-amber-400',
                    t.tone === 'info' && 'text-slate-900 dark:text-white'
                  )}
                >
                  {t.title}
                </div>
                {t.description && (
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {t.description}
                  </p>
                )}
              </div>
              <AveronIconButton
                label={COPY[locale].shell.dismissNotification}
                variant="ghost"
                onClick={() => dismissToast(t.id)}
                className="h-11 w-11 text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </AveronIconButton>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
