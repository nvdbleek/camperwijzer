/** Pure helpers for the trips screens (validation, grouping, phase transitions, formatting). */
import type { Assignee, Profile, Season, Stop, Trip, TripPhase } from '../../model/types';
import { isValidLocal, localToUtc, tripTimezone } from '../../engine';
import { getLocale, t as tr } from '../../i18n';

export type TripDraft = Omit<Trip, 'id' | 'created' | 'createdBy' | 'phase' | 'assignments'>;

/** A validation error and the form field it belongs to (`name`, `depart`, `stop-<id>-arrive`, …). */
export type TripError = { msg: string; field: string };

/** The last stop, when it is a destination: leaving it is the trip home, so its departure may stay empty. */
function lastDestination(t: Pick<TripDraft, 'stops'>): Stop | null {
  const last = t.stops[t.stops.length - 1];
  return last?.type === 'bestemming' ? last : null;
}

/** True when this stop's departure may be left empty (it then defaults to the return-home time). */
export function departDefaultsToReturn(t: Pick<TripDraft, 'stops'>, stopId: string): boolean {
  return lastDestination(t)?.id === stopId;
}

/** The draft as it will be saved: an empty departure at the final destination becomes the return-home time. */
export function withImplicitReturn<T extends TripDraft>(t: T): T {
  const last = lastDestination(t);
  if (!last || last.depart || !isValidLocal(t.returnHome)) return t;
  return { ...t, stops: t.stops.map(s => (s.id === last.id ? { ...s, depart: t.returnHome } : s)) };
}

/** Inverse of withImplicitReturn for editing: a final-destination departure equal to the return time shows as empty. */
export function withoutImplicitReturn<T extends TripDraft>(t: T): T {
  const last = lastDestination(t);
  if (!last || !last.depart || last.depart !== t.returnHome) return t;
  return { ...t, stops: t.stops.map(s => (s.id === last.id ? { ...s, depart: '' } : s)) };
}

/** Validation errors in the active language, each with its field; empty = valid. Stops must be chronological within the trip. */
export function tripErrors(draft: TripDraft): TripError[] {
  const t = withImplicitReturn(draft);
  const e: TripError[] = [];
  const add = (field: string, msg: string) => e.push({ field, msg });
  if (!t.name.trim()) add('name', tr('trips.err.name'));
  if (!isValidLocal(t.depart)) add('depart', tr('trips.err.depart'));
  if (!isValidLocal(t.returnHome)) add('returnHome', tr('trips.err.return'));
  if (isValidLocal(t.depart) && isValidLocal(t.returnHome) && t.returnHome <= t.depart) add('returnHome', tr('trips.err.returnAfter'));
  if (t.people.adults < 1) add('adults', tr('trips.err.adults'));
  let prev = isValidLocal(t.depart) ? t.depart : '';
  let prevStop: string | null = null;
  t.stops.forEach((s, i) => {
    const f = (k: string) => `stop-${s.id}-${k}`;
    const n = s.name.trim() || tr('trips.stopNLower', { n: i + 1 });
    if (!s.name.trim()) add(f('name'), tr('trips.err.stopName', { n: i + 1 }));
    if (!isValidLocal(s.arrive)) add(f('arrive'), tr('trips.err.stopArrive', { stop: n }));
    if (!isValidLocal(s.depart)) add(f('depart'), tr('trips.err.stopDepart', { stop: n }));
    if (isValidLocal(s.arrive) && isValidLocal(s.depart) && s.depart <= s.arrive) add(f('depart'), tr('trips.err.stopOrder', { stop: n }));
    if (isValidLocal(s.arrive) && prev && s.arrive < prev) {
      add(f('arrive'), prevStop === null ? tr('trips.err.beforeDepart', { stop: n }) : tr('trips.err.beforeStop', { stop: n, prev: prevStop }));
    }
    if (isValidLocal(s.depart) && isValidLocal(t.returnHome) && s.depart > t.returnHome) add(f('depart'), tr('trips.err.afterReturn', { stop: n }));
    if (isValidLocal(s.depart)) { prev = s.depart; prevStop = n; }
  });
  return e;
}

/** Validation messages only (see tripErrors). */
export function validateTrip(t: TripDraft): string[] {
  return tripErrors(t).map(e => e.msg);
}

export type TripBucket = 'nu' | 'gepland' | 'voorbij';

/** Current / upcoming / past, by phase first and dates second. */
export function bucketOf(t: Trip, now: number): TripBucket {
  const k = t.phase?.kind ?? 'voorbereiding';
  if (k === 'onderweg' || k === 'op-stop') return 'nu';
  const tz = tripTimezone(t);
  const end = isValidLocal(t.returnHome) ? localToUtc(t.returnHome, tz) : Infinity;
  const start = isValidLocal(t.depart) ? localToUtc(t.depart, tz) : Infinity;
  if (k === 'thuis') return now < end + 3 * 86_400_000 ? 'nu' : 'voorbij';
  if (now > end) return 'voorbij';
  if (now >= start) return 'nu';
  return 'gepland';
}

/** Next phase for the main button + the event it produces. */
export interface PhaseStep { label: string; phase: TripPhase; event: { stopId: string; kind: 'enter' | 'exit' } }

