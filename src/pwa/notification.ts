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
  /** Group of the trip (set at delivery). */
  groupId?: string;
  /** Push about 2+ items: JSON `[{"id": checkId, "t": short text}]` of the first open items. */
  checks?: string;
  /** Open items not in `checks` (count as a string). */
  checksMore?: string;
}

/** One open task of a multi-task push. */
export interface PushCheck { id: string; t: string }

export interface NotificationAction { action: string; title: string }

/** What a notification keeps in `data`, so a click can act on it and re-show it. */
export interface NotificationState {
  url: string;
  checkId: string | null;
  title: string;
  tag?: string;
  urgent: boolean;
  checks: PushCheck[];
  more: number;
}

/** Action id prefix of a per-task tick button: "done:<checkId>". */
const DONE_PREFIX = 'done:';

/** Parses `checks` defensively (bad or missing JSON → no tasks). */
export function parseChecks(json: string | undefined | null): PushCheck[] {
  if (!json) return [];
  try {
    const v: unknown = JSON.parse(json);
    if (!Array.isArray(v)) return [];
    return v.filter((c): c is PushCheck => !!c && typeof c.id === 'string' && !!c.id && typeof c.t === 'string');
  } catch {
    return [];
  }
}

/** "a · b · c en nog 2" (same as the server). */
function listText(texts: string[], more: number, max = 3): string {
  const rest = texts.length - Math.min(max, texts.length) + more;
  const head = texts.slice(0, max).join(' · ');
  return rest > 0 ? `${head} en nog ${rest}` : head;
}

type Built = { title: string; options: NotificationOptions & { actions?: NotificationAction[] } };

/** Notification from a push. `maxActions` = Notification.maxActions of the browser (often 2). */
export function notificationFromData(d: Partial<PushData>, maxActions = 2): Built {
  return buildNotification({
    url: d.url || '/',
    checkId: d.checkId ?? null,
    title: d.title || 'Camperwijzer',
    tag: d.tag,
    urgent: d.urgent === '1',
    checks: d.checkId ? [] : parseChecks(d.checks),
    more: Math.max(0, Number(d.checksMore) || 0),
  }, d.body ?? '', maxActions);
}

function buildNotification(s: NotificationState, body: string, maxActions: number, silent = false): Built {
  let actions: NotificationAction[];
  if (s.checks.length > 0) {
    // Several tasks: every button ticks one task; a tap on the notification itself opens the list.
    actions = s.checks.slice(0, Math.max(1, maxActions)).map(c => ({ action: DONE_PREFIX + c.id, title: `✓ ${c.t}` }));
  } else {
    actions = [{ action: 'open', title: 'Openen' }];
    if (s.checkId) actions.push({ action: 'klaar', title: 'Klaar' });
  }
  return {
    title: s.title,
    options: {
      body,
      tag: s.tag,
      icon: '/pwa-192.png',
      badge: '/badge-96.png',
      lang: 'nl',
      requireInteraction: s.urgent,
      ...(silent ? { silent: true } : {}),
      data: s,
      actions,
    },
  };
}

/** The checkId behind a click on an action ("klaar" or a per-task button), else null. */
export function checkIdForAction(data: Partial<NotificationState>, action: string): string | null {
  if (action === 'klaar') return data.checkId ?? null;
  if (action.startsWith(DONE_PREFIX)) return action.slice(DONE_PREFIX.length) || null;
  return null;
}

/**
 * After ticking `checkId` from a multi-task notification: the same notification (same tag) with the
 * remaining tasks, or null when nothing is left to show.
 */
export function notificationAfterDone(data: NotificationState, checkId: string, maxActions = 2): Built | null {
  const checks = (data.checks ?? []).filter(c => c.id !== checkId);
  const more = data.more ?? 0;
  if (checks.length === 0 && more === 0) return null;
  const left = checks.length + more;
  const body = checks.length > 0
    ? `Nog ${left} open: ${listText(checks.map(c => c.t), more)}`
    : `Nog ${left} open. Tik om de lijst te openen.`;
  return buildNotification({ ...data, checks }, body, maxActions, true);
}

/**
 * Where a click goes. "Klaar" cannot tick the item itself (the service worker has no Firestore auth),
 * so it opens the checklist with ?done=<checkId>; the trips screen ticks it after confirming.
 */
export function urlForAction(data: { url?: string; checkId?: string | null }, action: string): string {
  const url = data.url || '/';
  const id = checkIdForAction(data, action);
  if (!id) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}done=${encodeURIComponent(id)}`;
}
