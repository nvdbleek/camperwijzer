/** Dutch notification texts. Pure; the payload shape matches src/pwa/notification.ts (PushData). */
import { DEFAULT_PROFILES, type ListItem, type Member, type MomentKind, type MomentRef, type Trip } from '../../src/model/types';
import { momentKey } from '../../src/engine/index';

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

/** Heading used in the first notification of a moment (when it is due). */
const DUE_TITLE: Record<MomentKind, string> = {
  'vooraf-14': 'Nog 2 weken tot vertrek',
  'vooraf-7': 'Nog 1 week tot vertrek',
  'vooraf-2': 'Over 2 dagen vertrek',
  inpakken: 'Morgen vertrek: inpakken',
  vertrek: 'Vertrek over 2 uur',
  'aankomst-tussenstop': 'Aangekomen',
  'vertrek-tussenstop': 'Vertrek over 30 minuten',
  'aankomst-bestemming': 'Aangekomen',
  dagelijks: 'Avondcontrole',
  'vertrek-bestemming': 'Vertrek over 2 uur',
  thuis: 'Weer thuis',
};

/** Neutral name of a moment, for reminders and summaries. */
const NAME: Record<MomentKind, string> = {
  'vooraf-14': 'Vooraf (14 dagen)',
  'vooraf-7': 'Vooraf (7 dagen)',
  'vooraf-2': 'Vooraf (2 dagen)',
  inpakken: 'Inpakken',
  vertrek: 'Vertrek',
  'aankomst-tussenstop': 'Aankomst',
  'vertrek-tussenstop': 'Vertrek',
  'aankomst-bestemming': 'Aankomst',
  dagelijks: 'Avondcontrole',
  'vertrek-bestemming': 'Vertrek',
  thuis: 'Thuis',
};

function stopName(ref: MomentRef, trip: Pick<Trip, 'stops'>): string | null {
  return ref.stopId ? trip.stops.find(s => s.id === ref.stopId)?.name ?? null : null;
}

export function dueTitle(ref: MomentRef, trip: Pick<Trip, 'stops'>): string {
  const stop = stopName(ref, trip);
  return stop && ref.kind.startsWith('aankomst') ? `Aangekomen in ${stop}` : DUE_TITLE[ref.kind];
}

export function momentName(ref: MomentRef, trip: Pick<Trip, 'stops'>): string {
  const stop = stopName(ref, trip);
  return stop && ref.kind !== 'dagelijks' ? `${NAME[ref.kind]} ${stop}` : NAME[ref.kind];
}

export const tasks = (n: number) => `${n} ${n === 1 ? 'taak' : 'taken'}`;

/** "a · b · c en nog 2". */
export function listText(texts: string[], max = 3, sep = ' · '): string {
  const head = texts.slice(0, max).join(sep);
  return texts.length > max ? `${head} en nog ${texts.length - max}` : head;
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
export function firstMessage(trip: Pick<Trip, 'id' | 'stops'>, ref: MomentRef, items: ListItem[], urgent: boolean): PushData {
  return {
    title: `${dueTitle(ref, trip)}: ${tasks(items.length)} voor jou`,
    body: listText(items.map(i => i.item.text)),
    ...base(trip.id, ref, items, urgent),
  };
}

/** "Nog open: 2 taken voor jou". */
export function reminderMessage(trip: Pick<Trip, 'id' | 'stops'>, ref: MomentRef, items: ListItem[], urgent: boolean): PushData {
  return {
    title: `Nog open: ${tasks(items.length)} voor jou`,
    body: `${momentName(ref, trip)} · ${listText(items.map(i => i.item.text))}`,
    ...base(trip.id, ref, items, urgent),
  };
}

/** Who has an item, for the parents' summary: claimer, assigned member or profile name. */
export function whoLabel(item: ListItem, claimedBy: string | null | undefined, members: Pick<Member, 'uid' | 'name'>[]): string {
  const name = (uid: string) => members.find(m => m.uid === uid)?.name?.split(' ')[0] ?? '?';
  if (claimedBy) return name(claimedBy);
  const a = item.assignee;
  if (a.type === 'member') return name(a.uid);
  return DEFAULT_PROFILES.find(p => p.id === a.id)?.name ?? a.id;
}

/** To 'ouders' at remindAt: "Nog open: 3 taken" + "Vertrek · Rondje om de camper (Chauffeur) · …". */
export function summaryMessage(trip: Pick<Trip, 'id' | 'stops'>, ref: MomentRef, lines: string[], urgent: boolean): PushData {
  return {
    title: `Nog open: ${tasks(lines.length)}`,
    body: `${momentName(ref, trip)} · ${listText(lines)}`,
    url: momentUrl(trip.id, ref),
    tag: `${momentTag(trip.id, ref)}_ouders`,
    ...(urgent ? { urgent: '1' as const } : {}),
  };
}

/** Leaving with take-back items open: "Vergeten? Slotontdooier onder de camper vandaan halen". */
export function exitMessage(trip: Pick<Trip, 'id' | 'stops'>, ref: MomentRef, items: ListItem[]): PushData {
  const title = items.length === 1 ? `Vergeten? ${items[0]!.item.text}` : `Vergeten? ${items.length} dingen nog niet mee`;
  return {
    title,
    body: items.length === 1 ? 'Je rijdt net weg. Tik om af te vinken.' : listText(items.map(i => i.item.text), 3, '\n'),
    url: momentUrl(trip.id, ref),
    tag: `${momentTag(trip.id, ref)}_exit`,
    urgent: '1',
    ...(items.length === 1 ? { checkId: items[0]!.checkId } : encodeChecks(items)),
  };
}
