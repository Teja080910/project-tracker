import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Arkasodhara Tracker',
    short_name: 'Tracker',
    description: 'Projects, tasks, workstreams and team updates in one place.',
    id: '/',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#0b1020',
    theme_color: '#0b1020',
    lang: 'en',
    categories: ['productivity', 'business'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Tasks', short_name: 'Tasks', url: '/app/tasks' },
      { name: 'Projects', short_name: 'Projects', url: '/app/projects' },
      { name: 'Notifications', short_name: 'Alerts', url: '/app/notifications' },
    ],
  };
}
