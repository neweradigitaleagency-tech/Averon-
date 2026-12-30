'use client';

import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ClipboardPlus,
  MessageSquare,
  Phone,
} from 'lucide-react';
import { useAveron } from '@/lib/averon-store';
import { hasPermission } from '@/lib/rbac';
import { StaffAssignmentCategory } from '@/types/averon';
import { cn } from '@/lib/utils';

const ALL_CATEGORIES: StaffAssignmentCategory[] = [
  'Floor Staff',
  'Setup Staff',
  'Cleaning Staff',
  'Runner',
  'Guest Assistance',
];

export function ManagerStaffView({
  onAssignTask,
  onMessageMember,
}: {
  onAssignTask: (staffId: string) => void;
  onMessageMember: (conversationId: string) => void;
}) {
  const { state, updateStaffAssignments, assignStaffToSpace, createConversation } = useAveron();

  const staffMembers = useMemo(
    () => state.team.filter((m) => m.role === 'staff'),
    [state.team]
  );

  const eventSpaces = useMemo(
    () => state.eventSpaces.filter((s) => s.eventId === state.activeEventId),
    [state.eventSpaces, state.activeEventId]
  );

  const canAssignSpaces = hasPermission(state.activeRole, 'spaces:assign', state.managerDelegation);

  const toggleCategory = (memberId: string, current: StaffAssignmentCategory[], cat: StaffAssignmentCategory) => {
    const next = current.includes(cat)
      ? current.filter((c) => c !== cat)
      : [...current, cat];
    if (next.length === 0) return;
    updateStaffAssignments(memberId, next);
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Staff Management & Live Coordination
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Monitor duty status, operational categories, task completion, and assistance flags. Financial/private settings remain isolated.
        </p>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {staffMembers.map((member) => {
          const assignedTasks = state.staffTasks.filter(
            (t) =>
              t.eventId === state.activeEventId &&
              t.assignedToIds.includes(member.id)
          );
          const activeCount = assignedTasks.filter(
            (t) => t.status === 'Pending' || t.status === 'In Progress'
          ).length;
          const completedCount = assignedTasks.filter((t) => t.status === 'Completed').length;
          const needsAssistance = assignedTasks.some((t) =>
            t.reports.some((r) => r.type === 'assistance' || r.type === 'problem')
          );
          const assignedSpaces = eventSpaces.filter((s) =>
            s.assignedStaffIds.includes(member.id)
          );
          const categories = member.staffCategories || ['Floor Staff'];
          const isOnDuty = member.dutyStatus === 'On Duty';

          return (
            <article
              key={member.id}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  {member.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={member.avatarUrl}
                      alt={member.name}
                      className="h-12 w-12 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-900 font-display text-sm font-bold text-white dark:bg-emerald-600">
                      {member.name
                        .split(' ')
                        .map((p) => p[0])
                        .join('')
                        .slice(0, 2)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {member.name}
                    </h3>
                    {member.phone && (
                      <a
                        href={`tel:${member.phone.replace(/\s+/g, '')}`}
                        className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-emerald-600 tabular-nums"
                      >
                        <Phone className="h-3 w-3" /> {member.phone}
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold',
                      isOnDuty
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    )}
                  >
                    <span
                      className={cn('h-2 w-2 rounded-full', isOnDuty ? 'bg-emerald-500' : 'bg-slate-400')}
                    />
                    {member.dutyStatus || 'On Duty'}
                  </span>
                  {needsAssistance && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                      <AlertTriangle className="h-3 w-3" /> Issue / Help Reported
                    </span>
                  )}
                </div>
              </div>

              {/* Assignment Categories */}
              <div>
                <div className="text-[11px] font-semibold text-slate-400 mb-1.5">
                  Operational Categories
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_CATEGORIES.map((cat) => {
                    const active = categories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => toggleCategory(member.id, categories, cat)}
                        className={cn(
                          'rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors',
                          active
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                            : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400'
                        )}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Stats & Space Assignment */}
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50">
                <div>
                  <div className="text-slate-400">Task Progress</div>
                  <div className="mt-0.5 font-semibold text-slate-900 dark:text-white tabular-nums">
                    {activeCount} active · {completedCount} completed
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Assigned Space(s)</div>
                  <div className="mt-0.5 font-medium text-slate-800 dark:text-slate-200 truncate">
                    {assignedSpaces.map((s) => s.name).join(', ') || 'Unassigned'}
                  </div>
                </div>
              </div>

              {canAssignSpaces && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Quick Assign to Event Space
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const spc = eventSpaces.find((s) => s.id === e.target.value);
                      if (spc && !spc.assignedStaffIds.includes(member.id)) {
                        assignStaffToSpace(spc.id, [...spc.assignedStaffIds, member.id], spc.responsibleManagerId);
                      }
                      e.target.value = '';
                    }}
                    className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="">+ Add to operational space...</option>
                    {eventSpaces.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.location})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onAssignTask(member.id)}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
                >
                  <ClipboardPlus className="h-3.5 w-3.5" /> Assign Task
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const convId = createConversation(
                      'direct',
                      `Direct · ${member.name}`,
                      [member.id]
                    );
                    if (convId) onMessageMember(convId);
                  }}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  <MessageSquare className="h-3.5 w-3.5" /> Message
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
