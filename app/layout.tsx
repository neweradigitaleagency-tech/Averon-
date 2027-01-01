import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, DM_Sans, JetBrains_Mono } from 'next/font/google';
import { cookies } from 'next/headers';
import { isLocale } from '@/lib/i18n';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f5f6f8' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};

export const metadata: Metadata = {
  title: 'Averon — Event & Team Productivity Dashboard',
  description:
    'Averon is a real-time, offline-capable PWA dashboard for tracking event operations, bar fulfillment, point-of-sale cash management, and team productivity across roles.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Averon',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'Averon — Event & Team Productivity Dashboard',
    description:
      'Real-time offline-first operations dashboard for event owners, managers, cashiers, bartenders, and staff.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Averon — Event & Team Productivity Dashboard',
    description:
      'Real-time offline-first operations dashboard for event owners, managers, cashiers, bartenders, and staff.',
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const savedLocale = (await cookies()).get('averon_locale')?.value;
  const lang = isLocale(savedLocale) ? savedLocale : 'en';
  return (
    <html
      lang={lang}
      suppressHydrationWarning
      className={`${jakarta.variable} ${dmSans.variable} ${jetbrains.variable}`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('averon_theme');var d=t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';if(d){document.documentElement.classList.add('dark');}var l=localStorage.getItem('averon_locale');if(l!=='fr'&&l!=='en'){l=((navigator.language||'en').toLowerCase().indexOf('fr')===0?'fr':'en');}document.documentElement.lang=l;}catch(e){}})();`,
          }}
        />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[var(--averon-canvas)] text-[var(--averon-color-ink)] antialiased selection:bg-[var(--averon-accent-soft)] selection:text-[var(--averon-color-ink)]"
      >
        {children}
      </body>
    </html>
  );
}
