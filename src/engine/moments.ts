/** Concrete moments of a trip (DESIGN §6.1). */
import type { MomentKind, MomentRef, Stop, Trip } from '../model/types';
import { momentKey } from './keys';
import { datesBetween, dateOf, isValidLocal } from './time';

export const DEPARTURE_KINDS: readonly MomentKind[] = ['vertrek', 'vertrek-tussenstop', 'vertrek-bestemming'];
export const ARRIVAL_KINDS: readonly MomentKind[] = ['aankomst-tussenstop', 'aankomst-bestemming'];
export const PRE_TRIP_KINDS: readonly MomentKind[] = ['vooraf-14', 'vooraf-7', 'vooraf-2', 'inpakken', 'vertrek'];

export const isDeparture = (k: MomentKind) => DEPARTURE_KINDS.includes(k);
export const isArrival = (k: MomentKind) => ARRIVAL_KINDS.includes(k);

export function stopOf(trip: Trip, ref: MomentRef): Stop | undefined {
  return ref.stopId ? trip.stops?.find(s => s.id === ref.stopId) : undefined;
}

/** All concrete moments of a trip in chronological order. */
export function momentsOf(trip: Trip): MomentRef[] {
  const out: MomentRef[] = [
    { kind: 'vooraf-14' }, { kind: 'vooraf-7' }, { kind: 'vooraf-2' }, { kind: 'inpakken' }, { kind: 'vertrek' },
  ];
  for (const stop of trip.stops ?? []) {
    out.push({ kind: `aankomst-${stop.type}`, stopId: stop.id });
    if (stop.type === 'bestemming' && isValidLocal(stop.arrive) && isValidLocal(stop.depart)) {
      for (const date of datesBetween(dateOf(stop.arrive), dateOf(stop.depart))) {
        out.push({ kind: 'dagelijks', stopId: stop.id, date });
      }
    }
    out.push({ kind: `vertrek-${stop.type}`, stopId: stop.id });
  }
  out.push({ kind: 'thuis' });
  return out;
}

/**
 * The first departure moment strictly after `ref` (in momentsOf order). For a stop moment
 * this is the departure from that same stop; for 'vertrek' (home) it is the first stop's departure.
 */
export function nextDeparture(moments: MomentRef[], ref: MomentRef): MomentRef | null {
  const key = momentKey(ref);
  const i = moments.findIndex(m => momentKey(m) === key);
  if (i < 0) return null;
  return moments.slice(i + 1).find(m => isDeparture(m.kind)) ?? null;
}
