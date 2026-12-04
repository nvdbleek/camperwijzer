/**
 * Push payload ⇄ notification, shared by the service worker and its tests.
 * The Cloud Functions send DATA-ONLY messages with these string fields (functions/src/send.ts).
 */
export interface PushData {
  title: string;
  body: string;
  /** App path, e.g. "/trips/abc/vertrek". */
  url: string;
  /** Notifications with the same tag replace each other. */
  tag?: string;
  /** "1" = urgent: stays on screen until handled. */
  urgent?: string;
  /** Set when the push concerns exactly one item: enables the "Klaar" action. */
  checkId?: string;
}

export interface NotificationAction { action: string; title: string }

export function notificationFromData(d: Partial<PushData>): { title: string; options: NotificationOptions & { actions?: NotificationAction[] } } {
  const url = d.url || '/';
  const actions: NotificationAction[] = [{ action: 'open', title: 'Openen' }];
  if (d.checkId) actions.push({ action: 'klaar', title: 'Klaar' });
  return {
    title: d.title || 'Camperwijzer',
    options: {
      body: d.body ?? '',
      tag: d.tag,
      icon: '/pwa-192.png',
      badge: '/badge-96.png',
      lang: 'nl',
      requireInteraction: d.urgent === '1',
      data: { url, checkId: d.checkId ?? null },
      actions,
    },
  };
}

/**
 * Where a click goes. "Klaar" cannot tick the item itself (the service worker has no Firestore auth),
 * so it opens the checklist with ?done=<checkId>; the trips screen ticks it after confirming.
 */
export function urlForAction(data: { url?: string; checkId?: string | null }, action: string): string {
  const url = data.url || '/';
  if (action !== 'klaar' || !data.checkId) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}done=${encodeURIComponent(data.checkId)}`;
}
