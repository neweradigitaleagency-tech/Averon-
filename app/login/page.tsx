'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AveronLogo } from '@/components/brand/AveronLogo';
import { createClient } from '@/lib/supabase/client';

export default function LoginPage() {
  const [supabase] = useState(() => createClient());
  const [isFr] = useState(() => typeof navigator !== 'undefined' && navigator.language.startsWith('fr'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
    window.location.href = '/';
  };

  return (
    <main className="grid min-h-screen place-items-center bg-[var(--averon-canvas)] px-4 py-10 dark:bg-black">
      <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex justify-center">
          <AveronLogo variant="full" className="px-2 py-1" />
        </div>
        <h1 className="mt-4 text-center font-display text-2xl font-bold text-slate-900 dark:text-white">
          {isFr ? 'Se connecter à Averon' : 'Sign in to Averon'}
        </h1>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-email" className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {isFr ? 'Email' : 'Email'}
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {isFr ? 'Mot de passe' : 'Password'}
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          {error && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="min-h-[48px] w-full rounded-xl bg-slate-900 text-sm font-semibold text-white transition-transform hover:bg-slate-800 disabled:opacity-60 active:scale-[0.97] dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {loading ? (isFr ? 'Connexion…' : 'Signing in…') : isFr ? 'Se connecter' : 'Sign in'}
          </button>
        </form>
        <div className="mt-5 flex items-center justify-between text-xs">
          <Link href="/signup" className="font-semibold text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-400">
            {isFr ? 'Créer un compte' : 'Create an account'}
          </Link>
          <Link href="/forgot-password" className="text-slate-500 underline-offset-2 hover:underline dark:text-slate-400">
            {isFr ? 'Mot de passe oublié ?' : 'Forgot password?'}
          </Link>
        </div>
      </div>
    </main>
  );
}
