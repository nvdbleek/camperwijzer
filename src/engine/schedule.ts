/** When moments are due (DESIGN §6.1, §7.3) and which moment the trip is in now. */
import type { Group, MomentRef, ScheduledMoment, Trip } from '../model/types';
import { momentKey } from './keys';
import { momentsOf, PRE_TRIP_KINDS, stopOf } from './moments';
import { addDays, at, dateOf, DEFAULT_TZ, HOUR, isValidLocal, localToUtc, MINUTE } from './time';

export const EVENING = '19:00';
export const HOME_MORNING = '10:00';

/** Timezone used for a trip's LocalDateTimes. */
export function tripTimezone(trip: Pick<Trip, 'timezone'>, group?: Pick<Group, 'timezone'> | null): string {
  return trip.timezone || group?.timezone || DEFAULT_TZ;
}

/** Due time + reminder time of one moment, or null when the trip lacks the dates for it. */
export function scheduleMoment(trip: Trip, ref: MomentRef, tz: string): ScheduledMoment | null {
  const utc = (ldt: string) => localToUtc(ldt, tz);
  const plain = (t: number): ScheduledMoment => ({ ref, at: t, remindAt: t + HOUR });
  const departure = (departUtc: number, lead: number): ScheduledMoment =>
    ({ ref, at: departUtc - lead, remindAt: departUtc - 30 * MINUTE });

  const hasDepart = isValidLocal(trip.depart);
  const departDate = hasDepart ? dateOf(trip.depart) : '';
  switch (ref.kind) {
    case 'vooraf-14': case 'vooraf-7': case 'vooraf-2': {
      if (!hasDepart) return null;
      const n = Number(ref.kind.split('-')[1]);
      return plain(utc(at(addDays(departDate, -n), EVENING)));
    }
    case 'inpakken':
      return hasDepart ? plain(utc(at(addDays(departDate, -1), EVENING))) : null;
    case 'vertrek':
      return hasDepart ? departure(utc(trip.depart), 2 * HOUR) : null;
    case 'thuis':
      return isValidLocal(trip.returnHome) ? plain(utc(at(addDays(dateOf(trip.returnHome), 1), HOME_MORNING))) : null;
    case 'dagelijks':
      return ref.date ? plain(utc(at(ref.date, EVENING))) : null;
    case 'aankomst-tussenstop': case 'aankomst-bestemming': {
      const stop = stopOf(trip, ref);
      return stop && isValidLocal(stop.arrive) ? plain(utc(stop.arrive)) : null;
    }
    case 'vertrek-tussenstop': case 'vertrek-bestemming': {
      const stop = stopOf(trip, ref);
      if (!stop || !isValidLocal(stop.depart)) return null;
      return departure(utc(stop.depart), ref.kind === 'vertrek-tussenstop' ? 30 * MINUTE : 2 * HOUR);
    }
  }
  return null;
}

/** When each moment is due (UTC), in momentsOf order. Moments without usable dates are left out. */
export function schedule(trip: Trip, group: Pick<Group, 'timezone'> | null): ScheduledMoment[] {
  const tz = tripTimezone(trip, group);
  return momentsOf(trip).map(ref => scheduleMoment(trip, ref, tz)).filter((s): s is ScheduledMoment => !!s);
}

/** Latest scheduled ≤ now among candidates, else the first upcoming, else the first candidate. */
function pick(sched: ScheduledMoment[], now: number): MomentRef | null {
  if (!sched.length) return null;
  let past: ScheduledMoment | null = null;
  for (const s of sched) if (s.at <= now && (!past || s.at >= past.at)) past = s;
  return (past ?? sched[0]).ref;
}

/**
 * The moment the trip is in now (or next). The phase wins over the clock:
 * - voorbereiding → latest due pre-trip moment (vooraf…vertrek), else the first one;
 * - onderweg → arrival at the next stop (or 'thuis' if none);
 * - op-stop → latest due moment of that stop (arrival, daily, departure), else its arrival;
 * - thuis → 'thuis'.
 * Unknown/inconsistent phase → latest scheduled ≤ now, else the next one.
 */
export function currentMoment(trip: Trip, now: number): MomentRef | null {
  const sched = schedule(trip, null);
  const phase = trip.phase ?? { kind: 'voorbereiding' };
  switch (phase.kind) {
    case 'voorbereiding':
      return pick(sched.filter(s => PRE_TRIP_KINDS.includes(s.ref.kind)), now) ?? { kind: 'vertrek' };
    case 'onderweg': {
      const next = phase.nextStopId ? trip.stops?.find(s => s.id === phase.nextStopId) : undefined;
      if (next) return { kind: `aankomst-${next.type}`, stopId: next.id };
      if (!phase.nextStopId) return { kind: 'thuis' };
      break;
    }
    case 'op-stop': {
      const stop = trip.stops?.find(s => s.id === phase.stopId);
      if (stop) {
        return pick(sched.filter(s => s.ref.stopId === stop.id), now) ?? { kind: `aankomst-${stop.type}`, stopId: stop.id };
      }
      break;
    }
    case 'thuis':
      return { kind: 'thuis' };
  }
  const all = momentsOf(trip);
  return pick(sched, now) ?? all[0] ?? null;
}

/** Map momentKey → ScheduledMoment for quick lookups. */
export function scheduleByKey(sched: ScheduledMoment[]): Map<string, ScheduledMoment> {
  return new Map(sched.map(s => [momentKey(s.ref), s]));
}
