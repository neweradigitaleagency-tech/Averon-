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
import { COPY } from '@/lib/i18n';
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
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={handleCancel}
            className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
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
    backendReady,
    signOut,
    sessionUser,
    updateOrganization,
    updateRolePreferences,
    updateManagerDelegation,
    pushToast,
    locale,
  } = useAveron();
  const t = COPY[locale];

  const fr = locale === 'fr';
  const activeOrg = state.organizations.find((o) => o.id === state.activeOrganizationId) ?? state.organizations[0];
  const [orgName, setOrgName] = useState(activeOrg?.name ?? '');
  const [orgType, setOrgType] = useState(activeOrg?.organizationType ?? '');
  const [orgCountry, setOrgCountry] = useState(activeOrg?.country ?? '');
  const [orgTimezone, setOrgTimezone] = useState(activeOrg?.timezone ?? '');
  const [orgEmail, setOrgEmail] = useState(activeOrg?.contactEmail ?? '');
  const [orgPhone, setOrgPhone] = useState(activeOrg?.contactPhone ?? '');
  const [orgSaved, setOrgSaved] = useState(false);

  const handleSaveOrg = (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgName.trim()) return;
    updateOrganization({
      name: orgName.trim(),
      organizationType: orgType.trim() || undefined,
      country: orgCountry.trim() || undefined,
      timezone: orgTimezone.trim() || undefined,
      contactEmail: orgEmail.trim() || undefined,
      contactPhone: orgPhone.trim() || undefined,
    });
    setOrgSaved(true);
    pushToast({ title: fr ? 'Organisation mise à jour' : 'Organization updated', tone: 'success' });
    setTimeout(() => setOrgSaved(false), 2500);
  };

  const role = state.activeRole;
  const prefs = state.rolePreferences[role];
  const queuedCount = state.syncQueue.filter((q) => q.status === 'queued').length;

  const togglePref = (key: keyof RolePreferences) => {
    updateRolePreferences(role, { [key]: !prefs[key] });
  };

  const toggleCopyByTitle: Record<string, { title: string; desc: string }> = {
    'In-App Notifications': t.settings.toggles.inApp,
    'Sound Notifications': t.settings.toggles.sound,
    'Email Notifications': t.settings.toggles.email,
    'Operational Issue Alerts': t.settings.toggles.operationalIssueAlerts,
    'Task Completion Alerts': t.settings.toggles.taskCompletionAlerts,
    'Payment & Variance Alerts': t.settings.toggles.paymentVarianceAlerts,
    'Default Task Approval': t.settings.toggles.defaultTaskApproval,
    'Staff Issue Reports': t.settings.toggles.staffIssueReports,
    'Task Status Changes': t.settings.toggles.taskStatusChanges,
    'Team Communication Alerts': t.settings.toggles.teamCommunicationAlerts,
    'Task Assignments': t.settings.toggles.taskAssignments,
    'Urgent Announcements': t.settings.toggles.urgentAnnouncements,
    'Direct & Group Messages': t.settings.toggles.directGroupMessages,
    'Payment Alerts': t.settings.toggles.paymentAlerts,
    'Cash Session Alerts': t.settings.toggles.cashSessionAlerts,
    'Event Announcements': t.settings.toggles.eventAnnouncements,
    'New Bar Orders': t.settings.toggles.newBarOrders,
    'Order Status Alerts': t.settings.toggles.orderStatusAlerts,
    'Low Stock Alerts': t.settings.toggles.lowStockAlerts,
  };

  const renderToggle = (key: keyof RolePreferences, title: string, desc: string) => {
    const val = Boolean(prefs[key]);
    return (
      <div key={key} className="flex items-center justify-between gap-4 py-2">
        <div className="min-w-0">
          <div className="text-sm font-medium text-slate-900 dark:text-white">{toggleCopyByTitle[title]?.title ?? title}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{toggleCopyByTitle[title]?.desc ?? desc}</div>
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
            {t.settings.personalSettings(t.roles[role])}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t.settings.persistedPerRole}
          </p>
        </div>

        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
            {t.settings.appearance}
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
                    'flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold',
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
            <Globe className="h-3.5 w-3.5" /> {t.settings.language}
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
            {t.roles[role]} · {t.settings.notifications}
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
              {t.settings.delegatedTitle}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {t.settings.delegatedDesc}
            </p>
            {(
              [
                { key: 'canManageSpaceAssignments' as const, label: t.settings.delegAssignSpaces },
                { key: 'canEditEventSpaces' as const, label: t.settings.delegEditSpaces },
                { key: 'canManageStaffCategories' as const, label: t.settings.delegStaffCategories },
                { key: 'canApproveTasks' as const, label: t.settings.delegApproveTasks },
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

        {role === 'owner' && (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              {fr ? 'Profil de l’organisation' : 'Organization profile'}
            </div>
            <form onSubmit={handleSaveOrg} className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {fr ? 'Nom de l’organisation' : 'Organization name'}
                </span>
                <input
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  required
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {fr ? 'Type d’activité' : 'Business type'}
                </span>
                <input
                  value={orgType}
                  onChange={(e) => setOrgType(e.target.value)}
                  placeholder="Club / Festival / Bar"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {fr ? 'Pays' : 'Country'}
                </span>
                <input
                  value={orgCountry}
                  onChange={(e) => setOrgCountry(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {fr ? 'Fuseau horaire' : 'Timezone'}
                </span>
                <input
                  value={orgTimezone}
                  onChange={(e) => setOrgTimezone(e.target.value)}
                  placeholder="Africa/Abidjan"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {fr ? 'Email de contact' : 'Contact email'}
                </span>
                <input
                  type="email"
                  value={orgEmail}
                  onChange={(e) => setOrgEmail(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {fr ? 'Téléphone' : 'Contact phone'}
                </span>
                <input
                  value={orgPhone}
                  onChange={(e) => setOrgPhone(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </label>
              <div className="sm:col-span-2 flex items-center justify-end gap-3 pt-1">
                {orgSaved && (
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {fr ? 'Enregistré' : 'Saved'}
                  </span>
                )}
                <button
                  type="submit"
                  className="inline-flex min-h-[44px] items-center rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                >
                  {fr ? 'Enregistrer l’organisation' : 'Save organization'}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Sync & Security */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Shield className="h-4 w-4 text-emerald-600" />
              {t.settings.securitySync}
            </div>
            <button
              type="button"
              onClick={syncNow}
              disabled={isSyncing}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white disabled:opacity-40 dark:bg-emerald-600"
            >
              <RefreshCw className={cn('h-3 w-3', isSyncing && 'averon-spinner')} />{' '}
              {effectiveOnline ? t.settings.syncShort : t.shell.retrySync}
            </button>
          </div>
          <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <HardDrive className="h-3.5 w-3.5" /> {t.settings.lastSync(formatDateTime(state.lastSyncedAt), queuedCount)}
              </span>
            </div>
            {sessionUser?.email && (
              <div>
                {fr ? 'Session active' : 'Active session'}: <span className="font-medium text-slate-700 dark:text-slate-200">{sessionUser.email}</span> ({role})
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            {onOpenOnboarding && (
              <button
                type="button"
                onClick={onOpenOnboarding}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                {t.settings.launchOnboarding}
              </button>
            )}
            {!backendReady && (
              <button
                type="button"
                onClick={resetDemoData}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 px-3 text-xs font-semibold text-rose-700 dark:border-rose-900/60 dark:text-rose-300"
              >
                <RotateCcw className="h-3.5 w-3.5" /> {t.settings.resetDemoData}
              </button>
            )}
            <button
              type="button"
              onClick={() => signOut()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              <LogOut className="h-3.5 w-3.5" /> {t.settings.logout}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
