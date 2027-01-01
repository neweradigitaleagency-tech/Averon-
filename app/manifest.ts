import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/app',
    name: 'Averon — Event & Team Productivity',
    short_name: 'Averon',
    description:
      'Real-time offline-first operations dashboard for event owners, managers, cashiers, bartenders, and staff.',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    background_color: '#f5f6f8',
    theme_color: '#10b981',
    orientation: 'any',
    categories: ['business', 'productivity', 'utilities'],
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
