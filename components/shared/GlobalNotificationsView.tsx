'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  CheckCheck,
} from 'lucide-react';
import { useAveron } from '@/lib/averon-store';
import { formatDateTime } from '@/lib/format';
import { AppNotification, NotificationCategory } from '@/types/averon';
import { cn } from '@/lib/utils';

export function GlobalNotificationsView({
  onOpenTab,
}: {
  onOpenTab?: (tab: string) => void;
}) {
  const {
    state,
    markNotificationRead,
    markAllNotificationsRead,
    triggerDeepLink,
  } = useAveron();

  const actor = useMemo(
    () => state.team.find((m) => m.role === state.activeRole) || state.team[0],
    [state.team, state.activeRole]
  );

  const [filter, setFilter] = useState<'all' | 'unread' | NotificationCategory>('all');

  const roleNotifications = useMemo(
    () =>
      state.notifications
        .filter((n) => {
          if (!n.targetRoles.includes(state.activeRole)) return false;
          if (n.targetMemberIds && actor && !n.targetMemberIds.includes(actor.id)) return false;
          return true;
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [state.notifications, state.activeRole, actor]
  );

  const unreadCount = roleNotifications.filter(
    (n) => !n.read && !(actor && n.readByIds?.includes(actor.id))
  ).length;

  const filtered = useMemo(
    () =>
      roleNotifications.filter((n) => {
        if (filter === 'all') return true;
        if (filter === 'unread') {
          return !n.read && !(actor && n.readByIds?.includes(actor.id));
        }
        return n.category === filter;
      }),
    [roleNotifications, filter, actor]
  );

  const handleOpenNotification = (n: AppNotification) => {
    markNotificationRead(n.id);
    if (n.deepLinkTab) {
      let targetTab = n.deepLinkTab;
      // Ensure role-accurate deep link destination
      if (state.activeRole === 'cashier') {
        if (n.entityType === 'announcement') targetTab = 'notifications';
        if (n.entityType === 'space') targetTab = 'notifications';
      } else if (state.activeRole === 'bartender') {
        if (n.entityType === 'announcement') targetTab = 'notifications';
        if (n.entityType === 'stock') targetTab = 'stock';
      } else if (state.activeRole === 'owner' && n.deepLinkTab === 'orders_refunds') {
        targetTab = 'sales';
      } else if (state.activeRole === 'manager' && n.deepLinkTab === 'event_info') {
        targetTab = 'spaces';
      } else if (state.activeRole === 'staff' && n.deepLinkTab === 'spaces') {
        targetTab = 'event_info';
      }
      triggerDeepLink({
        tab: targetTab,
        entityType: n.entityType,
        entityId: n.entityId,
      });
      onOpenTab?.(targetTab);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Notifications Center
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {unreadCount} unread · Click any alert to jump straight to its task, message, space, or issue.
          </p>
        </div>
        <button
          type="button"
          onClick={() => markAllNotificationsRead(state.activeRole)}
          disabled={unreadCount === 0}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <CheckCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          Mark all read
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-1.5">
        {(['all', 'unread', 'task', 'message', 'issue', 'venue', 'announcement'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={cn(
              'min-h-[34px] rounded-xl px-3 text-xs font-medium capitalize transition-colors',
              filter === tab
                ? 'bg-slate-900 text-white dark:bg-emerald-600'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            )}
          >
            {tab}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <Bell className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
            No notifications in this view
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {filtered.map((n) => {
            const isUnread = !n.read && !(actor && n.readByIds?.includes(actor.id));
            return (
              <div
                key={n.id}
                className={cn(
                  'flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:px-6 transition-colors',
                  isUnread && 'bg-emerald-50/40 dark:bg-emerald-950/15'
                )}
              >
                <button
                  type="button"
                  onClick={() => handleOpenNotification(n)}
                  className="min-w-0 flex-1 text-left group"
                >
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
                    {isUnread && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          New
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-slate-900 group-hover:text-emerald-700 dark:text-white dark:group-hover:text-emerald-400">
                    {n.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{n.message}</p>
                </button>

                <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                  {n.deepLinkTab && (
                    <button
                      type="button"
                      onClick={() => handleOpenNotification(n)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
                    >
                      Open <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {isUnread && (
                    <button
                      type="button"
                      onClick={() => markNotificationRead(n.id)}
                      className="min-h-[36px] rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
