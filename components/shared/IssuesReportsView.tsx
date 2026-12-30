'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Plus,
  Send,
  UserCheck,
  X,
} from 'lucide-react';
import { useAveron } from '@/lib/averon-store';
import { hasPermission } from '@/lib/rbac';
import { formatDateTime } from '@/lib/format';
import { IssueCategory, IssueStatus, TaskPriority } from '@/types/averon';
import { cn } from '@/lib/utils';

const ISSUE_CATEGORIES: IssueCategory[] = [
  'Equipment',
  'Missing Supplies',
  'Venue / Space',
  'Guest Incident',
  'Operational Difficulty',
  'Assistance Request',
];

const STATUS_STYLE: Record<IssueStatus, string> = {
  Open: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/60',
  'In Progress':
    'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60',
  Resolved:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60',
  Closed:
    'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

export function IssuesReportsView({
  initialIssueId,
}: {
  initialIssueId?: string | null;
}) {
  const {
    state,
    createOperationalIssue,
    assignIssue,
    updateIssueStatus,
    addIssueComment,
  } = useAveron();

  const canManageIssues = hasPermission(state.activeRole, 'issues:manage');
  const eventIssues = useMemo(
    () =>
      state.operationalIssues
        .filter((i) => i.eventId === state.activeEventId)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [state.operationalIssues, state.activeEventId]
  );

  const eventSpaces = useMemo(
    () => state.eventSpaces.filter((s) => s.eventId === state.activeEventId),
    [state.eventSpaces, state.activeEventId]
  );

  const [statusFilter, setStatusFilter] = useState<'All' | IssueStatus>('All');
  const [selectedId, setSelectedId] = useState<string | null>(initialIssueId || null);
  const [commentText, setCommentText] = useState('');
  const [reportOpen, setReportOpen] = useState(false);

  // New issue form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<IssueCategory>('Equipment');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [spaceId, setSpaceId] = useState(eventSpaces[0]?.id || '');

  const filtered = useMemo(
    () =>
      eventIssues.filter((i) => (statusFilter === 'All' ? true : i.status === statusFilter)),
    [eventIssues, statusFilter]
  );

  const selectedIssue = useMemo(
    () => (selectedId ? eventIssues.find((i) => i.id === selectedId) || null : null),
    [selectedId, eventIssues]
  );

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    const space = eventSpaces.find((s) => s.id === spaceId);
    createOperationalIssue({
      title,
      description,
      category,
      priority,
      spaceId: space?.id,
      location: space?.name,
    });
    setTitle('');
    setDescription('');
    setReportOpen(false);
  };

  const handleComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIssue || !commentText.trim()) return;
    addIssueComment(selectedIssue.id, commentText);
    setCommentText('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Operational Issues & Reports
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track equipment faults, missing supplies, venue hazards, and staff assistance requests.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReportOpen(true)}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
        >
          <Plus className="h-4 w-4" />
          Report Issue
        </button>
      </div>

      {/* Status Filter */}
      <div className="flex flex-wrap gap-1.5">
        {(['All', 'Open', 'In Progress', 'Resolved', 'Closed'] as const).map((tab) => {
          const count =
            tab === 'All'
              ? eventIssues.length
              : eventIssues.filter((i) => i.status === tab).length;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={cn(
                'inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium',
                statusFilter === tab
                  ? 'bg-slate-900 text-white dark:bg-emerald-600'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              )}
            >
              <span>{tab}</span>
              <span className="text-[11px] opacity-75 tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* List */}
        <div className="lg:col-span-6 space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
              <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                No issues in this status
              </p>
            </div>
          ) : (
            filtered.map((issue) => (
              <button
                key={issue.id}
                type="button"
                onClick={() => setSelectedId(issue.id)}
                className={cn(
                  'block w-full rounded-2xl border bg-white p-4 text-left transition-colors dark:bg-slate-900',
                  selectedIssue?.id === issue.id
                    ? 'border-emerald-500 ring-1 ring-emerald-500/20'
                    : 'border-slate-200/80 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="font-semibold text-amber-700 dark:text-amber-300">
                      {issue.priority}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="text-slate-500 dark:text-slate-400">{issue.category}</span>
                  </div>
                  <span className={cn('rounded-lg border px-2 py-0.5 text-[11px] font-semibold', STATUS_STYLE[issue.status])}>
                    {issue.status}
                  </span>
                </div>
                <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                  {issue.title}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                  {issue.description}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                  <span>By {issue.reportedByName}</span>
                  {issue.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" /> {issue.location}
                    </span>
                  )}
                  {issue.assignedToName && (
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                      <UserCheck className="h-3 w-3" /> {issue.assignedToName}
                    </span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Detail Panel */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 h-fit dark:border-slate-800 dark:bg-slate-900">
          {selectedIssue ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                    <span>{selectedIssue.category}</span>
                    <span>·</span>
                    <span className="tabular-nums">{formatDateTime(selectedIssue.createdAt)}</span>
                  </div>
                  <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {selectedIssue.title}
                  </h3>
                </div>
                <span className={cn('rounded-lg border px-2.5 py-1 text-xs font-semibold', STATUS_STYLE[selectedIssue.status])}>
                  {selectedIssue.status}
                </span>
              </div>

              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                {selectedIssue.description}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs rounded-xl border border-slate-100 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
                <div>
                  <span className="text-slate-400">Reported by</span>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {selectedIssue.reportedByName} ({selectedIssue.reportedByRole})
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Location</span>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {selectedIssue.location || 'General Area'}
                  </div>
                </div>
              </div>

              {canManageIssues && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Assign Responsible Person
                    </label>
                    <select
                      value={selectedIssue.assignedToId || ''}
                      onChange={(e) => e.target.value && assignIssue(selectedIssue.id, e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <option value="">Unassigned</option>
                      {state.team.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.role})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Update Status
                    </label>
                    <select
                      value={selectedIssue.status}
                      onChange={(e) =>
                        updateIssueStatus(selectedIssue.id, e.target.value as IssueStatus)
                      }
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <option value="Open">Open</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Resolved">Resolved</option>
                      <option value="Closed">Closed</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Comments Thread */}
              <div className="border-t border-slate-100 pt-4 space-y-3 dark:border-slate-800">
                <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Resolution Notes & Comments ({selectedIssue.comments.length})
                </h4>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {selectedIssue.comments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {c.authorName} ({c.authorRole})
                        </span>
                        <span className="tabular-nums">{formatDateTime(c.createdAt)}</span>
                      </div>
                      <p className="mt-1 text-slate-700 dark:text-slate-300">{c.body}</p>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleComment} className="flex gap-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Add status update or comment..."
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white dark:bg-emerald-600"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-400">
              Select an issue report to inspect details, assign ownership, or add comments.
            </div>
          )}
        </section>
      </div>

      {/* Report Issue Modal */}
      {reportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          onClick={() => setReportOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 space-y-3 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Report Operational Issue
              </h3>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              type="text"
              required
              placeholder="Short issue summary"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as IssueCategory)}
                className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {ISSUE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
            <select
              value={spaceId}
              onChange={(e) => setSpaceId(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="">General Venue Area</option>
              {eventSpaces.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <textarea
              rows={3}
              required
              placeholder="Describe the problem or assistance needed..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <button
              type="submit"
              className="min-h-[42px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
            >
              Submit Report
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