export function nextPhaseStep(t: Trip): PhaseStep | null {
  const stops = t.stops ?? [];
  const phase = t.phase ?? { kind: 'voorbereiding' };
  switch (phase.kind) {
    case 'voorbereiding':
      return { label: tr('phase.go'), phase: { kind: 'onderweg', nextStopId: stops[0]?.id ?? null }, event: { stopId: 'home', kind: 'exit' } };
    case 'onderweg': {
      const s = stops.find(x => x.id === phase.nextStopId);
      if (s) return { label: s.name ? tr('phase.arrivedAt', { name: s.name }) : tr('phase.arrivedAtStop'), phase: { kind: 'op-stop', stopId: s.id }, event: { stopId: s.id, kind: 'enter' } };
      return { label: tr('phase.home'), phase: { kind: 'thuis' }, event: { stopId: 'home', kind: 'enter' } };
    }
    case 'op-stop': {
      const i = stops.findIndex(x => x.id === phase.stopId);
      return { label: tr('phase.goAgain'), phase: { kind: 'onderweg', nextStopId: stops[i + 1]?.id ?? null }, event: { stopId: phase.stopId, kind: 'exit' } };
    }
    case 'thuis':
      return null;
  }
}

export function phaseLabel(t: Trip): string {
  const p = t.phase ?? { kind: 'voorbereiding' };
  switch (p.kind) {
    case 'voorbereiding': return tr('phase.prep');
    case 'onderweg': {
      const s = t.stops?.find(x => x.id === p.nextStopId);
      return s ? tr('phase.onTheWayTo', { name: s.name }) : tr('phase.onTheWayHome');
    }
    case 'op-stop': {
      const name = t.stops?.find(x => x.id === p.stopId)?.name;
      return name ? tr('phase.at', { name }) : tr('phase.atStop');
    }
    case 'thuis': return tr('phase.backHome');
  }
}

/** All phases a user can pick manually (correction sheet). */
export function allPhases(t: Trip): { label: string; phase: TripPhase }[] {
  const out: { label: string; phase: TripPhase }[] = [{ label: tr('phase.prep'), phase: { kind: 'voorbereiding' } }];
  (t.stops ?? []).forEach(s => {
    out.push({ label: tr('phase.onTheWayTo', { name: s.name }), phase: { kind: 'onderweg', nextStopId: s.id } });
    out.push({ label: tr('phase.at', { name: s.name }), phase: { kind: 'op-stop', stopId: s.id } });
  });
  out.push({ label: tr('phase.onTheWayHome'), phase: { kind: 'onderweg', nextStopId: null } });
  out.push({ label: tr('phase.backHome'), phase: { kind: 'thuis' } });
  return out;
}

/**
 * Is the trip under way ("Pech onderweg?" card)? By phase first (onderweg / op-stop yes, thuis no);
 * during preparation by the clock: between departure and return.
 */
export function isUnderway(t: Trip, now: number): boolean {
  const k = t.phase?.kind ?? 'voorbereiding';
  if (k === 'onderweg' || k === 'op-stop') return true;
  if (k === 'thuis' || !isValidLocal(t.depart) || !isValidLocal(t.returnHome)) return false;
  const tz = tripTimezone(t);
  return now >= localToUtc(t.depart, tz) && now <= localToUtc(t.returnHome, tz);
}

export const samePhase =(a: TripPhase, b: TripPhase) => JSON.stringify(a) === JSON.stringify(b);

export function defaultSeason(month: number): Season {
  if (month >= 11 || month <= 3) return 'winter';
  if (month >= 6 && month <= 8) return 'zomer';
  return 'tussen';
}

export const SEASON_IDS: Season[] = ['winter', 'tussen', 'zomer'];
export const seasonLabel = (s: Season) => tr(s === 'winter' ? 'season.winter' : s === 'zomer' ? 'season.summer' : 'season.between');

export function newStopId(existing: Stop[]): string {
  let i = existing.length + 1;
  while (existing.some(s => s.id === `s${i}`)) i++;
  return `s${i}`;
}

/** Remove undefined values recursively (Firestore rejects them). */
export function clean<T>(v: T): T {
  if (Array.isArray(v)) return v.map(clean) as T;
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = clean(x);
    return out as T;
  }
  return v;
}

export interface PersonLite { uid: string; name: string; profiles: string[] }

export function assigneeName(a: Assignee, profiles: Profile[], members: PersonLite[]): string {
  if (a.type === 'member') return members.find(m => m.uid === a.uid)?.name ?? tr('common.someone');
  return profiles.find(p => p.id === a.id)?.name ?? a.id;
}

export type Filter = 'mine' | 'profiles' | 'all';

/** Filters: "Mijn taken" ⊂ "Mijn profielen" ⊂ "Alles". 'iedereen' counts as everyone's profile. */
export function visibleFor(filter: Filter, a: Assignee, claimedBy: string | null | undefined, me: { uid: string; profiles: string[] }): boolean {
  if (filter === 'all') return true;
  const personal = (a.type === 'member' && a.uid === me.uid) || claimedBy === me.uid;
  if (filter === 'mine') return personal;
  if (personal) return true;
  if (a.type === 'profile' && !claimedBy) return a.id === 'iedereen' || me.profiles.includes(a.id);
  return false;
}

/** "do 4 jan 07:00" in the trip's timezone. */
export function fmtWhen(utc: number, tz: string, withTime = true): string {
  return new Intl.DateTimeFormat(getLocale(), {
    timeZone: tz, weekday: 'short', day: 'numeric', month: 'short',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(utc);
}

/** "4 jan" for a LocalDateTime (no zone conversion needed). */
export function fmtLocalDate(ldt: string): string {
  if (!isValidLocal(ldt)) return '?';
  const [y, m, d] = ldt.slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat(getLocale(), { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(Date.UTC(y, m - 1, d));
}
