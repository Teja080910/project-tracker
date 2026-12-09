self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (err) {
    data = { title: event.data ? event.data.text() : 'New notification' };
  }

  const title = data.title || 'New notification';
  const options = {
    body: data.body || '',
    icon: data.icon || '/icons/notification-192.png',
    badge: '/icons/notification-192.png',
    data: { link: data.link || '/app' },
    tag: data.tag || undefined,
    renotify: !!data.tag,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || '/app';
  const targetUrl = new URL(link, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Focus a tab that is already on the target page
      for (const client of clientList) {
        if (client.url === targetUrl && 'focus' in client) {
          return client.focus();
        }
      }
      // Otherwise open the link in a NEW window — never rewrite the tab
      // the user is currently working in
      if (self.clients.openWindow) {
        return self.clients.openWindow(link);
      }
      // Last resort: just focus an existing tab without navigating it
      for (const client of clientList) {
        if ('focus' in client) return client.focus();
      }
    })
  );
});
