import type { Metadata } from 'next';
import Link from 'next/link';
import { COPY } from '@/lib/i18n';
import { getServerLocale } from '@/lib/i18n-server';
import { PublicHeader } from '@/components/public/PublicHeader';
import { PublicFooter } from '@/components/public/PublicFooter';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const t = COPY[locale].public;
  return { title: `Averon — ${t.featuresTitle}`, description: t.featuresSubtitle };
}

export default async function FeaturesPage() {
  const locale = await getServerLocale();
  const t = COPY[locale].public;
  return (
    <div className="min-h-screen bg-[var(--averon-canvas)] text-slate-900 dark:bg-black dark:text-slate-100">
      <PublicHeader locale={locale} />
      <main className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
        <h1 className="font-display text-4xl font-bold tracking-tight">{t.featuresTitle}</h1>
        <p className="mt-4 max-w-2xl text-lg text-slate-600 dark:text-slate-300">{t.featuresSubtitle}</p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {t.featureItems.map((item, idx) => (
            <article key={item} className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <p className="font-display text-sm font-bold text-emerald-600 dark:text-emerald-400">
                {String(idx + 1).padStart(2, '0')}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">{item}</p>
            </article>
          ))}
        </div>
        <div className="mt-12 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="inline-flex min-h-[48px] items-center rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white transition-transform hover:bg-slate-800 active:scale-[0.97] dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {t.heroPrimary}
          </Link>
          <Link
            href="/pricing"
            className="inline-flex min-h-[48px] items-center rounded-xl border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-800 transition-transform hover:bg-slate-50 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {t.navPricing}
          </Link>
        </div>
      </main>
      <PublicFooter locale={locale} />
    </div>
  );
}
