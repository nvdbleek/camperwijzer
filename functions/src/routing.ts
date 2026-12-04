/**
 * Who gets which push (DESIGN §7.2, §7.3). Pure functions, no Firebase: tested in routing.test.ts.
 */
import type { Check, ListItem, Member, MomentKind, NotificationPrefs } from '../../src/model/types';
import { localMinutes, parseHm } from './time';

export const DEPARTURE_MOMENTS: readonly MomentKind[] = ['vertrek', 'vertrek-tussenstop', 'vertrek-bestemming'];
export const isDeparture = (m: MomentKind) => DEPARTURE_MOMENTS.includes(m);

/** Defaults for members without (complete) preferences: on, nothing muted, quiet 22:00–07:00. */
export const DEFAULT_PREFS: NotificationPrefs = { enabled: true, mutedMoments: [], quietHours: { start: '22:00', end: '07:00' } };

export function prefsOf(m: Pick<Member, 'notifications'>): NotificationPrefs {
  const p: Partial<NotificationPrefs> = m.notifications ?? {};
  return {
    enabled: p.enabled ?? DEFAULT_PREFS.enabled,
    mutedMoments: p.mutedMoments ?? [],
    // undefined → default quiet hours; null → explicitly none.
    quietHours: p.quietHours === undefined ? DEFAULT_PREFS.quietHours : p.quietHours,
  };
}

/** True when `now` falls in the quiet hours, evaluated in the group's timezone. Handles ranges across midnight. */
export function inQuietHours(now: number, tz: string, qh: NotificationPrefs['quietHours']): boolean {
  if (!qh) return false;
  const s = parseHm(qh.start), e = parseHm(qh.end);
  if (s === e) return false;
  const t = localMinutes(now, tz);
  return s < e ? t >= s && t < e : t >= s || t < e;
}

export type Checks = Record<string, Check | undefined>;

export const isOpen = (item: ListItem, checks: Checks) => !checks[item.checkId]?.done;

/** Urgent: flagged in the content, or a take-back item still open at a departure (§7.3 "altijd gemeld"). */
export function isUrgent(item: ListItem, moment: MomentKind): boolean {
  return !!item.item.urgent || (item.mandatoryPair && isDeparture(moment));
}

export const hasProfile = (m: Pick<Member, 'profiles'>, profileId: string) =>
  profileId === 'iedereen' || (m.profiles ?? []).includes(profileId);

/** Member of the 'ouders' profile and not a child account. */
export const isParent = (m: Pick<Member, 'profiles' | 'role'>) => m.role !== 'kind' && (m.profiles ?? []).includes('ouders');

/**
 * Members an open item concerns, before preferences:
 * - claimed → only the claimer (if still a member);
 * - assigned to a member → that member;
 * - assigned to a profile → its members ('iedereen' = everyone), but a child ('kind') only for
 *   'kinderen' and 'iedereen' items.
 */
export function responsibleFor(item: ListItem, check: Check | undefined, members: Member[]): string[] {
  const claimer = check?.claimedBy;
  if (claimer && members.some(m => m.uid === claimer)) return [claimer];
  const a = item.assignee;
  if (a.type === 'member') return members.filter(m => m.uid === a.uid).map(m => m.uid);
  return members
    .filter(m => hasProfile(m, a.id) && (m.role !== 'kind' || a.id === 'kinderen' || a.id === 'iedereen'))
    .map(m => m.uid);
}

export type Gate = { action: 'send'; items: ListItem[]; urgent: boolean } | { action: 'defer' } | { action: 'skip' };

/**
 * Applies one member's preferences to the items meant for them.
 * - notifications off → skip;
 * - muted moment → only urgent items;
 * - quiet hours (not at departures) → send if anything is urgent, otherwise defer until they end.
 */
