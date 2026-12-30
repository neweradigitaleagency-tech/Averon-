'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Globe,
  HardDrive,
  Lock,
  LogOut,
  Mail,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import { useAveron } from '@/lib/averon-store';
import { formatDateTime } from '@/lib/format';
import { Role, RolePreferences } from '@/types/averon';
import { cn } from '@/lib/utils';

const ROLE_LABELS: Record<Role, string> = {
  owner: 'Party Owner',
  manager: 'Event Manager',
  cashier: 'Cashier',
  bartender: 'Bartender',
  staff: 'Staff',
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

export function UnifiedProfileView() {
  const { state, updateMemberProfile, pushToast } = useAveron();
  const member = useMemo(
    () => state.team.find((m) => m.role === state.activeRole) || state.team[0],
    [state.team, state.activeRole]
  );
  const activeEvent = useMemo(
    () => state.events.find((e) => e.id === state.activeEventId) || state.events[0],
    [state.events, state.activeEventId]
  );

  if (!member || !activeEvent) return null;

  return (
    <ProfileFormInner
      key={`${member.id}-${member.name}-${member.phone ?? ''}-${member.avatarUrl ?? ''}`}
      member={member}
      eventName={activeEvent.name}
      eventVenue={activeEvent.venue}
      onSave={updateMemberProfile}
      onError={(msg) =>
        pushToast({ title: 'Upload Error', description: msg, tone: 'error' })
      }
    />
  );
}

function ProfileFormInner({
  member,
  eventName,
  eventVenue,
  onSave,
  onError,
}: {
  member: ReturnType<typeof useAveron>['state']['team'][number];
  eventName: string;
  eventVenue: string;
  onSave: (updates: { name?: string; phone?: string; avatarUrl?: string | null }) => void;
  onError: (msg: string) => void;
}) {
  const [name, setName] = useState(member.name);
  const [phone, setPhone] = useState(member.phone || '');
  const [avatarPreview, setAvatarPreview] = useState<string | null>(member.avatarUrl || null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onError('Please choose a valid image file.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      onError('Profile photos must be under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatarPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleCancel = () => {
    setName(member.name);
    setPhone(member.phone || '');
    setAvatarPreview(member.avatarUrl || null);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onSave({ name: name.trim(), phone: phone.trim(), avatarUrl: avatarPreview });
        }}
        className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Personal Information
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Changes sync immediately across staff rosters, conversations, tasks, and notifications.
          </p>
        </div>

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
              {getInitials(name || member.name)}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} className="hidden" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <Camera className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Upload Photo
            </button>
            {avatarPreview && (
              <button
                type="button"
                onClick={() => setAvatarPreview(null)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 px-3 text-xs font-semibold text-rose-700 dark:border-rose-900/60 dark:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </button>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="profile-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Full Name
            </label>
            <input
              id="profile-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="profile-phone" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Phone Number
            </label>
            <input
              id="profile-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+221 77 000 00 00"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={handleCancel}
            className="min-h-[42px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
          >
            <Check className="h-4 w-4" /> Save Changes
          </button>
        </div>
      </form>

      <section className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-slate-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Account Information (Protected)
          </h3>
        </div>
        <dl className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
          <div className="py-3">
            <dt className="text-slate-400 flex items-center gap-1">
              <Mail className="h-3.5 w-3.5" /> Account Email
            </dt>
            <dd className="mt-0.5 text-sm font-medium text-slate-900 dark:text-white break-all">
              {member.email}
            </dd>
          </div>
          <div className="py-3">
            <dt className="text-slate-400">Assigned Role</dt>
            <dd className="mt-0.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              {ROLE_LABELS[member.role]}
            </dd>
          </div>
          <div className="py-3">
            <dt className="text-slate-400">Organization</dt>
            <dd className="mt-0.5 text-sm font-medium text-slate-900 dark:text-white">
              {member.organizationName || 'Averon Events Dakar'}
            </dd>
          </div>
          <div className="py-3">
            <dt className="text-slate-400">Current Event Assignment</dt>
            <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
              {eventName}
            </dd>
            <dd className="text-slate-500 dark:text-slate-400">{eventVenue}</dd>
          </div>
          <div className="py-3">
            <dt className="text-slate-400">Account Status</dt>
            <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
              {member.accountStatus || 'Active'}
            </dd>
          </div>
          {member.createdAt && (
            <div className="py-3">
              <dt className="text-slate-400">Member Since</dt>
              <dd className="mt-0.5 font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                {formatDateTime(member.createdAt)}
              </dd>
            </div>
          )}
        </dl>
      </section>
    </div>
  );
}

export function RoleSettingsView({
  onApplyThemeMode,
  onOpenOnboarding,
}: {
  onApplyThemeMode: (mode: 'light' | 'dark' | 'system') => void;
  onOpenOnboarding?: () => void;
}) {
  const {
    state,
    effectiveOnline,
    syncNow,
    isSyncing,
    resetDemoData,
    updateRolePreferences,
    updateManagerDelegation,
    pushToast,
  } = useAveron();

  const role = state.activeRole;
  const prefs = state.rolePreferences[role];
  const queuedCount = state.syncQueue.filter((q) => q.status === 'queued').length;

  const togglePref = (key: keyof RolePreferences) => {
    updateRolePreferences(role, { [key]: !prefs[key] });
  };

  const renderToggle = (key: keyof RolePreferences, title: string, desc: string) => {
    const val = Boolean(prefs[key]);
    return (
      <div key={key} className="flex items-center justify-between gap-4 py-2">
        <div className="min-w-0">
          <div className="text-sm font-medium text-slate-900 dark:text-white">{title}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{desc}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={val}
          onClick={() => togglePref(key)}
          className={cn(
            'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors',
            val ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
          )}
        >
          <span
            className={cn(
              'inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform',
              val ? 'translate-x-6' : 'translate-x-1'
            )}
          />
        </button>
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Common Personal Settings */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Personal Settings — {ROLE_LABELS[role]}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Persisted independently per role without affecting other accounts.
          </p>
        </div>

        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
            Appearance
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { value: 'light', label: 'Light', icon: Sun },
                { value: 'dark', label: 'Dark', icon: Moon },
                { value: 'system', label: 'System', icon: Monitor },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = prefs.themePreference === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    updateRolePreferences(role, { themePreference: opt.value });
                    onApplyThemeMode(opt.value);
                  }}
                  className={cn(
                    'flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold',
                    active
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                      : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  )}
                >
                  <Icon className="h-4 w-4" /> {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
            <Globe className="h-3.5 w-3.5" /> Language
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['en', 'fr'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => updateRolePreferences(role, { language: lang })}
                className={cn(
                  'min-h-[44px] rounded-xl border text-xs font-semibold',
                  prefs.language === lang
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                )}
              >
                {lang === 'en' ? 'English' : 'Français'}
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4 divide-y divide-slate-100 dark:border-slate-800 dark:divide-slate-800">
          {renderToggle('inAppNotifications', 'In-App Notifications', 'Display live alerts inside Averon.')}
          {renderToggle('soundNotifications', 'Sound Notifications', 'Play subtle chimes for urgent alerts.')}
          {renderToggle('emailNotifications', 'Email Notifications', 'Digest delivery when email provider is connected.')}
        </div>
      </section>

      {/* Role-Specific Notifications + Owner Delegation + Sync */}
      <div className="space-y-5">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-2 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {ROLE_LABELS[role]} Notification Preferences
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {role === 'owner' && (
              <>
                {renderToggle('notifyIssueReports', 'Operational Issue Alerts', 'Get alerted when staff report hazards or equipment issues.')}
                {renderToggle('notifyTaskUpdates', 'Task Completion Alerts', 'Track milestone completions and approvals.')}
                {renderToggle('notifyPaymentAlerts', 'Payment & Variance Alerts', 'Monitor failed payments and cash discrepancies.')}
                {renderToggle('defaultRequireTaskApproval', 'Default Task Approval', 'Require review by default on newly created tasks.')}
              </>
            )}
            {role === 'manager' && (
              <>
                {renderToggle('notifyIssueReports', 'Staff Issue Reports', 'Receive immediate alerts for reported problems.')}
                {renderToggle('notifyTaskUpdates', 'Task Status Changes', 'Track when staff start, complete, or flag tasks.')}
                {renderToggle('notifyMessages', 'Team Communication Alerts', 'Notify on new direct and group messages.')}
              </>
            )}
            {role === 'staff' && (
              <>
                {renderToggle('notifyNewAssignments', 'Task Assignments', 'Alert when tasks or zones are assigned.')}
                {renderToggle('notifyUrgentAnnouncements', 'Urgent Announcements', 'Highlight critical operational notices.')}
                {renderToggle('notifyMessages', 'Direct & Group Messages', 'Notify on incoming team messages.')}
              </>
            )}
            {role === 'cashier' && (
              <>
                {renderToggle('notifyPaymentAlerts', 'Payment Alerts', 'Notify on failed or pending transactions.')}
                {renderToggle('notifyCashSessionAlerts', 'Cash Session Alerts', 'Alert on drawer movements & close reminders.')}
                {renderToggle('notifyUrgentAnnouncements', 'Event Announcements', 'Receive relevant floor updates.')}
              </>
            )}
            {role === 'bartender' && (
              <>
                {renderToggle('notifyNewOrders', 'New Bar Orders', 'Alert when paid tickets enter your queue.')}
                {renderToggle('notifyOrderStatus', 'Order Status Alerts', 'Notify on ticket pickup or updates.')}
                {renderToggle('notifyInventoryAlerts', 'Low Stock Alerts', 'Notify when items hit low-stock threshold.')}
              </>
            )}
          </div>
        </section>

        {/* Owner-Only Delegation Controls */}
        {role === 'owner' && (
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-6 space-y-3 dark:border-emerald-900/60 dark:bg-emerald-950/20">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Event Manager Delegated Permissions
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Control which venue and operational permissions are granted to the Event Manager.
            </p>
            {(
              [
                { key: 'canManageSpaceAssignments' as const, label: 'Allow Manager to assign staff to venue spaces' },
                { key: 'canEditEventSpaces' as const, label: 'Allow Manager to edit venue spaces & floor plan' },
                { key: 'canManageStaffCategories' as const, label: 'Allow Manager to update staff categories' },
                { key: 'canApproveTasks' as const, label: 'Allow Manager to approve completed tasks' },
              ] as const
            ).map((item) => {
              const checked = state.managerDelegation[item.key];
              return (
                <label key={item.key} className="flex items-center justify-between gap-3 text-xs font-medium text-slate-800 dark:text-slate-200">
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => updateManagerDelegation({ [item.key]: e.target.checked })}
                    className="h-4 w-4 accent-emerald-600"
                  />
                </label>
              );
            })}
          </section>
        )}

        {/* Sync & Security */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Shield className="h-4 w-4 text-emerald-600" />
              Security, Sync & Session
            </div>
            <button
              type="button"
              onClick={syncNow}
              disabled={isSyncing}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white disabled:opacity-40 dark:bg-emerald-600"
            >
              <RefreshCw className={cn('h-3 w-3', isSyncing && 'averon-spinner')} />{' '}
              {effectiveOnline ? 'Sync' : 'Retry Sync'}
            </button>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <HardDrive className="h-3.5 w-3.5" /> Last sync: {formatDateTime(state.lastSyncedAt)}
              {queuedCount > 0 ? ` (${queuedCount} pending)` : ''}
            </span>
          </div>
          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            {onOpenOnboarding && (
              <button
                type="button"
                onClick={onOpenOnboarding}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                Launch Role Onboarding
              </button>
            )}
            <button
              type="button"
              onClick={resetDemoData}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 px-3 text-xs font-semibold text-rose-700 dark:border-rose-900/60 dark:text-rose-300"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Demo Data
            </button>
            <button
              type="button"
              onClick={() =>
                pushToast({
                  title: 'Demo Logout Simulated',
                  description: 'Connect an authentication provider for live session termination.',
                  tone: 'info',
                })
              }
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              <LogOut className="h-3.5 w-3.5" /> Logout
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
