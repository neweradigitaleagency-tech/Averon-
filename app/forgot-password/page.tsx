'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AveronLogo } from '@/components/brand/AveronLogo';
import { createClient } from '@/lib/supabase/client';

export default function ForgotPasswordPage() {
  const [supabase] = useState(() => createClient());
  const [isFr] = useState(() => typeof navigator !== 'undefined' && navigator.language.startsWith('fr'));
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);
    // Always show the same message: never reveal whether an account exists.
    setSent(true);
  };

  return (
    <main className="grid min-h-screen place-items-center bg-[var(--averon-canvas)] px-4 py-10 dark:bg-black">
      <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex justify-center">
          <AveronLogo variant="full" className="px-2 py-1" />
        </div>
        <h1 className="mt-4 text-center font-display text-2xl font-bold text-slate-900 dark:text-white">
          {isFr ? 'Mot de passe oublié' : 'Forgot password'}
        </h1>
        {sent ? (
          <p role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-center text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            {isFr
              ? 'Si un compte existe pour cet email, un lien de réinitialisation vient d\'être envoyé.'
              : 'If an account exists for this email, a reset link was just sent.'}
          </p>
        ) : (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="forgot-email" className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {isFr ? 'Email' : 'Email'}
              </label>
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[48px] w-full rounded-xl bg-slate-900 text-sm font-semibold text-white transition-transform hover:bg-slate-800 disabled:opacity-60 active:scale-[0.97] dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {loading ? (isFr ? 'Envoi…' : 'Sending…') : isFr ? 'Envoyer le lien' : 'Send reset link'}
            </button>
          </form>
        )}
        <div className="mt-5 text-center text-xs">
          <Link href="/login" className="font-semibold text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-400">
            {isFr ? 'Retour à la connexion' : 'Back to sign in'}
          </Link>
        </div>
      </div>
    </main>
  );
}