export function gate(member: Member, items: ListItem[], moment: MomentKind, now: number, tz: string): Gate {
  const prefs = prefsOf(member);
  if (!prefs.enabled || items.length === 0) return { action: 'skip' };
  const muted = prefs.mutedMoments.includes(moment);
  const kept = muted ? items.filter(i => isUrgent(i, moment)) : items;
  if (kept.length === 0) return { action: 'skip' };
  const urgent = kept.some(i => isUrgent(i, moment));
  if (!urgent && !isDeparture(moment) && inQuietHours(now, tz, prefs.quietHours)) return { action: 'defer' };
  return { action: 'send', items: kept, urgent };
}

export interface Delivery { uid: string; items: ListItem[]; urgent: boolean }
export interface RouteResult { deliveries: Delivery[]; deferred: string[] }

export interface RouteInput {
  members: Member[];
  /** The moment's checklist; done items are filtered out here. */
  items: ListItem[];
  checks: Checks;
  moment: MomentKind;
  now: number;
  /** Group timezone (quiet hours). */
  timezone: string;
  /** Restrict to these members (retry of deferred recipients). */
  only?: string[];
}

/** Per member: the open items assigned to or claimed by them, filtered by their preferences. */
export function route(input: RouteInput): RouteResult {
  const { members, checks, moment, now, timezone } = input;
  const perMember = new Map<string, ListItem[]>();
  for (const item of input.items) {
    if (!isOpen(item, checks)) continue;
    for (const uid of responsibleFor(item, checks[item.checkId], members)) {
      perMember.set(uid, [...(perMember.get(uid) ?? []), item]);
    }
  }
  const out: RouteResult = { deliveries: [], deferred: [] };
  for (const m of members) {
    if (input.only && !input.only.includes(m.uid)) continue;
    const g = gate(m, perMember.get(m.uid) ?? [], moment, now, timezone);
    if (g.action === 'send') out.deliveries.push({ uid: m.uid, items: g.items, urgent: g.urgent });
    else if (g.action === 'defer') out.deferred.push(m.uid);
  }
  return out;
}

/**
 * Escalation to 'ouders' at remindAt (§7.3): each parent (not a child) gets the open items that are
 * NOT their own (their own come in their personal reminder).
 */
export function parentSummaries(input: RouteInput): RouteResult {
  const { members, checks, moment, now, timezone } = input;
  const open = input.items.filter(i => isOpen(i, checks));
  const out: RouteResult = { deliveries: [], deferred: [] };
  for (const m of members) {
    if (!isParent(m)) continue;
    if (input.only && !input.only.includes(m.uid)) continue;
    const others = open.filter(i => !responsibleFor(i, checks[i.checkId], members).includes(m.uid));
    const g = gate(m, others, moment, now, timezone);
    if (g.action === 'send') out.deliveries.push({ uid: m.uid, items: g.items, urgent: g.urgent });
    else if (g.action === 'defer') out.deferred.push(m.uid);
  }
  return out;
}

/**
 * Leaving a stop (or home) with take-back or urgent items still open (§8.2): everyone responsible
 * plus the parents, regardless of mute and quiet hours (only "notifications off" is respected).
 */
export function exitAlertRecipients(input: Omit<RouteInput, 'now' | 'timezone' | 'only'>): Delivery[] {
  const { members, checks } = input;
  const open = input.items.filter(i => isOpen(i, checks));
  if (open.length === 0) return [];
  const uids = new Set<string>();
  for (const i of open) responsibleFor(i, checks[i.checkId], members).forEach(u => uids.add(u));
  for (const m of members) if (isParent(m)) uids.add(m.uid);
  return members
    .filter(m => uids.has(m.uid) && prefsOf(m).enabled)
    .map(m => ({ uid: m.uid, items: open, urgent: true }));
}

/** Two events for the same trip/stop/direction within the window are one (several phones in the camper). */
export const EVENT_DEDUPE_MS = 10 * 60 * 1000;
export function isDuplicateEvent(previousAt: number | undefined, at: number, windowMs = EVENT_DEDUPE_MS): boolean {
  return previousAt !== undefined && Math.abs(at - previousAt) < windowMs;
}
