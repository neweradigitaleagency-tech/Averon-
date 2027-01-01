'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AveronLogo } from '@/components/brand/AveronLogo';
import { createClient } from '@/lib/supabase/client';
import { resolveInitialLocale } from '@/lib/i18n';

export default function JoinPage() {
  const [supabase] = useState(() => createClient());
  const [isFr] = useState(() => resolveInitialLocale() === 'fr');
  const [token] = useState(() =>
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('token') ?? '' : '',
  );
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setSessionEmail(data.session?.user?.email ?? null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setSessionEmail(session?.user?.email ?? null);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase]);

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ops: [
            {
              id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `op-${Date.now()}`,
              type: 'acceptInvitation',
              actorId: null,
              payload: { token },
            },
          ],
        }),
      });
      const payload = (await res.json().catch(() => null)) as {
        results?: { ok: boolean; error?: string }[];
      } | null;
      const result = payload?.results?.[0];
      if (!res.ok || !result?.ok) {
        setError(result?.error ?? `Request failed (${res.status})`);
        return;
      }
      setAccepted(true);
    } catch {
      setError(isFr ? 'Connexion impossible. Réessayez.' : 'Network error. Please retry.');
    } finally {
      setBusy(false);
    }
  };

  const nextParam = encodeURIComponent(`/join?token=${token}`);

  return (
    <main className="grid min-h-screen place-items-center bg-[var(--averon-canvas)] px-4 py-10 dark:bg-black">
      <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex justify-center">
          <AveronLogo variant="full" className="px-2 py-1" />
        </div>
        <h1 className="mt-4 text-center font-display text-2xl font-bold text-slate-900 dark:text-white">
          {isFr ? 'Rejoindre une organisation' : 'Join an organization'}
        </h1>
        {!token ? (
          <p role="alert" className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-center text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            {isFr ? 'Lien d\'invitation invalide ou incomplet.' : 'Invalid or incomplete invitation link.'}
          </p>
        ) : accepted ? (
          <div className="mt-6 space-y-4 text-center">
            <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              {isFr ? 'Invitation acceptée. Bienvenue dans l\'équipe !' : 'Invitation accepted. Welcome to the team!'}
            </p>
            <Link
              href="/app"
              className="inline-flex min-h-[48px] items-center rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white transition-transform hover:bg-slate-800 active:scale-[0.97] dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {isFr ? 'Ouvrir Averon' : 'Open Averon'}
            </Link>
          </div>
        ) : sessionEmail ? (
          <div className="mt-6 space-y-4">
            <p className="text-center text-sm text-slate-600 dark:text-slate-300">
              {isFr
                ? `Connecté en tant que ${sessionEmail}. Acceptez pour rejoindre l'organisation.`
                : `Signed in as ${sessionEmail}. Accept to join the organization.`}
            </p>
            {error && (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                {error}
              </p>
            )}
            <button
              type="button"
              onClick={accept}
              disabled={busy}
              className="min-h-[48px] w-full rounded-xl bg-slate-900 text-sm font-semibold text-white transition-transform hover:bg-slate-800 disabled:opacity-60 active:scale-[0.97] dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {busy ? (isFr ? 'Acceptation…' : 'Accepting…') : isFr ? 'Accepter l\'invitation' : 'Accept invitation'}
            </button>
          </div>
        ) : (
          <div className="mt-6 space-y-3 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {isFr
                ? 'Connectez-vous (ou créez un compte avec l\'email invité) pour accepter cette invitation.'
                : 'Sign in (or create an account with the invited email) to accept this invitation.'}
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                href={`/login?next=${nextParam}`}
                className="inline-flex min-h-[48px] items-center rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white transition-transform hover:bg-slate-800 active:scale-[0.97] dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {isFr ? 'Se connecter' : 'Sign in'}
              </Link>
              <Link
                href={`/signup?next=${nextParam}`}
                className="inline-flex min-h-[48px] items-center rounded-xl border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-800 transition-transform hover:bg-slate-50 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {isFr ? 'Créer un compte' : 'Create account'}
              </Link>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
