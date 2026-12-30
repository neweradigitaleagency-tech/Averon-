'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  MapPin,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useAveron } from '@/lib/averon-store';
import { formatDateTime } from '@/lib/format';
import { StaffTask, TaskCategory, TaskPriority, TaskStatus } from '@/types/averon';
import { cn } from '@/lib/utils';

const TASK_CATEGORIES: TaskCategory[] = [
  'Setup',
  'Guest Assistance',
  'Floor Operations',
  'Cleaning',
  'Logistics',
  'Equipment',
  'General Operations',
  'Floor Staff',
  'Setup Staff',
  'Cleaning Staff',
  'Runner',
];

const STATUS_STYLE: Record<TaskStatus, string> = {
  Pending: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60',
  'In Progress': 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900/60',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60',
  Cancelled: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
};

export function ManagerTasksView({
  initialTaskId,
  preselectedAssigneeId,
}: {
  initialTaskId?: string | null;
  preselectedAssigneeId?: string | null;
}) {
  const {
    state,
    createStaffTask,
    updateStaffTask,
    addTaskComment,
    deleteStaffTask,
    reviewStaffTaskApproval,
  } = useAveron();

  const eventTasks = useMemo(
    () =>
      state.staffTasks
        .filter((t) => t.eventId === state.activeEventId)
        .sort((a, b) => new Date(b.assignedAt).getTime() - new Date(a.assignedAt).getTime()),
    [state.staffTasks, state.activeEventId]
  );

  const staffMembers = useMemo(
    () => state.team.filter((m) => m.role === 'staff'),
    [state.team]
  );

  const eventSpaces = useMemo(
    () => state.eventSpaces.filter((s) => s.eventId === state.activeEventId),
    [state.eventSpaces, state.activeEventId]
  );

  const [statusFilter, setStatusFilter] = useState<'All' | TaskStatus>('All');
  const [selectedId, setSelectedId] = useState<string | null>(initialTaskId || null);
  const [editorOpen, setEditorOpen] = useState(Boolean(preselectedAssigneeId));
  const [editingTask, setEditingTask] = useState<StaffTask | null>(null);
  const [commentText, setCommentText] = useState('');

  const filtered = useMemo(
    () => eventTasks.filter((t) => (statusFilter === 'All' ? true : t.status === statusFilter)),
    [eventTasks, statusFilter]
  );

  const selectedTask = useMemo(
    () => (selectedId ? eventTasks.find((t) => t.id === selectedId) || null : null),
    [selectedId, eventTasks]
  );

  const handleComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !commentText.trim()) return;
    addTaskComment(selectedTask.id, commentText);
    setCommentText('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Task Management & Staff Coordination
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Directly connected to the Staff module — assignments, edits, and approvals sync in real time.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingTask(null);
            setEditorOpen(true);
          }}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
        >
          <Plus className="h-4 w-4" />
          Create Task
        </button>
      </div>

      {/* Status Filter */}
      <div className="flex flex-wrap gap-1.5">
        {(['All', 'Pending', 'In Progress', 'Completed', 'Cancelled'] as const).map((tab) => {
          const count =
            tab === 'All' ? eventTasks.length : eventTasks.filter((t) => t.status === tab).length;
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
        {/* Tasks List */}
        <div className="lg:col-span-6 space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
              <ClipboardList className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                No tasks in this view
              </p>
            </div>
          ) : (
            filtered.map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => setSelectedId(task.id)}
                className={cn(
                  'block w-full rounded-2xl border bg-white p-4 text-left transition-colors dark:bg-slate-900',
                  selectedTask?.id === task.id
                    ? 'border-emerald-500 ring-1 ring-emerald-500/20'
                    : 'border-slate-200/80 hover:border-slate-300 dark:border-slate-800'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'font-semibold',
                        task.priority === 'Urgent'
                          ? 'text-rose-600 dark:text-rose-400'
                          : task.priority === 'High'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                      )}
                    >
                      {task.priority}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="text-slate-500 dark:text-slate-400">{task.category}</span>
                  </div>
                  <span className={cn('rounded-lg border px-2 py-0.5 font-semibold', STATUS_STYLE[task.status])}>
                    {task.status}
                  </span>
                </div>

                <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                  {task.title}
                </h3>

                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    Assigned:{' '}
                    <strong className="text-slate-700 dark:text-slate-200">
                      {task.assignedToIds
                        .map((id) => state.team.find((m) => m.id === id)?.name.split(' ')[0])
                        .filter(Boolean)
                        .join(', ') || 'Unassigned'}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="h-3 w-3" /> {formatDateTime(task.deadline)}
                  </span>
                  {task.requiresApproval && task.approvalStatus === 'Pending Review' && (
                    <span className="font-semibold text-amber-600 dark:text-amber-400">
                      Needs Review
                    </span>
                  )}
                  {task.reports.length > 0 && (
                    <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                      <AlertTriangle className="h-3 w-3" /> {task.reports.length} report(s)
                    </span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Task Detail, Comments & Review */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 h-fit dark:border-slate-800 dark:bg-slate-900">
          {selectedTask ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-semibold text-slate-500">{selectedTask.category}</span>
                    <span className={cn('rounded-md border px-2 py-0.5 font-semibold', STATUS_STYLE[selectedTask.status])}>
                      {selectedTask.status}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {selectedTask.title}
                  </h3>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTask(selectedTask);
                      setEditorOpen(true);
                    }}
                    aria-label="Edit task"
                    className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteStaffTask(selectedTask.id);
                      setSelectedId(null);
                    }}
                    aria-label="Delete task"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-900/60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                {selectedTask.description}
              </p>

              {selectedTask.attachmentUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={selectedTask.attachmentUrl}
                  alt="Task reference"
                  className="max-h-48 w-full rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                />
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/50">
                <div>
                  <span className="text-slate-400">Assigned Staff</span>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {selectedTask.assignedToIds
                      .map((id) => state.team.find((m) => m.id === id)?.name)
                      .filter(Boolean)
                      .join(', ') || 'None'}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Location / Zone</span>
                  <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1">
                    <MapPin className="h-3 w-3 text-emerald-500" />
                    {selectedTask.location || 'General Area'}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Deadline</span>
                  <div className="font-medium tabular-nums text-slate-800 dark:text-slate-200">
                    {formatDateTime(selectedTask.deadline)}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Approval Status</span>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {selectedTask.requiresApproval ? selectedTask.approvalStatus : 'Not required'}
                  </div>
                </div>
              </div>

              {/* Management Approval Actions */}
              {selectedTask.requiresApproval && selectedTask.status === 'Completed' && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 flex-1">
                    Review completed work
                  </span>
                  <button
                    type="button"
                    onClick={() => reviewStaffTaskApproval(selectedTask.id, 'Approved')}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => reviewStaffTaskApproval(selectedTask.id, 'Changes Requested')}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-800 dark:bg-slate-900 dark:text-amber-300"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Request Fix
                  </button>
                </div>
              )}

              {/* Quick Cancel */}
              {selectedTask.status !== 'Cancelled' && selectedTask.status !== 'Completed' && (
                <button
                  type="button"
                  onClick={() => updateStaffTask(selectedTask.id, { status: 'Cancelled' })}
                  className="text-xs font-semibold text-rose-600 hover:underline dark:text-rose-400"
                >
                  Cancel this task
                </button>
              )}

              {/* Comments */}
              <div className="border-t border-slate-100 pt-4 space-y-2.5 dark:border-slate-800">
                <h4 className="text-xs font-semibold text-slate-500">
                  Task Comments ({selectedTask.comments?.length || 0})
                </h4>
                <div className="max-h-40 space-y-2 overflow-y-auto">
                  {(selectedTask.comments || []).map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-slate-800/60"
                    >
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {c.authorName} ({c.authorRole})
                        </span>
                        <span className="tabular-nums">{formatDateTime(c.createdAt)}</span>
                      </div>
                      <p className="mt-0.5 text-slate-700 dark:text-slate-300">{c.body}</p>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleComment} className="flex gap-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Add comment or instruction..."
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex min-h-[44px] items-center rounded-xl bg-slate-900 px-3 text-white dark:bg-emerald-600"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-400">
              Select a task to inspect progress, add comments, edit/reassign, or review completion.
            </div>
          )}
        </section>
      </div>

      {editorOpen && (
        <TaskEditorModal
          initial={editingTask}
          preselectedAssigneeId={preselectedAssigneeId}
          staffMembers={staffMembers}
          spaces={eventSpaces}
          defaultRequireApproval={
            state.rolePreferences[state.activeRole]?.defaultRequireTaskApproval ?? false
          }
          onClose={() => setEditorOpen(false)}
          onSubmit={(payload) => {
            if (editingTask) {
              updateStaffTask(editingTask.id, payload);
            } else {
              createStaffTask(payload);
            }
            setEditorOpen(false);
          }}
        />
      )}
    </div>
  );
}

