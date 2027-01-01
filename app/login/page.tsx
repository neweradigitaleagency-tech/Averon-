'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AveronLogo } from '@/components/brand/AveronLogo';
import { createClient } from '@/lib/supabase/client';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { COPY, resolveInitialLocale } from '@/lib/i18n';

export default function LoginPage() {
  const [supabase] = useState(() => createClient());
  const [locale] = useState(() => resolveInitialLocale());
  const t = COPY[locale].auth;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmed] = useState(
    () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('confirmed') === '1',
  );
  const [authFailed] = useState(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('error') === 'auth_callback_failed',
  );
  const [loading, setLoading] = useState(false);

  const onGoogle = async () => {
    setError(null);
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/app` },
    });
    if (oauthError) setError(oauthError.message);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setLoading(false);
    if (signInError) {
      setError(signInError.message);
      return;
    }
    const next = new URLSearchParams(window.location.search).get('next');
    const dest = next && next.startsWith('/') && !next.startsWith('//') ? next : '/app';
    // Role/context redirect (P1): prefetch the session snapshot so the workspace
    // opens on the member's own organization/event/role (server derives all three).
    try {
      const stateRes = await fetch('/api/state', { cache: 'no-store' });
      if (stateRes.ok) {
        const payload = (await stateRes.json()) as { state?: { activeOrganizationId?: string; activeEventId?: string; activeMemberId?: string } };
        if (payload.state?.activeMemberId) window.localStorage.setItem('averon_actor_v1', payload.state.activeMemberId);
        if (payload.state?.activeOrganizationId) window.localStorage.setItem('averon_org_v1', payload.state.activeOrganizationId);
        if (payload.state?.activeEventId) window.localStorage.setItem('averon_event_v1', payload.state.activeEventId);
      }
    } catch {
      // Workspace load will retry the snapshot; redirect still proceeds.
    }
    window.location.href = dest;
  };

  return (
    <main className="grid min-h-screen place-items-center bg-[var(--averon-canvas)] px-4 py-10 dark:bg-black">
      <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex justify-center">
          <AveronLogo variant="full" className="px-2 py-1" />
        </div>
        <h1 className="mt-4 text-center font-display text-2xl font-bold text-slate-900 dark:text-white">{t.loginTitle}</h1>
        {confirmed && (
          <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-center text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            {t.confirmedBanner}
          </p>
        )}
        {authFailed && (
          <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-center text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            {t.authFailed}
          </p>
        )}
        <div className="mt-6">
          <GoogleSignInButton label={t.googleContinue} onError={setError} />
          <div className="mt-4 flex items-center gap-3" aria-hidden="true">
            <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
            <span className="text-xs text-slate-400">{t.orDivider}</span>
            <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
          </div>
        </div>
        <form onSubmit={onSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="login-email" className="text-xs font-medium text-slate-600 dark:text-slate-300">{t.email}</label>
            <input
              id="login-email" type="email" autoComplete="email" required value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="text-xs font-medium text-slate-600 dark:text-slate-300">{t.password}</label>
            <input
              id="login-password" type="password" autoComplete="current-password" required value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          {error && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>
          )}
          <button
            type="submit" disabled={loading}
            className="min-h-[48px] w-full rounded-xl bg-slate-900 text-sm font-semibold text-white transition-transform hover:bg-slate-800 disabled:opacity-60 active:scale-[0.97] dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {loading ? t.signingIn : t.signIn}
          </button>
        </form>
        <div className="mt-5 flex items-center justify-between text-xs">
          <Link href="/signup" className="font-semibold text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-400">{t.createAccountLink}</Link>
          <Link href="/forgot-password" className="text-slate-500 underline-offset-2 hover:underline dark:text-slate-400">{t.forgotQuestion}</Link>
        </div>
      </div>
    </main>
  );
}
