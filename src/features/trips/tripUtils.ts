/** Pure helpers for the trips screens (validation, grouping, phase transitions, formatting). */
import type { Assignee, Profile, Season, Stop, Trip, TripPhase } from '../../model/types';
import { isValidLocal, localToUtc, tripTimezone } from '../../engine';

export type TripDraft = Omit<Trip, 'id' | 'created' | 'createdBy' | 'phase' | 'assignments'>;

/** Validation errors in Dutch; empty = valid. Stops must be chronological within the trip. */
export function validateTrip(t: TripDraft): string[] {
  const e: string[] = [];
  if (!t.name.trim()) e.push('Geef de trip een naam.');
  if (!isValidLocal(t.depart)) e.push('Vul de vertrekdatum en -tijd in.');
  if (!isValidLocal(t.returnHome)) e.push('Vul de terugkomstdatum en -tijd in.');
  if (isValidLocal(t.depart) && isValidLocal(t.returnHome) && t.returnHome <= t.depart) e.push('Terugkomst moet na vertrek liggen.');
  if (t.people.adults < 1) e.push('Minstens één volwassene.');
  let prev = isValidLocal(t.depart) ? t.depart : '';
  let prevName = 'het vertrek';
  t.stops.forEach((s, i) => {
    const n = s.name.trim() || `stop ${i + 1}`;
    if (!s.name.trim()) e.push(`Stop ${i + 1}: geef een naam.`);
    if (!isValidLocal(s.arrive)) e.push(`${n}: vul de aankomst in.`);
    if (!isValidLocal(s.depart)) e.push(`${n}: vul het vertrek in.`);
    if (isValidLocal(s.arrive) && isValidLocal(s.depart) && s.depart <= s.arrive) e.push(`${n}: vertrek moet na aankomst liggen.`);
    if (isValidLocal(s.arrive) && prev && s.arrive < prev) e.push(`${n}: aankomst ligt vóór ${prevName}.`);
    if (isValidLocal(s.depart) && isValidLocal(t.returnHome) && s.depart > t.returnHome) e.push(`${n}: vertrek ligt na de terugkomst.`);
    if (isValidLocal(s.depart)) { prev = s.depart; prevName = `het vertrek bij ${n}`; }
  });
  return e;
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
      return { label: 'We vertrekken', phase: { kind: 'onderweg', nextStopId: stops[0]?.id ?? null }, event: { stopId: 'home', kind: 'exit' } };
    case 'onderweg': {
      const s = stops.find(x => x.id === phase.nextStopId);
      if (s) return { label: `Aangekomen bij ${s.name || 'de stop'}`, phase: { kind: 'op-stop', stopId: s.id }, event: { stopId: s.id, kind: 'enter' } };
      return { label: 'Thuis', phase: { kind: 'thuis' }, event: { stopId: 'home', kind: 'enter' } };
    }
    case 'op-stop': {
      const i = stops.findIndex(x => x.id === phase.stopId);
      return { label: 'We vertrekken weer', phase: { kind: 'onderweg', nextStopId: stops[i + 1]?.id ?? null }, event: { stopId: phase.stopId, kind: 'exit' } };
    }
    case 'thuis':
      return null;
  }
}

export function phaseLabel(t: Trip): string {
  const p = t.phase ?? { kind: 'voorbereiding' };
  switch (p.kind) {
    case 'voorbereiding': return 'Voorbereiding';
    case 'onderweg': {
      const s = t.stops?.find(x => x.id === p.nextStopId);
      return s ? `Onderweg naar ${s.name}` : 'Onderweg naar huis';
    }
    case 'op-stop': return `Op ${t.stops?.find(x => x.id === p.stopId)?.name ?? 'stop'}`;
    case 'thuis': return 'Terug thuis';
  }
}

/** All phases a user can pick manually (correction sheet). */
export function allPhases(t: Trip): { label: string; phase: TripPhase }[] {
  const out: { label: string; phase: TripPhase }[] = [{ label: 'Voorbereiding', phase: { kind: 'voorbereiding' } }];
  (t.stops ?? []).forEach(s => {
    out.push({ label: `Onderweg naar ${s.name}`, phase: { kind: 'onderweg', nextStopId: s.id } });
    out.push({ label: `Op ${s.name}`, phase: { kind: 'op-stop', stopId: s.id } });
  });
  out.push({ label: 'Onderweg naar huis', phase: { kind: 'onderweg', nextStopId: null } });
  out.push({ label: 'Terug thuis', phase: { kind: 'thuis' } });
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

export const SEASONS: { id: Season; label: string }[] = [
  { id: 'winter', label: 'Winter' }, { id: 'tussen', label: 'Voor-/najaar' }, { id: 'zomer', label: 'Zomer' },
];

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
  if (a.type === 'member') return members.find(m => m.uid === a.uid)?.name ?? 'Iemand';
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
  return new Intl.DateTimeFormat('nl-NL', {
    timeZone: tz, weekday: 'short', day: 'numeric', month: 'short',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(utc);
}

/** "4 jan" for a LocalDateTime (no zone conversion needed). */
export function fmtLocalDate(ldt: string): string {
  if (!isValidLocal(ldt)) return '?';
  const [y, m, d] = ldt.slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat('nl-NL', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(Date.UTC(y, m - 1, d));
}
