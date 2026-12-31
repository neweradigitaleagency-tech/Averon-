'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  Calendar,
  Camera,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  Globe,
  HardDrive,
  HelpCircle,
  Info,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  MessageSquare,
  Monitor,
  Moon,
  Phone,
  Play,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldCheck,
  Sun,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useAveron } from '@/lib/averon-store';
import { formatDateTime } from '@/lib/format';
import { COPY } from '@/lib/i18n';
import { TeamCommunicationView } from '@/components/shared/TeamCommunicationView';
import { VenueLayoutView } from '@/components/shared/VenueLayoutView';
import {
  AnnouncementType,
  DeepLinkTarget,
  StaffTask,
  TaskPriority,
  TaskStatus,
  TeamMember,
} from '@/types/averon';
import { cn } from '@/lib/utils';

interface StaffWorkspaceProps {
  activeTab: string;
  isDark: boolean;
  onApplyThemeMode: (mode: 'light' | 'dark' | 'system') => void;
  onNavigate: (tab: string) => void;
  deepLink?: DeepLinkTarget | null;
}

const PRIORITY_STYLES: Record<TaskPriority, { text: string; bg: string; dot: string }> = {
  Urgent: {
    text: 'text-rose-700 dark:text-rose-300',
    bg: 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900/60',
    dot: 'bg-rose-500',
  },
  High: {
    text: 'text-amber-700 dark:text-amber-300',
    bg: 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900/60',
    dot: 'bg-amber-500',
  },
  Medium: {
    text: 'text-sky-700 dark:text-sky-300',
    bg: 'bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-900/60',
    dot: 'bg-sky-500',
  },
  Low: {
    text: 'text-slate-600 dark:text-slate-300',
    bg: 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
};

const STATUS_STYLES: Record<TaskStatus, string> = {
  Pending:
    'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/40 dark:border-amber-900/60',
  'In Progress':
    'text-sky-700 bg-sky-50 border-sky-200 dark:text-sky-300 dark:bg-sky-950/40 dark:border-sky-900/60',
  Completed:
    'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/40 dark:border-emerald-900/60',
  Cancelled:
    'text-slate-500 bg-slate-100 border-slate-200 dark:text-slate-400 dark:bg-slate-800 dark:border-slate-700',
};

const ANNOUNCEMENT_STYLES: Record<AnnouncementType, { label: string; color: string; border: string }> = {
  Urgent: {
    label: 'Urgent',
    color: 'text-rose-700 dark:text-rose-300',
    border: 'border-l-rose-500',
  },
  Operational: {
    label: 'Operational',
    color: 'text-amber-700 dark:text-amber-300',
    border: 'border-l-amber-500',
  },
  'Schedule Change': {
    label: 'Schedule Change',
    color: 'text-sky-700 dark:text-sky-300',
    border: 'border-l-sky-500',
  },
  General: {
    label: 'General',
    color: 'text-emerald-700 dark:text-emerald-300',
    border: 'border-l-emerald-500',
  },
};

const PRIORITY_RANK: Record<TaskPriority, number> = {
  Urgent: 0,
  High: 1,
  Medium: 2,
  Low: 3,
};

function getInitials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function StaffWorkspace({
  activeTab,
  isDark,
  onApplyThemeMode,
  onNavigate,
  deepLink,
}: StaffWorkspaceProps) {
  const {
    state,
    effectiveOnline,
    isSyncing,
    syncNow,
    setDutyStatus,
    updateStaffTaskStatus,
    submitTaskReport,
    addTaskComment,
    markAnnouncementRead,
    markAllAnnouncementsRead,
    markNotificationRead,
    updateStaffProfile,
    updateStaffPreferences,
    validateTicketPickup,
    clearDeepLink,
    pushToast,
  } = useAveron();

  const staffMember = useMemo(
    () =>
      state.team.find((m) => m.id === state.activeMemberId && m.role === 'staff') ||
      state.team.find((m) => m.role === 'staff') ||
      state.team[0],
    [state.team, state.activeMemberId]
  );

  const activeEvent = useMemo(
    () => state.events.find((e) => e.id === state.activeEventId) || state.events[0],
    [state.events, state.activeEventId]
  );

  // Strictly scoped to this Staff member & active event
  const myTasks = useMemo(
    () =>
      state.staffTasks
        .filter(
          (t) =>
            t.eventId === state.activeEventId &&
            staffMember &&
            t.assignedToIds.includes(staffMember.id)
        )
        .sort((a, b) => {
          const rankDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
          if (rankDiff !== 0) return rankDiff;
          return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
        }),
    [state.staffTasks, state.activeEventId, staffMember]
  );

  const eventAnnouncements = useMemo(
    () =>
      state.announcements
        .filter((a) => a.eventId === state.activeEventId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [state.announcements, state.activeEventId]
  );

  const operationalNotifications = useMemo(
    () =>
      state.notifications
        .filter(
          (n) =>
            n.targetRoles.includes('staff') &&
            (n.category === 'task' || n.category === 'announcement' || n.category === 'system' || n.category === 'order')
        )
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [state.notifications]
  );

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [pickupQuery, setPickupQuery] = useState('');

  const readyOrders = useMemo(
    () =>
      state.orders.filter(
        (o) =>
          o.eventId === state.activeEventId &&
          o.fulfillmentStatus === 'Ready' &&
          (!staffMember?.assignedBarId || o.barId === staffMember.assignedBarId),
      ),
    [state.orders, state.activeEventId, staffMember],
  );
  const filteredReadyOrders = pickupQuery.trim()
    ? readyOrders.filter((o) => o.ticketCode.toLowerCase().includes(pickupQuery.trim().toLowerCase()))
    : readyOrders;
  const effectiveTaskId =
    selectedTaskId || (deepLink?.entityType === 'task' && activeTab === 'tasks' ? deepLink.entityId || null : null);
  const selectedTask = useMemo(
    () => (effectiveTaskId ? myTasks.find((t) => t.id === effectiveTaskId) || null : null),
    [effectiveTaskId, myTasks]
  );

  const lang = state.staffPreferences.language;
  const isFr = lang === 'fr';

  const taskCounts = useMemo(
    () => ({
      pending: myTasks.filter((t) => t.status === 'Pending').length,
      inProgress: myTasks.filter((t) => t.status === 'In Progress').length,
      completed: myTasks.filter((t) => t.status === 'Completed').length,
    }),
    [myTasks]
  );

  const unreadAnnouncements = useMemo(
    () =>
      staffMember
        ? eventAnnouncements.filter((a) => !a.readByIds.includes(staffMember.id)).length
        : 0,
    [eventAnnouncements, staffMember]
  );

  if (!staffMember || !activeEvent) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          {isFr ? 'Aucun événement actif assigné.' : 'No active event assignment found.'}
        </p>
      </div>
    );
  }

  return (
    <>
      {activeTab === 'dashboard' && (
        <>
        <section className="mb-4 rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {isFr ? 'Ramassage des tickets prêts' : 'Ready ticket pickup'}
            </h2>
            <input
              type="text"
              value={pickupQuery}
              onChange={(e) => setPickupQuery(e.target.value)}
              placeholder="#AV-…"
              aria-label={isFr ? 'Rechercher un ticket' : 'Search ticket code'}
              className="min-h-[44px] w-40 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          {filteredReadyOrders.length === 0 ? (
            <p className="mt-3 text-xs text-slate-400">
              {isFr ? 'Aucun ticket prêt à ramasser.' : 'No ready tickets to pick up.'}
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {filteredReadyOrders.map((o) => (
                <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
                  <div>
                    <span className="font-mono font-bold text-emerald-800 dark:text-emerald-300">{o.ticketCode}</span>
                    <span className="mx-2 text-slate-400">·</span>
                    <span className="text-slate-700 dark:text-slate-300">
                      {o.barName} ({o.items.map((i) => `${i.qty}x ${i.name}`).join(', ')})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => validateTicketPickup(o.id)}
                    className="min-h-[44px] rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    {isFr ? 'Confirmer le ramassage' : 'Confirm pickup'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
        <StaffDashboardView
          staffMember={staffMember}
          activeEvent={activeEvent}
          taskCounts={taskCounts}
          myTasks={myTasks}
          announcements={eventAnnouncements}
          notifications={operationalNotifications}
          unreadAnnouncements={unreadAnnouncements}
          isFr={isFr}
          onToggleDuty={() =>
            setDutyStatus(staffMember.dutyStatus === 'On Duty' ? 'Off Duty' : 'On Duty')
          }
          onOpenTask={(id) => setSelectedTaskId(id)}
          onNavigate={onNavigate}
          onAcknowledgeNotification={markNotificationRead}
        />
        </>
      )}

      {activeTab === 'tasks' && (
        <StaffTasksView
          tasks={myTasks}
          isFr={isFr}
          onOpenTask={(id) => setSelectedTaskId(id)}
          onQuickStart={(id) => updateStaffTaskStatus(id, 'In Progress')}
          onQuickComplete={(id) => updateStaffTaskStatus(id, 'Completed')}
        />
      )}

      {activeTab === 'event_info' && (
        <StaffEventInfoView
          activeEvent={activeEvent}
          pinnedAnnouncements={eventAnnouncements.filter(
            (a) => a.type === 'Urgent' || a.type === 'Operational'
          )}
          isFr={isFr}
          onNavigate={onNavigate}
          initialSpaceId={deepLink?.entityType === 'space' ? deepLink.entityId : undefined}
        />
      )}

      {activeTab === 'announcements' && (
        <StaffAnnouncementsView
          announcements={eventAnnouncements}
          staffId={staffMember.id}
          unreadCount={unreadAnnouncements}
          isFr={isFr}
          onMarkRead={markAnnouncementRead}
          onMarkAllRead={markAllAnnouncementsRead}
        />
      )}

      {activeTab === 'messages' && (
        <TeamCommunicationView
          key={`staff-msg-${deepLink?.nonce ?? 0}`}
          initialConversationId={
            deepLink?.entityType === 'conversation' ? deepLink.entityId : undefined
          }
          initialMode="chats"
        />
      )}

      {activeTab === 'profile' && (
        <StaffProfileForm
          key={`${staffMember.id}-${staffMember.name}-${staffMember.phone ?? ''}-${staffMember.avatarUrl ?? ''}`}
          staffMember={staffMember}
          eventName={activeEvent.name}
          eventVenue={activeEvent.venue}
          isFr={isFr}
          onSave={updateStaffProfile}
          onError={(msg) =>
            pushToast({ title: isFr ? 'Image invalide' : 'Invalid image', description: msg, tone: 'error' })
          }
        />
      )}

      {activeTab === 'settings' && (
        <StaffSettingsView
          preferences={state.staffPreferences}
          isDark={isDark}
          effectiveOnline={effectiveOnline}
          isSyncing={isSyncing}
          lastSyncedAt={state.lastSyncedAt}
          queuedCount={state.syncQueue.filter((q) => q.status === 'queued').length}
          staffEmail={staffMember.email}
          onUpdatePreferences={updateStaffPreferences}
          onApplyThemeMode={onApplyThemeMode}
          onSyncNow={syncNow}
          onLogoutConfirmed={() => {
            setDutyStatus('Off Duty');
            onNavigate('dashboard');
            pushToast({
              title: isFr ? 'Session déconnectée (Démo)' : 'Logged Out (Demo Mode)',
              description: isFr
                ? 'Statut passé Hors service. Authentification réelle requise en production.'
                : 'Duty status switched to Off Duty. Connect auth provider for live sign-out.',
              tone: 'info',
            });
          }}
        />
      )}

      {/* Task Details & Execution Modal */}
      <AnimatePresence>
        {selectedTask && (
          <TaskDetailModal
            key={selectedTask.id}
            task={selectedTask}
            isFr={isFr}
            onClose={() => {
              setSelectedTaskId(null);
              if (deepLink?.entityType === 'task') clearDeepLink();
            }}
            onStart={() => updateStaffTaskStatus(selectedTask.id, 'In Progress')}
            onComplete={() => updateStaffTaskStatus(selectedTask.id, 'Completed')}
            onSubmitReport={(type, message) => submitTaskReport(selectedTask.id, type, message)}
            onAddComment={(text) => addTaskComment(selectedTask.id, text)}
          />
        )}
      </AnimatePresence>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. DASHBOARD VIEW                                                          */
/* -------------------------------------------------------------------------- */

function StaffDashboardView({
  staffMember,
  activeEvent,
  taskCounts,
  myTasks,
  announcements,
  notifications,
  unreadAnnouncements,
  isFr,
  onToggleDuty,
  onOpenTask,
  onNavigate,
  onAcknowledgeNotification,
}: {
  staffMember: TeamMember;
  activeEvent: NonNullable<ReturnType<typeof useAveron>['state']['events'][number]>;
  taskCounts: { pending: number; inProgress: number; completed: number };
  myTasks: StaffTask[];
  announcements: ReturnType<typeof useAveron>['state']['announcements'];
  notifications: ReturnType<typeof useAveron>['state']['notifications'];
  unreadAnnouncements: number;
  isFr: boolean;
  onToggleDuty: () => void;
  onOpenTask: (id: string) => void;
  onNavigate: (tab: string) => void;
  onAcknowledgeNotification: (id: string) => void;
}) {
  const isOnDuty = staffMember.dutyStatus === 'On Duty';
  const activePreview = myTasks
    .filter((t) => t.status === 'Pending' || t.status === 'In Progress')
    .slice(0, 4);
  const recentAnnouncements = announcements.slice(0, 3);
  const recentNotifications = notifications.slice(0, 4);

  return (
    <div className="space-y-5">
      {/* Welcome & Duty Header */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {staffMember.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={staffMember.avatarUrl}
                alt={staffMember.name}
                className="h-14 w-14 shrink-0 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-900 font-display text-lg font-bold text-white dark:bg-emerald-600">
                {getInitials(staffMember.name)}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {isFr ? 'Bon retour,' : 'Welcome back,'}
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                {staffMember.name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 truncate">
                {isFr ? 'Staff Opérationnel' : 'Operational Staff'}
                {staffMember.staffCategories && staffMember.staffCategories.length > 0 && (
                  <>
                    <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                    <span>{staffMember.staffCategories.join(' · ')}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isOnDuty}
            onClick={onToggleDuty}
            className={cn(
              'inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2.5 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors',
              isOnDuty
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950/80'
                : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            )}
          >
            <span
              className={cn(
                'h-2.5 w-2.5 rounded-full',
                isOnDuty ? 'bg-emerald-500' : 'bg-slate-400'
              )}
              aria-hidden="true"
            />
            <span>{isOnDuty ? (isFr ? 'En service' : 'On Duty') : isFr ? 'Hors service' : 'Off Duty'}</span>
          </button>
        </div>

        {/* Active Event Summary Strip */}
        <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-white">{activeEvent.name}</span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-slate-400" />
              {activeEvent.venue}
            </span>
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              {activeEvent.dateLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('event_info')}
            className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-600 dark:text-emerald-400 dark:hover:text-emerald-300 self-start sm:self-center"
          >
            {isFr ? 'Infos événement' : 'Event Info'}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      {/* Task Counts Overview (Clean Operational KPIs) */}
      <section className="grid grid-cols-3 gap-3 sm:gap-4" aria-label="Assigned task counts">
        <button
          type="button"
          onClick={() => onNavigate('tasks')}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 text-left transition-colors hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-amber-700/70"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
              {isFr ? 'En attente' : 'Pending'}
            </span>
            <Clock className="h-4 w-4 text-amber-500 shrink-0 hidden sm:block" />
          </div>
          <div className="mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
            {taskCounts.pending}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tasks')}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 text-left transition-colors hover:border-sky-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-700/70"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
              {isFr ? 'En cours' : 'In Progress'}
            </span>
            <Play className="h-4 w-4 text-sky-500 shrink-0 hidden sm:block" />
          </div>
          <div className="mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
            {taskCounts.inProgress}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tasks')}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 text-left transition-colors hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700/70"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
              {isFr ? 'Terminées' : 'Completed'}
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 hidden sm:block" />
          </div>
          <div className="mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
            {taskCounts.completed}
          </div>
        </button>
      </section>

      {/* Main Content Split: Active Tasks + Announcements & Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Assigned Tasks Preview */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {isFr ? 'Tâches assignées prioritaires' : 'Assigned Tasks Overview'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activePreview.length}{' '}
                {isFr ? 'tâche(s) active(s) à exécuter' : 'active task(s) requiring attention'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {isFr ? 'Voir tout' : 'View all'}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {activePreview.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center dark:border-slate-700">
              <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-500" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                {isFr ? 'Toutes vos tâches actives sont terminées' : 'You are all caught up'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isFr
                  ? 'Les nouvelles missions assignées par le manager apparaîtront ici.'
                  : 'New tasks assigned by management will appear here.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {activePreview.map((task) => {
                const pStyle = PRIORITY_STYLES[task.priority];
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onOpenTask(task.id)}
                    className="flex w-full items-start justify-between gap-3 py-3.5 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-lg px-2 -mx-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className={cn('inline-flex items-center gap-1 font-semibold', pStyle.text)}>
                          <span className={cn('h-1.5 w-1.5 rounded-full', pStyle.dot)} />
                          {task.priority}
                        </span>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="font-medium text-slate-500 dark:text-slate-400">
                          {task.category}
                        </span>
                        {task.location && (
                          <>
                            <span className="text-slate-300 dark:text-slate-600">·</span>
                            <span className="text-slate-500 dark:text-slate-400 truncate">
                              {task.location}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {task.title}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {isFr ? 'Échéance :' : 'Due:'} {formatDateTime(task.deadline)}
                      </div>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 rounded-lg border px-2 py-1 text-[11px] font-semibold',
                        STATUS_STYLES[task.status]
                      )}
                    >
                      {task.status}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Announcements + Operational Notifications */}
        <div className="lg:col-span-5 space-y-5">
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isFr ? 'Annonces récentes' : 'Recent Announcements'}
                </h3>
                {unreadAnnouncements > 0 && (
                  <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {unreadAnnouncements}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('announcements')}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-600 dark:text-emerald-400"
              >
                {isFr ? 'Tout voir' : 'See all'}
              </button>
            </div>

            {recentAnnouncements.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isFr ? 'Aucune annonce publiée.' : 'No announcements posted yet.'}
              </p>
            ) : (
              <div className="space-y-3">
                {recentAnnouncements.map((ann) => {
                  const isUnread = !ann.readByIds.includes(staffMember.id);
                  const style = ANNOUNCEMENT_STYLES[ann.type];
                  return (
                    <button
                      key={ann.id}
                      type="button"
                      onClick={() => onNavigate('announcements')}
                      className={cn(
                        'block w-full rounded-xl border border-slate-100 border-l-4 p-3 text-left transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60',
                        style.border,
                        isUnread && 'bg-emerald-50/30 dark:bg-emerald-950/15'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className={cn('font-semibold', style.color)}>{style.label}</span>
                        <span className="text-slate-400 tabular-nums">
                          {formatDateTime(ann.createdAt)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5">
                        {isUnread && (
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
                            aria-label="Unread"
                          />
                        )}
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {ann.title}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 mb-3">
              <Bell className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {isFr ? 'Notifications opérationnelles' : 'Operational Notifications'}
              </h3>
            </div>

            {recentNotifications.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isFr ? 'Aucune notification importante.' : 'No operational notifications.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentNotifications.map((n) => (
                  <div key={n.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div
                        className={cn(
                          'text-xs font-semibold',
                          n.severity === 'error'
                            ? 'text-rose-700 dark:text-rose-300'
                            : n.severity === 'warning'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-slate-900 dark:text-white'
                        )}
                      >
                        {n.title}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {n.message}
                      </p>
                    </div>
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => onAcknowledgeNotification(n.id)}
                        className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        {isFr ? 'OK' : 'Ack'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. MY TASKS VIEW (Read & Execute Only)                                     */
/* -------------------------------------------------------------------------- */

function StaffTasksView({
  tasks,
  isFr,
  onOpenTask,
  onQuickStart,
  onQuickComplete,
}: {
  tasks: StaffTask[];
  isFr: boolean;
  onOpenTask: (id: string) => void;
  onQuickStart: (id: string) => void;
  onQuickComplete: (id: string) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'All' | TaskStatus>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TaskPriority>('All');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (statusFilter !== 'All' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'All' && t.priority !== priorityFilter) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.description.toLowerCase().includes(q) &&
        !t.category.toLowerCase().includes(q) &&
        !(t.location || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tasks, statusFilter, priorityFilter, search]);

  const statusTabs: ('All' | TaskStatus)[] = ['All', 'Pending', 'In Progress', 'Completed', 'Cancelled'];

  return (
    <div className="space-y-4">
      {/* Scope & Filters */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {isFr ? 'Vos tâches assignées' : 'Your Assigned Tasks'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isFr
                ? 'Les tâches sont créées et assignées uniquement par la direction.'
                : 'Tasks are created and assigned exclusively by the Manager or Party Owner.'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <Lock className="h-3.5 w-3.5" />
            {isFr ? 'Exécution & signalement uniquement' : 'Execution & reporting only'}
          </span>
        </div>

        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isFr ? 'Rechercher une tâche ou zone...' : 'Search tasks, category, or area...'}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'All' | TaskPriority)}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="All">{isFr ? 'Toutes priorités' : 'All Priorities'}</option>
            <option value="Urgent">Urgent</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {statusTabs.map((tab) => {
            const count = tab === 'All' ? tasks.length : tasks.filter((t) => t.status === tab).length;
            const active = statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={cn(
                  'inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors',
                  active
                    ? 'bg-slate-900 text-white dark:bg-emerald-600'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                )}
              >
                <span>{tab}</span>
                <span className={cn('text-[11px] tabular-nums', active ? 'text-white/80' : 'text-slate-400')}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Task Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <ClipboardList className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
            {isFr ? 'Aucune tâche trouvée' : 'No matching tasks assigned'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {isFr
              ? 'Essayez de modifier vos filtres ou attendez une nouvelle assignation.'
              : 'Adjust your filters or check back once management assigns new duties.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filtered.map((task) => {
            const pStyle = PRIORITY_STYLES[task.priority];
            return (
              <article
                key={task.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className={cn('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold', pStyle.bg, pStyle.text)}>
                        <span className={cn('h-1.5 w-1.5 rounded-full', pStyle.dot)} />
                        {task.priority}
                      </span>
                      <span className="font-medium text-slate-600 dark:text-slate-300">
                        {task.category}
                      </span>
                    </div>
                    <span className={cn('rounded-lg border px-2 py-0.5 text-[11px] font-semibold', STATUS_STYLES[task.status])}>
                      {task.status}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenTask(task.id)}
                    className="mt-3 block w-full text-left group"
                  >
                    <h3 className="text-base font-semibold text-slate-900 group-hover:text-emerald-700 dark:text-white dark:group-hover:text-emerald-400">
                      {task.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300 line-clamp-2">
                      {task.description}
                    </p>
                  </button>

                  <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                    <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      <User className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {task.assignedByName} ({task.assignedByRole === 'owner' ? 'Owner' : 'Manager'})
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 tabular-nums">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {isFr ? 'Échéance :' : 'Due:'} {formatDateTime(task.deadline)}
                      </span>
                    </div>
                    {task.location && (
                      <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 sm:col-span-2">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{task.location}</span>
                      </div>
                    )}
                  </dl>

                  {task.requiresApproval && (
                    <div className="mt-3 flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>
                        {isFr ? 'Validation requise :' : 'Approval status:'}{' '}
                        <strong className="font-semibold text-slate-900 dark:text-white">
                          {task.approvalStatus}
                        </strong>
                      </span>
                    </div>
                  )}

                  {task.reports.length > 0 && (
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {task.reports.length} {isFr ? 'rapport(s) envoyé(s)' : 'report(s) submitted'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Action Footer */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onOpenTask(task.id)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {isFr ? 'Voir détails' : 'View details'}
                  </button>

                  {task.status === 'Pending' && (
                    <button
                      type="button"
                      onClick={() => onQuickStart(task.id)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {isFr ? 'Démarrer' : 'Start Task'}
                    </button>
                  )}

                  {task.status === 'In Progress' && (
                    <button
                      type="button"
                      onClick={() => onQuickComplete(task.id)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {isFr ? 'Terminer' : 'Mark Completed'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* TASK DETAIL & REPORTING MODAL                                              */
/* -------------------------------------------------------------------------- */

function TaskDetailModal({
  task,
  isFr,
  onClose,
  onStart,
  onComplete,
  onSubmitReport,
  onAddComment,
}: {
  task: StaffTask;
  isFr: boolean;
  onClose: () => void;
  onStart: () => void;
  onComplete: () => void;
  onSubmitReport: (type: 'problem' | 'assistance', message: string) => void;
  onAddComment: (text: string) => void;
}) {
  const [reportMode, setReportMode] = useState<'problem' | 'assistance' | null>(null);
  const [reportText, setReportText] = useState('');
  const [commentText, setCommentText] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSendReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportMode || !reportText.trim()) return;
    onSubmitReport(reportMode, reportText);
    setReportText('');
    setReportMode(null);
  };

  const pStyle = PRIORITY_STYLES[task.priority];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.98 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className={cn('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold', pStyle.bg, pStyle.text)}>
                <span className={cn('h-1.5 w-1.5 rounded-full', pStyle.dot)} />
                {task.priority}
              </span>
              <span className="font-medium text-slate-500 dark:text-slate-400">{task.category}</span>
              <span className={cn('rounded-md border px-2 py-0.5 font-semibold', STATUS_STYLES[task.status])}>
                {task.status}
              </span>
            </div>
            <h2
              id="task-modal-title"
              className="mt-2 font-display text-lg font-bold text-slate-900 dark:text-white"
            >
              {task.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task details"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <div>
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {isFr ? 'Description' : 'Description'}
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              {task.description}
            </p>
          </div>

          {task.instructions && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-800/60">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <Info className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                {isFr ? 'Instructions supplémentaires' : 'Additional Instructions'}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {task.instructions}
              </p>
            </div>
          )}

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-y border-slate-100 py-4 dark:border-slate-800">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">{isFr ? 'Assigné par' : 'Assigned By'}</dt>
              <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                {task.assignedByName} ({task.assignedByRole === 'owner' ? 'Party Owner' : 'Manager'})
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">{isFr ? 'Zone / Lieu' : 'Location / Area'}</dt>
              <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                {task.location || (isFr ? 'Zone générale' : 'General Event Area')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">{isFr ? 'Date d’assignation' : 'Assigned Date'}</dt>
              <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                {formatDateTime(task.assignedAt)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">{isFr ? 'Échéance' : 'Deadline'}</dt>
              <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                {formatDateTime(task.deadline)}
              </dd>
            </div>
          </dl>

          {task.requiresApproval && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
              <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <div>
                <div className="font-semibold">
                  {isFr ? 'Approbation requise :' : 'Management Approval:'} {task.approvalStatus}
                </div>
                <p className="mt-0.5 opacity-90">
                  {isFr
                    ? 'Une fois terminée, cette tâche sera transmise au Manager pour validation finale.'
                    : 'Once marked completed, management will review and confirm final sign-off.'}
                </p>
              </div>
            </div>
          )}

          {/* Inline Report / Assistance Form */}
          {reportMode && (
            <form
              onSubmit={handleSendReport}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 dark:border-slate-700 dark:bg-slate-800/70"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  {reportMode === 'problem' ? (
                    <AlertCircle className="h-4 w-4 text-rose-500" />
                  ) : (
                    <HelpCircle className="h-4 w-4 text-amber-500" />
                  )}
                  {reportMode === 'problem'
                    ? isFr
                      ? 'Signaler un problème'
                      : 'Report a Problem'
                    : isFr
                      ? 'Demander de l’aide'
                      : 'Request Assistance'}
                </span>
                <button
                  type="button"
                  onClick={() => setReportMode(null)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {isFr ? 'Annuler' : 'Cancel'}
                </button>
              </div>
              <textarea
                rows={3}
                required
                value={reportText}
                onChange={(e) => setReportText(e.target.value)}
                placeholder={
                  reportMode === 'problem'
                    ? isFr
                      ? 'Décrivez le blocage ou l’incident...'
                      : 'Describe the issue blocking this task...'
                    : isFr
                      ? 'Précisez l’aide ou le matériel nécessaire...'
                      : 'Specify what backup or supplies you need...'
                }
                className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <Send className="h-3.5 w-3.5" />
                {isFr ? 'Envoyer au management' : 'Submit to Management'}
              </button>
            </form>
          )}

          {/* Submitted Reports History */}
          {task.reports.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                {isFr ? 'Rapports envoyés' : 'Submitted Reports'}
              </h3>
              <div className="space-y-2">
                {task.reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className={cn(
                          'font-semibold capitalize',
                          rep.type === 'problem'
                            ? 'text-rose-700 dark:text-rose-300'
                            : 'text-amber-700 dark:text-amber-300'
                        )}
                      >
                        {rep.type === 'problem'
                          ? isFr ? 'Problème' : 'Problem'
                          : isFr ? 'Assistance' : 'Assistance'}
                      </span>
                      <span className="text-slate-400 tabular-nums">{formatDateTime(rep.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-slate-700 dark:text-slate-200">{rep.message}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Task Comments & Manager Coordination */}
          <div className="border-t border-slate-100 pt-4 dark:border-slate-800 space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <MessageSquare className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              {isFr ? 'Commentaires & coordination' : 'Task Comments'} ({task.comments?.length || 0})
            </h3>
            {task.comments && task.comments.length > 0 && (
              <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                {task.comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {c.authorName} ({c.authorRole})
                      </span>
                      <span className="text-slate-400 tabular-nums">{formatDateTime(c.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-slate-700 dark:text-slate-200">{c.body}</p>
                  </div>
                ))}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!commentText.trim()) return;
                onAddComment(commentText.trim());
                setCommentText('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={isFr ? 'Ajouter un commentaire...' : 'Write a note for management...'}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <button
                type="submit"
                disabled={!commentText.trim()}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white disabled:opacity-40 dark:bg-emerald-600"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex flex-wrap gap-2">
            {task.status !== 'Cancelled' && (
              <>
                <button
                  type="button"
                  onClick={() => setReportMode('problem')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:bg-slate-800 dark:text-rose-300 dark:hover:bg-rose-950/40"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {isFr ? 'Problème' : 'Report Problem'}
                </button>
                <button
                  type="button"
                  onClick={() => setReportMode('assistance')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-200 bg-white px-3 text-xs font-semibold text-amber-700 hover:bg-amber-50 dark:border-amber-900/60 dark:bg-slate-800 dark:text-amber-300 dark:hover:bg-amber-950/40"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  {isFr ? 'Aide' : 'Request Assistance'}
                </button>
              </>
            )}
          </div>

          <div className="flex gap-2">
            {task.status === 'Pending' && (
              <button
                type="button"
                onClick={onStart}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <Play className="h-3.5 w-3.5" />
                {isFr ? 'Démarrer' : 'Start Task'}
              </button>
            )}
            {task.status === 'In Progress' && (
              <button
                type="button"
                onClick={onComplete}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {isFr ? 'Marquer terminée' : 'Mark Completed'}
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. EVENT INFORMATION VIEW (Read-Only)                                      */
/* -------------------------------------------------------------------------- */

function StaffEventInfoView({
  activeEvent,
  pinnedAnnouncements,
  isFr,
  onNavigate,
  initialSpaceId,
}: {
  activeEvent: NonNullable<ReturnType<typeof useAveron>['state']['events'][number]>;
  pinnedAnnouncements: ReturnType<typeof useAveron>['state']['announcements'];
  isFr: boolean;
  onNavigate: (tab: string) => void;
  initialSpaceId?: string | null;
}) {
  return (
    <div className="space-y-5">
      {/* Interactive Read-Only Venue Layout highlighting Staff Assigned Area */}
      <VenueLayoutView mode="staff" initialSpaceId={initialSpaceId} />

      {/* Event Hero Card */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                {activeEvent.status}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Lock className="h-3 w-3" />
                {isFr ? 'Lecture seule' : 'Read-only reference'}
              </span>
            </div>
            <h2 className="mt-1.5 font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {activeEvent.name}
            </h2>
            {activeEvent.description && (
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {activeEvent.description}
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-xs dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <Calendar className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-slate-500 dark:text-slate-400">{isFr ? 'Date & Horaires' : 'Date & Schedule'}</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                {activeEvent.dateLabel}
              </div>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <MapPin className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-slate-500 dark:text-slate-400">{isFr ? 'Lieu & Adresse' : 'Venue & Location'}</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                {activeEvent.venue}
              </div>
              {activeEvent.locationAddress && (
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {activeEvent.locationAddress}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Schedule */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            {isFr ? 'Programme opérationnel' : 'Event Schedule'}
          </h3>
          {activeEvent.schedule && activeEvent.schedule.length > 0 ? (
            <div className="space-y-3">
              {activeEvent.schedule.map((slot, idx) => (
                <div
                  key={`${slot.time}-${idx}`}
                  className="flex items-start gap-4 border-b border-slate-100 pb-3 last:border-b-0 last:pb-0 dark:border-slate-800"
                >
                  <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums w-14 shrink-0">
                    {slot.time}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white">
                      {slot.item}
                    </div>
                    {slot.area && (
                      <div className="text-xs text-slate-500 dark:text-slate-400">{slot.area}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isFr ? 'Aucun horaire détaillé fourni.' : 'No detailed schedule provided.'}
            </p>
          )}
        </section>

        {/* Emergency & Operational Contacts */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            {isFr ? 'Contacts opérationnels & urgences' : 'Operational & Emergency Contacts'}
          </h3>
          {activeEvent.contacts && activeEvent.contacts.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {activeEvent.contacts.map((contact, idx) => (
                <div
                  key={`${contact.name}-${idx}`}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {contact.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{contact.role}</div>
                  </div>
                  <a
                    href={`tel:${contact.phone.replace(/\s+/g, '')}`}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 tabular-nums"
                  >
                    <Phone className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    {contact.phone}
                  </a>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isFr ? 'Aucun contact enregistré.' : 'No operational contacts listed.'}
            </p>
          )}
        </section>

        {/* Operational Zones */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            {isFr ? 'Zones opérationnelles' : 'Operational Zones'}
          </h3>
          {activeEvent.zones && activeEvent.zones.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {activeEvent.zones.map((zone, idx) => (
                <div
                  key={`${zone.name}-${idx}`}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {zone.name}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {zone.description}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isFr ? 'Aucune zone spécifique définie.' : 'No specific operational zones listed.'}
            </p>
          )}
        </section>

        {/* Event Guidelines & Key Instructions */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
              {isFr ? 'Consignes de l’événement' : 'Event Guidelines'}
            </h3>
            {activeEvent.guidelines && activeEvent.guidelines.length > 0 ? (
              <ul className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
                {activeEvent.guidelines.map((rule, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
                    <span className="leading-relaxed">{rule}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isFr ? 'Aucune consigne spéciale.' : 'No event-specific guidelines listed.'}
              </p>
            )}
          </div>

          {pinnedAnnouncements.length > 0 && (
            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                  {isFr ? 'Instructions importantes' : 'Important Instructions'}
                </h4>
                <button
                  type="button"
                  onClick={() => onNavigate('announcements')}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                >
                  {isFr ? 'Annonces' : 'View Announcements'}
                </button>
              </div>
              <div className="space-y-2">
                {pinnedAnnouncements.slice(0, 2).map((a) => (
                  <div
                    key={a.id}
                    className={cn(
                      'rounded-xl border border-slate-100 border-l-4 p-3 text-xs dark:border-slate-800',
                      ANNOUNCEMENT_STYLES[a.type].border
                    )}
                  >
                    <div className="font-semibold text-slate-900 dark:text-white">{a.title}</div>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">{a.body}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. ANNOUNCEMENTS VIEW (Read & Mark as Read Only)                           */
/* -------------------------------------------------------------------------- */

function StaffAnnouncementsView({
  announcements,
  staffId,
  unreadCount,
  isFr,
  onMarkRead,
  onMarkAllRead,
}: {
  announcements: ReturnType<typeof useAveron>['state']['announcements'];
  staffId: string;
  unreadCount: number;
  isFr: boolean;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}) {
  const [filter, setFilter] = useState<'all' | 'unread' | 'urgent'>('all');

  const filtered = useMemo(() => {
    return announcements.filter((a) => {
      if (filter === 'unread') return !a.readByIds.includes(staffId);
      if (filter === 'urgent') return a.type === 'Urgent';
      return true;
    });
  }, [announcements, filter, staffId]);

  return (
    <div className="space-y-4">
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {isFr ? 'Communications de la direction' : 'Management Announcements'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {unreadCount} {isFr ? 'non lue(s)' : 'unread'} ·{' '}
            {isFr
              ? 'Seule la direction peut publier ou modifier les annonces.'
              : 'Read-only feed managed by Party Owner & Event Manager.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onMarkAllRead}
          disabled={unreadCount === 0}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <CheckCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          {isFr ? 'Tout marquer comme lu' : 'Mark all as read'}
        </button>
      </section>

      <div className="flex gap-1.5">
        {(['all', 'unread', 'urgent'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={cn(
              'min-h-[44px] rounded-xl px-3.5 text-xs font-medium capitalize transition-colors',
              filter === tab
                ? 'bg-slate-900 text-white dark:bg-emerald-600'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            )}
          >
            {tab === 'all'
              ? isFr ? 'Toutes' : 'All'
              : tab === 'unread'
                ? isFr ? `Non lues (${unreadCount})` : `Unread (${unreadCount})`
                : 'Urgent'}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <Megaphone className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
            {isFr ? 'Aucune annonce dans cette catégorie' : 'No announcements to display'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((ann) => {
            const isRead = ann.readByIds.includes(staffId);
            const style = ANNOUNCEMENT_STYLES[ann.type];
            return (
              <article
                key={ann.id}
                className={cn(
                  'rounded-2xl border border-slate-200/80 border-l-4 bg-white p-5 transition-colors dark:border-slate-800 dark:bg-slate-900',
                  style.border,
                  !isRead && 'ring-1 ring-emerald-500/20'
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={cn('font-semibold', style.color)}>{style.label}</span>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {ann.publishedByName} (
                        {ann.publishedByRole === 'owner' ? 'Party Owner' : 'Manager'})
                      </span>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="text-slate-400 tabular-nums">
                        {formatDateTime(ann.createdAt)}
                      </span>
                      {!isRead && (
                        <>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            {isFr ? 'Nouveau' : 'Unread'}
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-white">
                      {ann.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {ann.body}
                    </p>
                  </div>

                  {isRead ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-400">
                      <CheckCheck className="h-3.5 w-3.5" />
                      {isFr ? 'Lu' : 'Read'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onMarkRead(ann.id)}
                      className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                    >
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      {isFr ? 'Marquer comme lu' : 'Mark as read'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. MY PROFILE VIEW (Whitelist Editing Only)                                */
/* -------------------------------------------------------------------------- */

function StaffProfileForm({
  staffMember,
  eventName,
  eventVenue,
  isFr,
  onSave,
  onError,
}: {
  staffMember: TeamMember;
  eventName: string;
  eventVenue: string;
  isFr: boolean;
  onSave: (updates: { name?: string; phone?: string; avatarUrl?: string | null }) => void;
  onError: (msg: string) => void;
}) {
  const [name, setName] = useState(staffMember.name);
  const [phone, setPhone] = useState(staffMember.phone || '');
  const [avatarPreview, setAvatarPreview] = useState<string | null>(staffMember.avatarUrl || null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onError(isFr ? 'Veuillez sélectionner une image valide.' : 'Please choose a valid image file.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      onError(isFr ? 'La taille maximale est de 2 Mo.' : 'Maximum profile photo size is 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatarPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      name: name.trim(),
      phone: phone.trim(),
      avatarUrl: avatarPreview,
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Editable Personal Details */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {isFr ? 'Informations personnelles' : 'Personal Information'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {isFr
              ? 'Vous pouvez modifier uniquement votre nom, photo et numéro de téléphone.'
              : 'You can edit your full name, profile photo, and phone number.'}
          </p>
        </div>

        {/* Avatar Upload */}
        <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-5 dark:border-slate-800">
          {avatarPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarPreview}
              alt={name}
              className="h-20 w-20 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
            />
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-slate-900 font-display text-2xl font-bold text-white dark:bg-emerald-600">
              {getInitials(name || staffMember.name)}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <Camera className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              {isFr ? 'Changer la photo' : 'Upload Photo'}
            </button>
            {avatarPreview && (
              <button
                type="button"
                onClick={() => setAvatarPreview(null)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:bg-slate-800 dark:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {isFr ? 'Retirer' : 'Remove'}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label
              htmlFor="staff-full-name"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              {isFr ? 'Nom complet' : 'Full Name'}
            </label>
            <input
              id="staff-full-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="staff-phone"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              {isFr ? 'Numéro de téléphone' : 'Phone Number'}
            </label>
            <input
              id="staff-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+221 77 000 00 00"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 tabular-nums focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <Check className="h-4 w-4" />
            {isFr ? 'Enregistrer les modifications' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Locked Management-Controlled Account Info */}
      <section className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-slate-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {isFr ? 'Compte & Affectations (Géré par la direction)' : 'Managed Account Details'}
          </h3>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {isFr
            ? 'Le rôle, l’email, l’événement et les catégories sont contrôlés par le Manager ou le Propriétaire.'
            : 'Role, email, assigned event, and operational categories are controlled by management.'}
        </p>

        <dl className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
          <div className="py-3">
            <dt className="text-slate-500 dark:text-slate-400">{isFr ? 'Rôle' : 'Role'}</dt>
            <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">Staff</dd>
          </div>
          <div className="py-3">
            <dt className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
              <Mail className="h-3.5 w-3.5" />
              {isFr ? 'Adresse email' : 'Email Address'}
            </dt>
            <dd className="mt-0.5 text-sm font-medium text-slate-900 dark:text-white break-all">
              {staffMember.email}
            </dd>
          </div>
          <div className="py-3">
            <dt className="text-slate-500 dark:text-slate-400">
              {isFr ? 'Événement assigné' : 'Assigned Event'}
            </dt>
            <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">{eventName}</dd>
            <dd className="text-xs text-slate-500 dark:text-slate-400">{eventVenue}</dd>
          </div>
          <div className="py-3">
            <dt className="text-slate-500 dark:text-slate-400">
              {isFr ? 'Catégories d’affectation' : 'Assignment Categories'}
            </dt>
            <dd className="mt-1 flex flex-wrap gap-1.5">
              {(staffMember.staffCategories && staffMember.staffCategories.length > 0
                ? staffMember.staffCategories
                : ['Floor Staff']
              ).map((cat) => (
                <span
                  key={cat}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {cat}
                </span>
              ))}
            </dd>
          </div>
          <div className="py-3">
            <dt className="text-slate-500 dark:text-slate-400">
              {isFr ? 'Périmètre d’accès' : 'Permissions Scope'}
            </dt>
            <dd className="mt-0.5 leading-relaxed text-slate-600 dark:text-slate-300">
              {isFr
                ? 'Consulter et exécuter les tâches assignées, signaler des problèmes, lire les infos événement et annonces.'
                : 'View and execute assigned tasks, report issues, request assistance, read event information & announcements.'}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. SETTINGS VIEW (Personal Preferences Only)                               */
/* -------------------------------------------------------------------------- */

function StaffSettingsView({
  preferences,
  isDark,
  effectiveOnline,
  isSyncing,
  lastSyncedAt,
  queuedCount,
  staffEmail,
  onUpdatePreferences,
  onApplyThemeMode,
  onSyncNow,
  onLogoutConfirmed,
}: {
  preferences: ReturnType<typeof useAveron>['state']['staffPreferences'];
  isDark: boolean;
  effectiveOnline: boolean;
  isSyncing: boolean;
  lastSyncedAt: string;
  queuedCount: number;
  staffEmail: string;
  onUpdatePreferences: (prefs: Partial<ReturnType<typeof useAveron>['state']['staffPreferences']>) => void;
  onApplyThemeMode: (mode: 'light' | 'dark' | 'system') => void;
  onSyncNow: () => void;
  onLogoutConfirmed: () => void;
}) {
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const t = COPY[preferences.language];

  const handleThemeSelect = (mode: 'light' | 'dark' | 'system') => {
    onUpdatePreferences({ themePreference: mode });
    onApplyThemeMode(mode);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Appearance & Language */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {t.settings.appearanceAndLanguage}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t.settings.staff.note}
          </p>
        </div>

        {/* Theme Selector */}
        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
            {t.settings.theme} ({isDark ? t.settings.dark : t.settings.light})
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { value: 'light', label: t.settings.light, icon: Sun },
                { value: 'dark', label: t.settings.dark, icon: Moon },
                { value: 'system', label: t.settings.system, icon: Monitor },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = preferences.themePreference === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleThemeSelect(opt.value)}
                  className={cn(
                    'flex min-h-[44px] items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors',
                    active
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Language */}
        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
            <Globe className="h-3.5 w-3.5" />
            {t.settings.interfaceLanguage}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { value: 'en', label: 'English' },
                { value: 'fr', label: 'Français' },
              ] as const
            ).map((langOpt) => {
              const active = preferences.language === langOpt.value;
              return (
                <button
                  key={langOpt.value}
                  type="button"
                  onClick={() => onUpdatePreferences({ language: langOpt.value })}
                  className={cn(
                    'flex min-h-[44px] items-center justify-center rounded-xl border text-xs font-semibold transition-colors',
                    active
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  )}
                >
                  {langOpt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Notification Preferences */}
        <div className="border-t border-slate-100 pt-4 space-y-3 dark:border-slate-800">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {t.settings.staff.notificationPreferences}
          </div>
          {(
            [
              {
                key: 'notifyNewAssignments' as const,
                title: t.settings.staff.toggleAssignments.title,
                desc: t.settings.staff.toggleAssignments.desc,
              },
              {
                key: 'notifyUrgentAnnouncements' as const,
                title: t.settings.staff.toggleUrgent.title,
                desc: t.settings.staff.toggleUrgent.desc,
              },
              {
                key: 'notifyScheduleChanges' as const,
                title: t.settings.staff.toggleSchedule.title,
                desc: t.settings.staff.toggleSchedule.desc,
              },
            ] as const
          ).map((item) => {
            const checked = preferences[item.key];
            return (
              <div key={item.key} className="flex items-center justify-between gap-4 py-1">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-white">
                    {item.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{item.desc}</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  onClick={() => onUpdatePreferences({ [item.key]: !checked })}
                  className={cn(
                    'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors',
                    checked ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                  )}
                >
                  <span
                    className={cn(
                      'inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform',
                      checked ? 'translate-x-6' : 'translate-x-1'
                    )}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Security & Session Management */}
      <div className="space-y-5">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {t.settings.staff.passwordSecurity}
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {t.settings.staff.passwordSecurityDesc}
          </p>
          <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-3 text-xs dark:border-slate-800 dark:bg-slate-800/60">
            <span className="text-slate-500 dark:text-slate-400">
              {t.settings.staff.account}
            </span>
            <span className="font-medium text-slate-900 dark:text-white truncate ml-2">
              {staffEmail}
            </span>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {t.settings.staff.sessionManagement}
            </h2>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/60">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">
                {effectiveOnline ? t.settings.staff.deviceSynced : t.settings.staff.offlineSaved}
              </div>
              <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                {t.settings.staff.lastSyncLabel} {formatDateTime(lastSyncedAt)}
                {queuedCount > 0 ? ` ${t.settings.staff.pendingSuffix(queuedCount)}` : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={onSyncNow}
              disabled={isSyncing}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', isSyncing && 'averon-spinner')} />
              {effectiveOnline ? t.settings.staff.syncNow : t.shell.retrySync}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-white">
                {t.settings.staff.logoutHeading}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {t.settings.staff.logoutSessionDesc}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLogoutModalOpen(true)}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
            >
              <LogOut className="h-4 w-4" />
              {t.settings.logout}
            </button>
          </div>
        </section>
      </div>

      {/* Logout Confirmation Modal */}
      <AnimatePresence>
        {logoutModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLogoutModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-confirm-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
            >
              <h3
                id="logout-confirm-title"
                className="font-display text-lg font-bold text-slate-900 dark:text-white"
              >
                {t.settings.staff.confirmLogout}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {t.settings.staff.logoutDesc}
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLogoutModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLogoutModalOpen(false);
                    onLogoutConfirmed();
                  }}
                  className="min-h-[44px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  {t.settings.staff.logOut}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
