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
  /** Language of title/body (set by the Cloud Functions from members/{uid}.lang); the buttons follow it. */
  lang?: string;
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
  /** Language of the buttons and the follow-up texts. */
  lang?: NotifLang;
}

/**
 * Texts the service worker writes itself (it has no access to the app catalogs). Same wording as the app
 * (push.open / push.done); the language comes from the push, else from the app (Cache Storage), else Dutch.
 */
export type NotifLang = 'nl' | 'en' | 'fr' | 'de' | 'es';
const SW_TEXT: Record<NotifLang, { open: string; done: string; more: string; left: string; leftTap: string }> = {
  nl: { open: 'Openen', done: 'Klaar', more: '{head} en nog {n}', left: 'Nog {n} open: {list}', leftTap: 'Nog {n} open. Tik om de lijst te openen.' },
  en: { open: 'Open', done: 'Done', more: '{head} and {n} more', left: '{n} still open: {list}', leftTap: '{n} still open. Tap to open the list.' },
  fr: { open: 'Ouvrir', done: 'Fait', more: '{head} et {n} de plus', left: 'Encore {n} à faire : {list}', leftTap: 'Encore {n} à faire. Touchez pour ouvrir la liste.' },
  de: { open: 'Öffnen', done: 'Erledigt', more: '{head} und {n} weitere', left: 'Noch {n} offen: {list}', leftTap: 'Noch {n} offen. Tippe, um die Liste zu öffnen.' },
  es: { open: 'Abrir', done: 'Hecho', more: '{head} y {n} más', left: 'Quedan {n}: {list}', leftTap: 'Quedan {n}. Toca para abrir la lista.' },
};
const fill = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in p ? String(p[k]) : m));

/** A supported language from a tag like "de-AT", else null. */
export function notifLang(tag: string | null | undefined): NotifLang | null {
  const l = (tag ?? '').slice(0, 2).toLowerCase();
  return l in SW_TEXT ? (l as NotifLang) : null;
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
function listText(texts: string[], more: number, lang: NotifLang, max = 3): string {
  const rest = texts.length - Math.min(max, texts.length) + more;
  const head = texts.slice(0, max).join(' · ');
  return rest > 0 ? fill(SW_TEXT[lang].more, { head, n: rest }) : head;
}

type Built = { title: string; options: NotificationOptions & { actions?: NotificationAction[] } };

/**
 * Notification from a push. `maxActions` = Notification.maxActions of the browser (often 2).
 * `fallbackLang`: the app language of this device, used when the push does not name one.
 */
export function notificationFromData(d: Partial<PushData>, maxActions = 2, fallbackLang: NotifLang = 'nl'): Built {
  return buildNotification({
    url: d.url || '/',
    checkId: d.checkId ?? null,
    title: d.title || 'Camperwijzer',
    tag: d.tag,
    urgent: d.urgent === '1',
    checks: d.checkId ? [] : parseChecks(d.checks),
    more: Math.max(0, Number(d.checksMore) || 0),
    lang: notifLang(d.lang) ?? fallbackLang,
  }, d.body ?? '', maxActions);
}

function buildNotification(s: NotificationState, body: string, maxActions: number, silent = false): Built {
  let actions: NotificationAction[];
  const lang = s.lang ?? 'nl';
  if (s.checks.length > 0) {
    // Several tasks: every button ticks one task; a tap on the notification itself opens the list.
    actions = s.checks.slice(0, Math.max(1, maxActions)).map(c => ({ action: DONE_PREFIX + c.id, title: `✓ ${c.t}` }));
  } else {
    actions = [{ action: 'open', title: SW_TEXT[lang].open }];
    if (s.checkId) actions.push({ action: 'klaar', title: SW_TEXT[lang].done });
  }
  return {
    title: s.title,
    options: {
      body,
      tag: s.tag,
      icon: '/pwa-192.png',
      badge: '/badge-96.png',
      lang,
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
  const lang = data.lang ?? 'nl';
  const body = checks.length > 0
    ? fill(SW_TEXT[lang].left, { n: left, list: listText(checks.map(c => c.t), more, lang) })
    : fill(SW_TEXT[lang].leftTap, { n: left });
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
