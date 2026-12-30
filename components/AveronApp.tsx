'use client';

import React, { useState, useSyncExternalStore } from 'react';
import { AveronProvider, useAveron } from '@/lib/averon-store';
import { AveronShell } from '@/components/layout/AveronShell';
import { OwnerWorkspace } from '@/components/roles/OwnerWorkspace';
import { ManagerWorkspace } from '@/components/roles/ManagerWorkspace';
import { CashierWorkspace } from '@/components/roles/CashierWorkspace';
import { BartenderWorkspace } from '@/components/roles/BartenderWorkspace';
import { StaffWorkspace } from '@/components/roles/StaffWorkspace';
import { GlobalNotificationsView } from '@/components/shared/GlobalNotificationsView';
import {
  RoleSettingsView,
  UnifiedProfileView,
} from '@/components/shared/ProfileAndSettingsViews';
import { AnimatePresence } from 'motion/react';
import { RoleOnboardingFlow } from '@/components/onboarding/RoleOnboardingFlow';
import { ServiceWorkerRegister } from '@/components/pwa/ServiceWorkerRegister';
import { Role } from '@/types/averon';

const DEFAULT_TAB_BY_ROLE: Record<Role, string> = {
  owner: 'dashboard',
  manager: 'dashboard',
  cashier: 'dashboard',
  bartender: 'queue',
  staff: 'dashboard',
};

const PAGE_TITLES: Record<string, string> = {
  'owner:dashboard': 'General metrics',
  'owner:events_bars': 'Events & Bar Stations',
  'owner:sales': 'Sales & Transaction Ledger',
  'owner:spaces': 'Event Spaces & Venue Layout',
  'owner:tasks': 'Event Tasks',
  'owner:messages': 'Team Communication',
  'owner:issues': 'Operational Issues & Reports',
  'owner:team': 'Team & Role Management',
  'owner:catalog': 'Products & Pricing',
  'owner:reports': 'Stock Approvals & Reports',

  'manager:dashboard': 'Operations Supervision',
  'manager:bars_teams': 'Bars & Shift Teams',
  'manager:orders_refunds': 'Live Orders & Refunds',
  'manager:staff_mgmt': 'Staff Management',
  'manager:tasks': 'Task Management',
  'manager:messages': 'Team Communication',
  'manager:issues': 'Issues & Reports',
  'manager:spaces': 'Venue Layout & Spaces',
  'manager:stock': 'Stock Adjustments',
  'manager:incidents': 'Incidents & Event Closure',

  'cashier:dashboard': 'Cashier Dashboard',
  'cashier:pos': 'Point of Sale',
  'cashier:catalog': 'Product Catalog',
  'cashier:transactions': 'Transactions',
  'cashier:cash_register': 'Cash Register',
  'cashier:cash_history': 'Cash History',

  'bartender:queue': 'Bar Preparation Queue',
  'bartender:stock': 'Bar Stock & Rupture',
  'bartender:history': 'Prepared History',

  'staff:dashboard': 'Staff Dashboard',
  'staff:tasks': 'My Tasks',
  'staff:event_info': 'Event Information',
  'staff:announcements': 'Announcements',
  'staff:messages': 'Team Messages',
  'staff:profile': 'My Profile',
  'staff:settings': 'Settings',

  notifications: 'Notifications',
  account: 'My Profile',
  settings: 'Settings',
};

const subscribeDarkClass = (callback: () => void) => {
  if (typeof document === 'undefined') return () => {};
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  });
  return () => observer.disconnect();
};

const getDarkSnapshot = () =>
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

const getServerDarkSnapshot = () => false;

