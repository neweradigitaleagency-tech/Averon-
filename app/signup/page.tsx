'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AveronLogo } from '@/components/brand/AveronLogo';
import { createClient } from '@/lib/supabase/client';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { COPY, resolveInitialLocale } from '@/lib/i18n';

export default function SignupPage() {
  const [supabase] = useState(() => createClient());
  const [locale] = useState(() => resolveInitialLocale());
  const t = COPY[locale].auth;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const nextParam = new URLSearchParams(window.location.search).get('next');
    const safeNext =
      nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : null;
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: safeNext
          ? `${window.location.origin}${safeNext}`
          : `${window.location.origin}/login?confirmed=1`,
        data: { full_name: name.trim() || undefined },
      },
    });
    setLoading(false);
    if (signUpError) {
      setError(signUpError.message);
      return;
    }
    if (data.session) {
      window.location.href = safeNext ?? '/app';
      return;
    }
    setSent(true);
  };

  return (
    <main className="grid min-h-screen place-items-center bg-[var(--averon-canvas)] px-4 py-10 dark:bg-black">
      <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex justify-center">
          <AveronLogo variant="full" className="px-2 py-1" />
        </div>
        <h1 className="mt-4 text-center font-display text-2xl font-bold text-slate-900 dark:text-white">{t.signupTitle}</h1>
        {!sent && (
          <div className="mt-6">
            <GoogleSignInButton label={t.googleContinue} onError={setError} />
            <div className="mt-4 flex items-center gap-3" aria-hidden="true">
              <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
              <span className="text-xs text-slate-400">{t.orDivider}</span>
              <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
            </div>
          </div>
        )}
        {sent ? (
          <p role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-center text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            {t.checkEmail}
          </p>
        ) : (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="signup-name" className="text-xs font-medium text-slate-600 dark:text-slate-300">{t.fullName}</label>
              <input
                id="signup-name" type="text" autoComplete="name" value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label htmlFor="signup-email" className="text-xs font-medium text-slate-600 dark:text-slate-300">{t.email}</label>
              <input
                id="signup-email" type="email" autoComplete="email" required value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label htmlFor="signup-password" className="text-xs font-medium text-slate-600 dark:text-slate-300">{t.password}</label>
              <input
                id="signup-password" type="password" autoComplete="new-password" required minLength={12} value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <p className="mt-1 text-[11px] text-slate-400">{t.passwordHint}</p>
            </div>
            {error && (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>
            )}
            <button
              type="submit" disabled={loading}
              className="min-h-[48px] w-full rounded-xl bg-slate-900 text-sm font-semibold text-white transition-transform hover:bg-slate-800 disabled:opacity-60 active:scale-[0.97] dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {loading ? t.creating : t.createAccount}
            </button>
          </form>
        )}
        <div className="mt-5 text-center text-xs">
          <Link href="/login" className="font-semibold text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-400">{t.haveAccount}</Link>
        </div>
      </div>
    </main>
  );
}
