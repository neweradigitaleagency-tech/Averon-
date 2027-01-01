import { cookies, headers } from 'next/headers';
import { isLocale, type Locale } from '@/lib/i18n';

/**
 * Server-side locale negotiation for public pages (P2):
 * explicit cookie (set by the public language toggle) wins, then the
 * visitor's Accept-Language first preference, then English.
 */
export async function getServerLocale(): Promise<Locale> {
  const store = await cookies();
  const saved = store.get('averon_locale')?.value;
  if (isLocale(saved)) return saved;
  const accept = (await headers()).get('accept-language') ?? '';
  return accept.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}
