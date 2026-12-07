/** Notification texts in the recipient's language (./i18n). Pure; the payload shape matches src/pwa/notification.ts (PushData). */
import { DEFAULT_PROFILES, type ListItem, type Member, type MomentRef, type Trip } from '../../src/model/types';
import { momentKey } from '../../src/engine/index';
import { t, type Lang } from './i18n';

export interface PushData {
  title: string;
  body: string;
  url: string;
  tag: string;
  urgent?: '1';
  checkId?: string;
  /** Set at delivery; the Android app needs it to write the check from the "Klaar" button. */
  groupId?: string;
  /**
   * Push about 2+ tasks: JSON array `[{"id": checkId, "t": short text}]` of the first open tasks, so the
   * notification can offer a tick button per task (see encodeChecks for the limits).
   */
  checks?: string;
  /** Number of open tasks left out of `checks` (cap), as a string; absent when all are listed. */
  checksMore?: string;
}

/** At most this many tasks in `checks`. Android shows 3 buttons, the web often 2; the rest is for re-posting. */
export const CHECKS_MAX = 8;
/** Task text in `checks` is cut to this many characters (including the "…"). */
export const CHECK_TEXT_MAX = 40;
/** Byte budget for the `checks` JSON. The whole FCM data payload must stay below 4 KB. */
export const CHECKS_MAX_BYTES = 1500;

const bytes = (s: string) => new TextEncoder().encode(s).length;

