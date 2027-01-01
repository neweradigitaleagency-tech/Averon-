import Link from 'next/link';
import { AveronLogo } from '@/components/brand/AveronLogo';
import { COPY, type Locale } from '@/lib/i18n';

export function PublicFooter({ locale }: { locale: Locale }) {
  const t = COPY[locale].public;
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-10 sm:grid-cols-3 sm:px-6">
        <div>
          <AveronLogo variant="full" className="px-2 py-1" />
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">{t.footerTag}</p>
        </div>
        <nav aria-label={t.footerProduct} className="space-y-2 text-sm">
          <p className="font-semibold text-slate-900 dark:text-white">{t.footerProduct}</p>
          <Link href="/features" className="block text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
            {t.footerFeatures}
          </Link>
          <Link href="/pricing" className="block text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
            {t.footerPricing}
          </Link>
          <Link href="/#roles" className="block text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
            {t.footerRoles}
          </Link>
        </nav>
        <nav aria-label={t.footerCompany} className="space-y-2 text-sm">
          <p className="font-semibold text-slate-900 dark:text-white">{t.footerCompany}</p>
          <Link href="/login" className="block text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
            {t.footerLogin}
          </Link>
          <Link href="/signup" className="block text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
            {t.footerSignup}
          </Link>
        </nav>
      </div>
      <div className="border-t border-slate-100 px-4 py-4 text-center text-xs text-slate-400 dark:border-slate-800">
        © {year} Averon
      </div>
    </footer>
  );
}
