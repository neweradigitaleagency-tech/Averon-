'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AveronLogo } from '@/components/brand/AveronLogo';
import { createClient } from '@/lib/supabase/client';
import { COPY, resolveInitialLocale } from '@/lib/i18n';

export default function ResetPasswordPage() {
  const [supabase] = useState(() => createClient());
  const [locale] = useState(() => resolveInitialLocale());
  const t = COPY[locale].auth;
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError(t.passwordsMatch);
      return;
    }
    setLoading(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    await supabase.auth.signOut();
    setDone(true);
  };

  return (
    <main className="grid min-h-screen place-items-center bg-[var(--averon-canvas)] px-4 py-10 dark:bg-black">
      <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex justify-center">
          <AveronLogo variant="full" className="px-2 py-1" />
        </div>
        <h1 className="mt-4 text-center font-display text-2xl font-bold text-slate-900 dark:text-white">{t.resetTitle}</h1>
        {done ? (
          <p role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-center text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            {t.passwordUpdated}{' '}
            <Link href="/login" className="font-semibold underline underline-offset-2">{t.signIn}</Link>
          </p>
        ) : (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="reset-password" className="text-xs font-medium text-slate-600 dark:text-slate-300">{t.newPassword}</label>
              <input
                id="reset-password" type="password" autoComplete="new-password" required minLength={12} value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label htmlFor="reset-confirm" className="text-xs font-medium text-slate-600 dark:text-slate-300">{t.confirmPassword}</label>
              <input
                id="reset-confirm" type="password" autoComplete="new-password" required minLength={12} value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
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
              {loading ? t.updating : t.updatePassword}
            </button>
            <p className="text-center text-[11px] text-slate-400">{t.useResetLink}</p>
          </form>
        )}
      </div>
    </main>
  );
}
