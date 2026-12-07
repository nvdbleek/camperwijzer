/// <reference lib="webworker" />
/**
 * Service worker (DESIGN §8): app shell offline, runtime caches, SPA fallback and
 * background push via Firebase Cloud Messaging. Built by vite-plugin-pwa (injectManifest).
 *
 * Push payloads are DATA-ONLY (see functions/src/send.ts): { title, body, url, tag, urgent?, checkId?, checks? }.
 * We show the notification ourselves so we control the actions and the deep link. A push about several
 * tasks gets a tick button per task (as many as Notification.maxActions allows); ticking opens the list
 * with ?done=<checkId> (no Firestore auth here) and re-shows the notification with the remaining tasks.
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { initializeApp } from 'firebase/app';
import { getMessaging, onBackgroundMessage } from 'firebase/messaging/sw';
import { firebaseConfig } from '../lib/firebaseConfig';
import {
  checkIdForAction, notifLang, notificationAfterDone, notificationFromData, urlForAction, type NotifLang, type NotificationState, type PushData,
} from './notification';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<string | { url: string; revision: string | null }> };

/* ---------- App shell ---------- */
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// SPA: every navigation gets index.html, except Firebase reserved paths and real files.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), {
  denylist: [/^\/__\//, /\/[^/?]+\.[a-z0-9]+$/i],
}));

/* ---------- Runtime caches ---------- */
const ok = new CacheableResponsePlugin({ statuses: [0, 200] });
registerRoute(({ url }) => url.origin === 'https://fonts.googleapis.com',
  new StaleWhileRevalidate({ cacheName: 'google-fonts-css', plugins: [ok] }));
registerRoute(({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({ cacheName: 'google-fonts', plugins: [ok, new ExpirationPlugin({ maxEntries: 30, maxAgeSeconds: 365 * 24 * 3600 })] }));
registerRoute(({ url }) => url.hostname === 'i.ytimg.com' || url.hostname === 'img.youtube.com',
  new CacheFirst({ cacheName: 'youtube-thumbs', plugins: [ok, new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 60 * 24 * 3600, purgeOnQuotaError: true })] }));

/* ---------- Updates (UpdateToast → "Vernieuwen") ---------- */
self.addEventListener('message', e => {
  if (e.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

/* ---------- Push ---------- */
const messaging = getMessaging(initializeApp(firebaseConfig));
const maxActions = () => (typeof Notification !== 'undefined' && (Notification as unknown as { maxActions?: number }).maxActions) || 2;

/** App language of this device: stored by the app in Cache Storage (src/i18n setLang), else the browser language. */
async function appLang(): Promise<NotifLang> {
  try {
    const r = await (await caches.open('cw-meta')).match('/__cw/lang');
    const l = notifLang(r ? await r.text() : null);
    if (l) return l;
  } catch { /* no cache */ }
  return notifLang(self.navigator.language) ?? 'nl';
}

onBackgroundMessage(messaging, async payload => {
  const n = notificationFromData((payload.data ?? {}) as Partial<PushData>, maxActions(), await appLang());
  return self.registration.showNotification(n.title, n.options);
});

self.addEventListener('notificationclick', e => {
  const data = e.notification.data as (NotificationState & { FCM_MSG?: unknown }) | null;
  if (!data || data.FCM_MSG) return; // notifications shown by the Firebase SDK handle themselves
  e.notification.close();
  const target = new URL(urlForAction(data, e.action), self.location.origin).href;
  const done = checkIdForAction(data, e.action);
  const next = done && data.checks?.length ? notificationAfterDone(data, done, maxActions()) : null;
  e.waitUntil(Promise.all([
    openOrFocus(target),
    next ? self.registration.showNotification(next.title, next.options) : Promise.resolve(),
  ]));
});

async function openOrFocus(url: string) {
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const win = wins.find(w => new URL(w.url).origin === self.location.origin);
  if (win) {
    try {
      const nav = await win.navigate(url);
      await (nav ?? win).focus();
      return;
    } catch { /* not controlled yet: open a new window instead */ }
  }
  await self.clients.openWindow(url);
}
