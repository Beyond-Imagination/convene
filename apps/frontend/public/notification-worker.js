self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data;
  if (typeof data?.code !== 'string' || typeof data?.url !== 'string') return;
  const target = new URL(data.url, self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      const meeting = clients.find(
        (client) =>
          new URL(client.url).pathname.replace(/\/+$/, '') === target.pathname.replace(/\/+$/, ''),
      );
      if (meeting) {
        await meeting.focus();
        meeting.postMessage({ type: 'convene:open-chat', code: data.code });
      } else {
        await self.clients.openWindow(target.href);
      }
    }),
  );
});
