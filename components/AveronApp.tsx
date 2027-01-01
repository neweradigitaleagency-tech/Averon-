'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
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
import { COPY } from '@/lib/i18n';
import { AveronLogo } from '@/components/brand/AveronLogo';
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
  const { state, hydrated, pendingDeepLink, locale, sessionUser, backendError, signOut, syncNow } = useAveron();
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
  const titles = COPY[locale].titles;
  const pageTitle =
    titles[titleKey as keyof typeof titles] ??
    titles[activeTab as keyof typeof titles] ??
    titles.dashboard;

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Back/forward-cache guard: a restored private page must revalidate, and
  // without a session it must bounce to login instead of showing stale UI.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      if (!sessionUser && window.location.pathname.startsWith('/app')) {
        window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`);
        return;
      }
      if (sessionUser) syncNow();
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, [sessionUser, syncNow]);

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

  // Signed-in backend failure: blocking error screen — never fall back to
  // demo/seed data under a real session (P0 decision).
  if (sessionUser && backendError) {
    return (
      <div className="grid min-h-screen place-items-center bg-[var(--averon-canvas)] px-4 dark:bg-black">
        <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-8 text-center shadow-xl dark:border-slate-800 dark:bg-slate-900">
          <div className="flex justify-center">
            <AveronLogo variant="full" className="px-2 py-1" />
          </div>
          <p role="alert" className="mt-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {backendError}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={syncNow}
              className="inline-flex min-h-[44px] items-center rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white transition-transform hover:bg-slate-800 active:scale-[0.97] dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {locale === 'fr' ? 'Réessayer' : 'Retry'}
            </button>
            <button
              type="button"
              onClick={() => signOut()}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-800 transition-transform hover:bg-slate-50 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {locale === 'fr' ? 'Se déconnecter' : 'Sign out'}
            </button>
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
