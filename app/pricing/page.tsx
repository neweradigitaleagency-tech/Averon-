import type { Metadata } from 'next';
import Link from 'next/link';
import { COPY } from '@/lib/i18n';
import { getServerLocale } from '@/lib/i18n-server';
import { PublicHeader } from '@/components/public/PublicHeader';
import { PublicFooter } from '@/components/public/PublicFooter';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const t = COPY[locale].public;
  return { title: `Averon — ${t.pricingTitle}`, description: t.pricingSubtitle };
}

export default async function PricingPage() {
  const locale = await getServerLocale();
  const t = COPY[locale].public;
  const tiers = [
    { name: t.pricingFree, body: t.pricingFreeBody, features: t.pricingFreeFeatures, featured: true },
    { name: t.pricingBiz, body: t.pricingBizBody, features: t.pricingBizFeatures, featured: false },
  ];
  return (
    <div className="min-h-screen bg-[var(--averon-canvas)] text-slate-900 dark:bg-black dark:text-slate-100">
      <PublicHeader locale={locale} />
      <main className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
        <h1 className="font-display text-4xl font-bold tracking-tight">{t.pricingTitle}</h1>
        <p className="mt-4 max-w-2xl text-lg text-slate-600 dark:text-slate-300">{t.pricingSubtitle}</p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {tiers.map((tier) => (
            <article
              key={tier.name}
              className={`rounded-3xl border p-7 dark:border-slate-800 ${
                tier.featured
                  ? 'border-emerald-500/50 bg-white shadow-xl dark:bg-slate-900'
                  : 'border-slate-200/80 bg-white dark:bg-slate-900'
              }`}
            >
              <h2 className="font-display text-2xl font-bold">{tier.name}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{tier.body}</p>
              <ul className="mt-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                {tier.features.map((feature) => (
                  <li key={feature} className="flex gap-2.5">
                    <span aria-hidden="true" className="font-bold text-emerald-600 dark:text-emerald-400">✓</span>
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <Link
                href="/signup"
                className="mt-7 inline-flex min-h-[48px] items-center rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white transition-transform hover:bg-slate-800 active:scale-[0.97] dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {t.pricingCta}
              </Link>
            </article>
          ))}
        </div>
      </main>
      <PublicFooter locale={locale} />
    </div>
  );
}