function TaskEditorModal({
  initial,
  preselectedAssigneeId,
  staffMembers,
  spaces,
  defaultRequireApproval,
  onClose,
  onSubmit,
}: {
  initial: StaffTask | null;
  preselectedAssigneeId?: string | null;
  staffMembers: ReturnType<typeof useAveron>['state']['team'];
  spaces: ReturnType<typeof useAveron>['state']['eventSpaces'];
  defaultRequireApproval: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    description: string;
    category: TaskCategory;
    priority: TaskPriority;
    assignedToIds: string[];
    deadline: string;
    instructions?: string;
    location?: string;
    spaceId?: string;
    attachmentUrl?: string;
    requiresApproval: boolean;
  }) => void;
}) {
  const [title, setTitle] = useState(initial?.title || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [category, setCategory] = useState<TaskCategory>(initial?.category || 'Floor Operations');
  const [priority, setPriority] = useState<TaskPriority>(initial?.priority || 'Medium');
  const [assignedToIds, setAssignedToIds] = useState<string[]>(
    initial?.assignedToIds ||
      (preselectedAssigneeId ? [preselectedAssigneeId] : staffMembers[0] ? [staffMembers[0].id] : [])
  );
  const [deadline, setDeadline] = useState(() =>
    initial?.deadline
      ? new Date(initial.deadline).toISOString().slice(0, 16)
      : new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 16)
  );
  const [spaceId, setSpaceId] = useState(initial?.spaceId || spaces[0]?.id || '');
  const [instructions, setInstructions] = useState(initial?.instructions || '');
  const [requiresApproval, setRequiresApproval] = useState(
    initial?.requiresApproval ?? defaultRequireApproval
  );
  const [attachmentUrl, setAttachmentUrl] = useState(initial?.attachmentUrl || '');
  const imgRef = useRef<HTMLInputElement | null>(null);

  const toggleStaff = (id: string) => {
    setAssignedToIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAttachmentUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim() || assignedToIds.length === 0) return;
          const spc = spaces.find((s) => s.id === spaceId);
          onSubmit({
            title: title.trim(),
            description: description.trim() || title.trim(),
            category,
            priority,
            assignedToIds,
            deadline: new Date(deadline).toISOString(),
            instructions: instructions.trim() || undefined,
            location: spc?.name || initial?.location,
            spaceId: spc?.id,
            attachmentUrl: attachmentUrl || undefined,
            requiresApproval,
          });
        }}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 space-y-3 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            {initial ? 'Edit / Reassign Task' : 'Create & Assign Task'}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="h-5 w-5" />
          </button>
        </div>

        <input
          type="text"
          required
          placeholder="Task title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />

        <textarea
          rows={2}
          placeholder="Task description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />

        <div className="grid grid-cols-2 gap-3">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as TaskCategory)}
            className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            {TASK_CATEGORIES.map((c) => (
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

        <div className="grid grid-cols-2 gap-3">
          <select
            value={spaceId}
            onChange={(e) => setSpaceId(e.target.value)}
            className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="">General Area</option>
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            type="datetime-local"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <div>
          <div className="text-[11px] font-semibold text-slate-500 mb-1.5">
            Assign Staff Member(s) *
          </div>
          <div className="flex flex-wrap gap-1.5">
            {staffMembers.map((m) => {
              const selected = assignedToIds.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleStaff(m.id)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1.5 text-xs font-medium',
                    selected
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  )}
                >
                  {m.name} ({m.dutyStatus || 'On Duty'})
                </button>
              );
            })}
          </div>
        </div>

        <input
          type="text"
          placeholder="Additional instructions (optional)"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />

        <div className="flex items-center justify-between gap-2 pt-1">
          <input ref={imgRef} type="file" accept="image/*" onChange={handleAttach} className="hidden" />
          <button
            type="button"
            onClick={() => imgRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
          >
            <Camera className="h-3.5 w-3.5" />
            {attachmentUrl ? 'Change Image' : 'Attach Reference'}
          </button>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={requiresApproval}
              onChange={(e) => setRequiresApproval(e.target.checked)}
            />
            Require Manager Approval
          </label>
        </div>

        <button
          type="submit"
          disabled={assignedToIds.length === 0}
          className="min-h-[42px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-emerald-600"
        >
          {initial ? 'Save Task Updates' : 'Create & Notify Staff'}
        </button>
      </form>
    </div>
  );
}