function AveronWorkspaceRouter() {
  const { state, hydrated, pendingDeepLink } = useAveron();
  const [tabByRole, setTabByRole] = useState<Record<Role, string>>(DEFAULT_TAB_BY_ROLE);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const isDark = useSyncExternalStore(
    subscribeDarkClass,
    getDarkSnapshot,
    getServerDarkSnapshot
  );

  const activeTab = tabByRole[state.activeRole] || DEFAULT_TAB_BY_ROLE[state.activeRole];
  const setActiveTab = (tab: string) => {
    setTabByRole((prev) => ({ ...prev, [state.activeRole]: tab }));
  };

  const applyThemeMode = (mode: 'light' | 'dark' | 'system') => {
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const nextDark = mode === 'dark' ? true : mode === 'light' ? false : prefersDark;
    document.documentElement.classList.toggle('dark', nextDark);
    document.documentElement.dataset.theme = nextDark ? 'dark' : 'light';
    try {
      localStorage.setItem('averon_theme', mode);
    } catch {
      // Ignore storage errors
    }
  };

  const toggleDark = () => {
    const next = !isDark;
    document.documentElement.classList.toggle('dark', next);
    document.documentElement.dataset.theme = next ? 'dark' : 'light';
    try {
      localStorage.setItem('averon_theme', next ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  };

  const titleKey = `${state.activeRole}:${activeTab}`;
  const pageTitle = PAGE_TITLES[titleKey] || PAGE_TITLES[activeTab] || 'General metrics';

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-[var(--averon-canvas)] p-4 shell-desktop:p-4 dark:bg-black">
        <div className="mx-auto flex max-w-[1600px] gap-4">
          <div className="hidden shell-desktop:block w-[228px] shrink-0 h-[calc(100dvh-2rem)] rounded-[var(--radius-shell)] bg-white/80 dark:bg-slate-900/80 animate-pulse" />
          <div className="flex-1 min-w-0 space-y-4">
            <div className="h-12 w-64 rounded-xl bg-white/80 dark:bg-slate-900/80 animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-28 rounded-2xl bg-white/80 dark:bg-slate-900/80 animate-pulse"
                />
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 h-72 rounded-2xl bg-white/80 dark:bg-slate-900/80 animate-pulse" />
              <div className="lg:col-span-5 h-72 rounded-2xl bg-white/80 dark:bg-slate-900/80 animate-pulse" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const renderContent = () => {
    if (state.activeRole === 'staff') {
      return (
        <StaffWorkspace
          activeTab={activeTab}
          isDark={isDark}
          onApplyThemeMode={applyThemeMode}
          onNavigate={setActiveTab}
          deepLink={pendingDeepLink}
        />
      );
    }

    if (activeTab === 'notifications') return <GlobalNotificationsView onOpenTab={setActiveTab} />;
    if (activeTab === 'account') return <UnifiedProfileView />;
    if (activeTab === 'settings')
      return (
        <RoleSettingsView
          onApplyThemeMode={applyThemeMode}
          onOpenOnboarding={() => setOnboardingOpen(true)}
        />
      );

    switch (state.activeRole) {
      case 'owner':
        return <OwnerWorkspace activeTab={activeTab} deepLink={pendingDeepLink} />;
      case 'manager':
        return (
          <ManagerWorkspace
            activeTab={activeTab}
            onNavigate={setActiveTab}
            deepLink={pendingDeepLink}
          />
        );
      case 'cashier':
        return <CashierWorkspace activeTab={activeTab} onNavigate={setActiveTab} />;
      case 'bartender':
        return <BartenderWorkspace activeTab={activeTab} />;
      default:
        return <OwnerWorkspace activeTab="dashboard" />;
    }
  };

  return (
    <>
      <AveronShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        pageTitle={pageTitle}
        isDark={isDark}
        onToggleDark={toggleDark}
        onOpenOnboarding={() => setOnboardingOpen(true)}
      >
        {renderContent()}
      </AveronShell>

      <AnimatePresence>
        {onboardingOpen && (
          <RoleOnboardingFlow
            key={`onboarding-${state.activeRole}`}
            initialRole={state.activeRole}
            onClose={() => setOnboardingOpen(false)}
            onComplete={(completedRole, destinationTab) => {
              setTabByRole((prev) => ({ ...prev, [completedRole]: destinationTab }));
              setOnboardingOpen(false);
            }}
          />
        )}
      </AnimatePresence>
    </>
  );
}

export function AveronApp() {
  return (
    <AveronProvider>
      <ServiceWorkerRegister />
      <AveronWorkspaceRouter />
    </AveronProvider>
  );
}
