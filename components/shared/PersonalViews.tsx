'use client';

import React from 'react';
import {
  Bell,
  CheckCheck,
  HardDrive,
  Moon,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { useAveron } from '@/lib/averon-store';
import { formatDateTime } from '@/lib/format';
import { Role } from '@/types/averon';
import { cn } from '@/lib/utils';

const ROLE_LABELS: Record<Role, { title: string; scope: string }> = {
  owner: {
    title: 'Owner',
    scope: 'Full organization governance, event closure approval, catalog pricing & global analytics.',
  },
  manager: {
    title: 'Event Manager',
    scope: 'Live floor supervision, bar teams, stock approvals, incident logging & closure proposals.',
  },
  cashier: {
    title: 'Cashier',
    scope: 'Point of sale, Cash & mobile money (Orange Money, Wave, MTN Money) collection, ticket validation & drawer reconciliation.',
  },
  bartender: {
    title: 'Bartender',
    scope: 'Bar prep queue, real-time order fulfillment, stock rupture & quantity declarations.',
  },
  staff: {
    title: 'Staff',
    scope: 'Execute assigned operational tasks, report issues, view event info & announcements.',
  },
};

export function NotificationsView() {
  const { state, markNotificationRead, markAllNotificationsRead } = useAveron();
  const roleNotifs = state.notifications.filter((n) => n.targetRoles.includes(state.activeRole));
  const unreadCount = roleNotifs.filter((n) => !n.read).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Role Notifications
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {unreadCount} unread alert{unreadCount === 1 ? '' : 's'} for{' '}
            {ROLE_LABELS[state.activeRole].title}
          </p>
        </div>
        <button
          type="button"
          onClick={() => markAllNotificationsRead(state.activeRole)}
          disabled={unreadCount === 0}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <CheckCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          Mark all read
        </button>
      </div>

      {roleNotifs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <Bell className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
            No notifications yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Real-time order updates, payment alerts, and stock notices appear here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {roleNotifs.map((n) => (
            <div
              key={n.id}
              className={cn(
                'flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:px-6 transition-colors',
                !n.read && 'bg-emerald-50/40 dark:bg-emerald-950/20'
              )}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span
                    className={cn(
                      'font-semibold capitalize',
                      n.severity === 'error' && 'text-rose-600 dark:text-rose-400',
                      n.severity === 'warning' && 'text-amber-600 dark:text-amber-400',
                      n.severity === 'success' && 'text-emerald-600 dark:text-emerald-400',
                      n.severity === 'info' && 'text-slate-600 dark:text-slate-300'
                    )}
                  >
                    {n.category}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatDateTime(n.createdAt)}</span>
                  {!n.read && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">New</span>
                    </>
                  )}
                </div>
                <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                  {n.title}
                </h3>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{n.message}</p>
              </div>
              {!n.read && (
                <button
                  type="button"
                  onClick={() => markNotificationRead(n.id)}
                  className="min-h-[44px] self-start sm:self-center rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Acknowledge
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function MyAccountView() {
  const { state, setActiveRole } = useAveron();
  const member =
    state.team.find((m) => m.role === state.activeRole) || state.team[0];
  const activeEvent =
    state.events.find((e) => e.id === state.activeEventId) || state.events[0];
  const assignedBar = state.bars.find((b) => b.id === member?.assignedBarId);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <div className="lg:col-span-2 rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900 text-lg font-bold text-white dark:bg-emerald-600">
            {member?.name
              .split(' ')
              .map((p) => p[0])
              .join('')
              .slice(0, 2)}
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{member?.name}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {ROLE_LABELS[state.activeRole].title} · {member?.email}
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-100 pt-5 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Assigned Event</div>
            <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
              {activeEvent?.name}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Assigned Station</div>
            <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
              {assignedBar ? `${assignedBar.name} (${assignedBar.zone})` : 'All Event Stations'}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Shift Orders Handled</div>
            <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
              {member?.ordersHandled ?? 0}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Responsibility Boundary</div>
            <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {ROLE_LABELS[state.activeRole].scope}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span>Quick Role Preview</span>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Switch operational persona to test real-time cross-role sync.
        </p>

        <div className="mt-4 space-y-2">
          {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setActiveRole(r)}
              className={cn(
                'flex w-full min-h-[44px] items-center justify-between rounded-xl px-3.5 py-2 text-left text-xs font-medium transition-colors',
                state.activeRole === r
                  ? 'bg-slate-900 text-white dark:bg-emerald-600'
                  : 'bg-slate-50 text-slate-700 hover:bg-slate-100 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800'
              )}
            >
              <span>{ROLE_LABELS[r].title}</span>
              <User className="h-3.5 w-3.5 opacity-70" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SettingsView({
  isDark,
  onToggleDark,
}: {
  isDark: boolean;
  onToggleDark: () => void;
}) {
  const {
    state,
    effectiveOnline,
    syncNow,
    isSyncing,
    resetDemoData,
    backendReady,
  } = useAveron();

  const queuedOps = state.syncQueue.filter((q) => q.status === 'queued');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Appearance & Accessibility
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            High-contrast dark mode, tabular figures, and touch-friendly controls.
          </p>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div>
            <div className="text-sm font-medium text-slate-900 dark:text-white">Theme Mode</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Currently using {isDark ? 'Dark Slate' : 'Crisp Light'} palette
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleDark}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            {isDark ? 'Switch to Light' : 'Switch to Dark'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div>
            <div className="text-sm font-medium text-slate-900 dark:text-white">Reset Mock Workspace</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Restore original demo events, orders, and cash history.
            </div>
          </div>
          {!backendReady && (
            <button
              type="button"
              onClick={resetDemoData}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <RotateCcw className="h-4 w-4" />
              Reset Data
            </button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 flex flex-col justify-between dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Local Synchronization Queue
              </h2>
            </div>
            <button
              type="button"
              onClick={syncNow}
              disabled={isSyncing}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', isSyncing && 'averon-spinner')} />
              {isSyncing ? 'Syncing...' : effectiveOnline ? 'Sync Now' : 'Retry Sync'}
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Last synced: {formatDateTime(state.lastSyncedAt)}
            {queuedOps.length > 0
              ? ` · ${queuedOps.length} pending item${queuedOps.length === 1 ? '' : 's'}`
              : ''}
          </p>

          <div className="mt-4 max-h-60 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-100 dark:divide-slate-800 dark:border-slate-800">
            {state.syncQueue.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                All operations are saved locally and synchronized.
              </div>
            ) : (
              state.syncQueue.slice(0, 12).map((op) => (
                <div key={op.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {op.summary}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {op.action} · {formatDateTime(op.createdAt)}
                    </div>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 font-semibold',
                      op.status === 'queued'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    )}
                  >
                    {op.status === 'queued' ? 'Pending' : 'Synced'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
