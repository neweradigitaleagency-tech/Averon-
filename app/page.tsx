import type { Metadata } from 'next';
import Link from 'next/link';
import { COPY } from '@/lib/i18n';
import { getServerLocale } from '@/lib/i18n-server';
import { PublicHeader } from '@/components/public/PublicHeader';
import { PublicFooter } from '@/components/public/PublicFooter';
import { MetricCard } from '@/components/charts/MetricCard';
import { ChannelSplitBar } from '@/components/charts/ChannelSplitBar';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const t = COPY[locale].public;
  return {
    title: `Averon — ${t.heroTitle}`,
    description: t.heroSubtitle,
    openGraph: {
      title: `Averon — ${t.heroTitle}`,
      description: t.heroSubtitle,
      type: 'website',
    },
  };
}

export default async function HomePage() {
  const locale = await getServerLocale();
  const copy = COPY[locale];
  const t = copy.public;
  const roles = [
    { name: copy.roles.owner, body: t.roleOwner },
    { name: copy.roles.manager, body: t.roleManager },
    { name: copy.roles.cashier, body: t.roleCashier },
    { name: copy.roles.bartender, body: t.roleBartender },
    { name: copy.roles.staff, body: t.roleStaff },
  ];
  const pitches = [
    { title: t.offlineTitle, body: t.offlineBody },
    { title: t.securityTitle, body: t.securityBody },
    { title: t.multiTitle, body: t.multiBody },
  ];

  return (
    <div className="min-h-screen bg-[var(--averon-canvas)] text-slate-900 dark:bg-black dark:text-slate-100">
      <PublicHeader locale={locale} />
      <main>
        {/* Hero */}
        <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:py-20">
          <div>
            <h1 className="font-display text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl">
              {t.heroTitle}
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600 dark:text-slate-300">
              {t.heroSubtitle}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/signup"
                className="inline-flex min-h-[48px] items-center rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white transition-transform hover:bg-slate-800 active:scale-[0.97] dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {t.heroPrimary}
              </Link>
              <Link
                href="/features"
                className="inline-flex min-h-[48px] items-center rounded-xl border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-800 transition-transform hover:bg-slate-50 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {t.heroSecondary}
              </Link>
            </div>
            <p className="mt-4 text-xs text-slate-400">{t.heroNote}</p>
          </div>
          <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-5" aria-label={t.sampleLabel}>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{t.sampleLabel}</p>
            <div className="grid gap-4">
              <MetricCard index={0} title={t.sampleRevenue} value="1 284 500 F" deltaText="+12%" trend="up" subtitle={t.sampleLabel} />
              <ChannelSplitBar
                title={t.sampleCash}
                summaryMetrics={[
                  { label: 'Cash', value: '796 000 F' },
                  { label: 'Orange Money', value: '308 000 F' },
                  { label: 'Wave', value: '115 000 F' },
                  { label: 'MTN Money', value: '65 500 F' },
                ]}
                channels={[
                  { label: 'Cash', valueLabel: '62%', sharePercent: 62, colorClass: 'bg-emerald-500' },
                  { label: 'Orange Money', valueLabel: '24%', sharePercent: 24, colorClass: 'bg-amber-400' },
                  { label: 'Wave', valueLabel: '9%', sharePercent: 9, colorClass: 'bg-sky-500' },
                  { label: 'MTN Money', valueLabel: '5%', sharePercent: 5, colorClass: 'bg-yellow-400' },
                ]}
              />
            </div>
          </div>
        </section>

        {/* Roles */}
        <section id="roles" className="border-t border-slate-200/70 bg-white py-14 dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
            <h2 className="font-display text-3xl font-bold tracking-tight">{t.rolesTitle}</h2>
            <p className="mt-3 max-w-2xl text-slate-600 dark:text-slate-300">{t.rolesSubtitle}</p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {roles.map((role) => (
                <article key={role.name} className="rounded-2xl border border-slate-200/80 p-5 dark:border-slate-800">
                  <h3 className="text-base font-semibold">{role.name}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{role.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Pitches */}
        <section className="mx-auto grid w-full max-w-6xl gap-4 px-4 py-14 sm:grid-cols-3 sm:px-6">
          {pitches.map((pitch) => (
            <article key={pitch.title} className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="font-display text-xl font-bold">{pitch.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{pitch.body}</p>
            </article>
          ))}
        </section>

        {/* Pricing teaser */}
        <section className="border-t border-slate-200/70 bg-white py-14 dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-6 px-4 sm:px-6">
            <div>
              <h2 className="font-display text-3xl font-bold tracking-tight">{t.pricingTitle}</h2>
              <p className="mt-3 max-w-xl text-slate-600 dark:text-slate-300">{t.pricingSubtitle}</p>
            </div>
            <Link
              href="/pricing"
              className="inline-flex min-h-[48px] items-center rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white transition-transform hover:bg-slate-800 active:scale-[0.97] dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {t.pricingCta}
            </Link>
          </div>
        </section>
      </main>
      <PublicFooter locale={locale} />
    </div>
  );
}