/** Cuts to `max` characters (code points, so emoji stay whole), ending with "…" when cut. */
export function shortText(text: string, max = CHECK_TEXT_MAX): string {
  const chars = Array.from(text.replace(/\s+/g, ' ').trim());
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('').trimEnd()}…`;
}

/** The `checks` / `checksMore` fields for a push about 2+ tasks; empty for 0 or 1 task (that uses checkId). */
export function encodeChecks(items: Pick<ListItem, 'checkId' | 'item'>[]): Pick<PushData, 'checks' | 'checksMore'> {
  if (items.length < 2) return {};
  const list = items.slice(0, CHECKS_MAX).map(i => ({ id: i.checkId, t: shortText(i.item.text) }));
  while (list.length > 0 && bytes(JSON.stringify(list)) > CHECKS_MAX_BYTES) list.pop();
  if (list.length === 0) return {};
  const more = items.length - list.length;
  return { checks: JSON.stringify(list), ...(more > 0 ? { checksMore: String(more) } : {}) };
}

function stopName(ref: MomentRef, trip: Pick<Trip, 'stops'>): string | null {
  return ref.stopId ? trip.stops.find(s => s.id === ref.stopId)?.name ?? null : null;
}

export function dueTitle(ref: MomentRef, trip: Pick<Trip, 'stops'>, lang: Lang = 'nl'): string {
  const stop = stopName(ref, trip);
  const T = t(lang);
  return stop && ref.kind.startsWith('aankomst') ? T.arrivedIn(stop) : T.due[ref.kind];
}

export function momentName(ref: MomentRef, trip: Pick<Trip, 'stops'>, lang: Lang = 'nl'): string {
  const stop = stopName(ref, trip);
  const T = t(lang);
  return stop && ref.kind !== 'dagelijks' ? T.nameAt(ref.kind, T.name[ref.kind], stop) : T.name[ref.kind];
}

export const tasks = (n: number, lang: Lang = 'nl') => t(lang).tasks(n);

/** "a · b · c en nog 2". */
export function listText(texts: string[], max = 3, sep = ' · ', lang: Lang = 'nl'): string {
  const head = texts.slice(0, max).join(sep);
  return texts.length > max ? `${head}${t(lang).andMore(texts.length - max)}` : head;
}

export const momentUrl = (tripId: string, ref: MomentRef) => `/trips/${tripId}/${momentKey(ref)}`;
export const momentTag = (tripId: string, ref: MomentRef) => `${tripId}_${momentKey(ref)}`;

function base(tripId: string, ref: MomentRef, items: ListItem[], urgent: boolean): Pick<PushData, 'url' | 'tag' | 'urgent' | 'checkId' | 'checks' | 'checksMore'> {
  return {
    url: momentUrl(tripId, ref),
    tag: momentTag(tripId, ref),
    ...(urgent ? { urgent: '1' as const } : {}),
    ...(items.length === 1 ? { checkId: items[0]!.checkId } : encodeChecks(items)),
  };
}

/** "Vertrek over 2 uur: 4 taken voor jou". */
export function firstMessage(trip: Pick<Trip, 'id' | 'stops'>, ref: MomentRef, items: ListItem[], urgent: boolean, lang: Lang = 'nl'): PushData {
  return {
    title: t(lang).firstTitle(dueTitle(ref, trip, lang), tasks(items.length, lang)),
    body: listText(items.map(i => i.item.text), 3, ' · ', lang),
    ...base(trip.id, ref, items, urgent),
  };
}

/** "Nog open: 2 taken voor jou". */
export function reminderMessage(trip: Pick<Trip, 'id' | 'stops'>, ref: MomentRef, items: ListItem[], urgent: boolean, lang: Lang = 'nl'): PushData {
  return {
    title: t(lang).reminderTitle(tasks(items.length, lang)),
    body: `${momentName(ref, trip, lang)} · ${listText(items.map(i => i.item.text), 3, ' · ', lang)}`,
    ...base(trip.id, ref, items, urgent),
  };
}

/** Who has an item, for the parents' summary: claimer, assigned member or profile name. */
export function whoLabel(item: ListItem, claimedBy: string | null | undefined, members: Pick<Member, 'uid' | 'name'>[], lang: Lang = 'nl'): string {
  const name = (uid: string) => members.find(m => m.uid === uid)?.name?.split(' ')[0] ?? '?';
  if (claimedBy) return name(claimedBy);
  const a = item.assignee;
  if (a.type === 'member') return name(a.uid);
  return t(lang).profiles[a.id] ?? DEFAULT_PROFILES.find(p => p.id === a.id)?.name ?? a.id;
}

/** To 'ouders' at remindAt: "Nog open: 3 taken" + "Vertrek · Rondje om de camper (Chauffeur) · …". */
export function summaryMessage(trip: Pick<Trip, 'id' | 'stops'>, ref: MomentRef, lines: string[], urgent: boolean, lang: Lang = 'nl'): PushData {
  return {
    title: t(lang).summaryTitle(tasks(lines.length, lang)),
    body: `${momentName(ref, trip, lang)} · ${listText(lines, 3, ' · ', lang)}`,
    url: momentUrl(trip.id, ref),
    tag: `${momentTag(trip.id, ref)}_ouders`,
    ...(urgent ? { urgent: '1' as const } : {}),
  };
}

/** Leaving with take-back items open: "Vergeten? Slotontdooier onder de camper vandaan halen". */
export function exitMessage(trip: Pick<Trip, 'id' | 'stops'>, ref: MomentRef, items: ListItem[], lang: Lang = 'nl'): PushData {
  const T = t(lang);
  const title = items.length === 1 ? T.forgotOne(items[0]!.item.text) : T.forgotMany(items.length);
  return {
    title,
    body: items.length === 1 ? T.forgotOneBody : listText(items.map(i => i.item.text), 3, '\n', lang),
    url: momentUrl(trip.id, ref),
    tag: `${momentTag(trip.id, ref)}_exit`,
    urgent: '1',
    ...(items.length === 1 ? { checkId: items[0]!.checkId } : encodeChecks(items)),
  };
}

/** "Testmelding" from Settings. */
export function testMessage(lang: Lang = 'nl'): PushData {
  const T = t(lang);
  return { title: T.testTitle, body: T.testBody, url: '/meer', tag: 'test' };
}
