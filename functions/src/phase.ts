/** Trip phase from location events (DESIGN §5.4, §8.2). Pure. */
import type { MomentRef, Trip, TripEvent, TripPhase } from '../../src/model/types';
import { localDate, previousDate } from './time';

export function samePhase(a: TripPhase, b: TripPhase): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The phase after an event, or null when the event changes nothing.
 * - enter stop X → op-stop X; exit stop X → onderweg to the next stop (or home);
 * - exit home on the departure day (or the evening before) while preparing → onderweg to the first stop;
 * - enter home after departure → thuis.
 */
export function phaseAfterEvent(trip: Pick<Trip, 'stops' | 'phase' | 'depart' | 'timezone'>, ev: Pick<TripEvent, 'stopId' | 'kind' | 'at'>): TripPhase | null {
  const cur = trip.phase ?? { kind: 'voorbereiding' };
  let next: TripPhase | null = null;
  if (ev.stopId === 'home') {
    if (ev.kind === 'exit' && cur.kind === 'voorbereiding') {
      const departDate = trip.depart.slice(0, 10);
      const day = localDate(ev.at, trip.timezone || 'Europe/Amsterdam');
      if (day === departDate || day === previousDate(departDate)) next = { kind: 'onderweg', nextStopId: trip.stops[0]?.id ?? null };
    } else if (ev.kind === 'enter' && (cur.kind === 'onderweg' || cur.kind === 'op-stop')) {
      next = { kind: 'thuis' };
    }
  } else {
    const idx = trip.stops.findIndex(s => s.id === ev.stopId);
    if (idx < 0 || cur.kind === 'thuis') return null;
    next = ev.kind === 'enter'
      ? { kind: 'op-stop', stopId: ev.stopId }
      : { kind: 'onderweg', nextStopId: trip.stops[idx + 1]?.id ?? null };
  }
  return next && !samePhase(cur, next) ? next : null;
}

/** The departure moment an exit belongs to: home → 'vertrek', stop → its departure list. */
export function departureMomentFor(trip: Pick<Trip, 'stops'>, ev: Pick<TripEvent, 'stopId'>): MomentRef | null {
  if (ev.stopId === 'home') return { kind: 'vertrek' };
  const stop = trip.stops.find(s => s.id === ev.stopId);
  if (!stop) return null;
  return { kind: stop.type === 'tussenstop' ? 'vertrek-tussenstop' : 'vertrek-bestemming', stopId: stop.id };
}

/** The arrival moment an enter at a stop belongs to. */
export function arrivalMomentFor(trip: Pick<Trip, 'stops'>, ev: Pick<TripEvent, 'stopId'>): MomentRef | null {
  const stop = trip.stops.find(s => s.id === ev.stopId);
  if (!stop) return null;
  return { kind: stop.type === 'tussenstop' ? 'aankomst-tussenstop' : 'aankomst-bestemming', stopId: stop.id };
}
