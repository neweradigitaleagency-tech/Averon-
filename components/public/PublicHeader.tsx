'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AveronLogo } from '@/components/brand/AveronLogo';
import { createClient } from '@/lib/supabase/client';
import { COPY, persistLocale, type Locale } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export function PublicHeader({ locale }: { locale: Locale }) {
  const router = useRouter();
  const t = COPY[locale].public;
  const [supabase] = useState(() => createClient());
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);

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

  const onSignOut = async () => {
    try {
      await supabase.auth.signOut({ scope: 'global' });
    } catch {
      // already signed out — refresh below still clears the chip
    }
    setSessionEmail(null);
    router.refresh();
  };

  const switchLocale = (next: Locale) => {
    persistLocale(next);
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-[#f5f6f8]/90 backdrop-blur-md dark:border-slate-800 dark:bg-black/85">
      <div className="mx-auto flex min-h-[64px] w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" aria-label="Averon home" className="inline-flex items-center">
          <AveronLogo variant="full" className="px-2 py-1" />
        </Link>
        <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex dark:text-slate-300" aria-label="Public">
          <Link href="/features" className="hover:text-slate-900 dark:hover:text-white">
            {t.navFeatures}
          </Link>
          <Link href="/pricing" className="hover:text-slate-900 dark:hover:text-white">
            {t.navPricing}
          </Link>
          <Link href="/#roles" className="hover:text-slate-900 dark:hover:text-white">
            {t.footerRoles}
          </Link>
        </nav>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-full border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900" role="group" aria-label="Language / Langue">
            {(['en', 'fr'] as Locale[]).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => switchLocale(loc)}
                aria-pressed={locale === loc}
                className={cn(
                  'min-h-[44px] rounded-full px-3 text-xs font-semibold uppercase transition-colors',
                  locale === loc
                    ? 'bg-slate-900 text-white dark:bg-emerald-600'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                )}
              >
                {loc}
              </button>
            ))}
          </div>
          {sessionEmail ? (
            <>
              <span className="hidden max-w-[180px] truncate text-sm text-slate-500 lg:inline dark:text-slate-400" title={sessionEmail}>
                {sessionEmail}
              </span>
              <Link
                href="/app"
                className="inline-flex min-h-[44px] items-center rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white transition-transform hover:bg-slate-800 active:scale-[0.97] dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {locale === 'fr' ? 'Ouvrir Averon' : 'Open Averon'}
              </Link>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex min-h-[44px] items-center rounded-xl px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {locale === 'fr' ? 'Se déconnecter' : 'Sign out'}
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex min-h-[44px] items-center rounded-xl px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {t.navLogin}
              </Link>
              <Link
                href="/signup"
                className="inline-flex min-h-[44px] items-center rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white transition-transform hover:bg-slate-800 active:scale-[0.97] dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {t.navGetStarted}
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
