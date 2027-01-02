// The gym's service worker: notifications only (Web Push). It caches nothing, so the site is always loaded fresh.
// A push carries { title, body, tag, url, cid, at } (supabase/functions/push-send/format.js). Tapping a notification
// opens that conversation or page, in the app when it is open already.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

const ICON = 'assets/app-192.png';
const here = url => new URL(url, self.registration.scope);

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Gym', body: e.data ? e.data.text() : '' }; }
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const opts = { body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag, icon: ICON, badge: ICON,
      timestamp: d.at ? Date.parse(d.at) : Date.now(), data: { url: here(d.url || 'chat.html#/chat').href } };
    // Already reading that conversation: nothing to show (a browser wants every push to show something, so a
    // silent one that closes at once)
    const reading = d.cid && wins.some(w => w.focused && w.visibilityState === 'visible' && new URL(w.url).hash === `#/chat/${d.cid}`);
    if (reading) {
      await self.registration.showNotification(d.title || 'Gym', { ...opts, silent: true });
      (await self.registration.getNotifications({ tag: opts.tag })).forEach(n => n.close());
      return;
    }
    await self.registration.showNotification(d.title || 'Gym', opts);
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data?.url || here('chat.html#/chat').href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const page = u => new URL(u).pathname.replace(/index\.html$/, '');
    // the same page open already (the chat app, or the gym): bring it up there; else any of the site's windows
    const win = wins.find(w => page(w.url) === page(url)) || wins[0];
    if (win) {
      await win.focus().catch(() => {});
      win.postMessage({ open: url });
      return;
    }
    await self.clients.openWindow(url);
  })());
});
