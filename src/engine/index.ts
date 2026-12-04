/**
 * Checklist & schedule engine (DESIGN §6, §7). Pure functions, no browser/Firebase imports:
 * used by the web app AND the Cloud Functions. Implemented in src/engine/*.ts with tests.
 */
import type { ContentItem, CustomItem, Group, ListItem, MomentKind, MomentRef, ScheduledMoment, Trip, Vehicle } from '../model/types';

/** Stable key for a concrete moment: "vertrek", "aankomst-bestemming@s2", "dagelijks@s2@2026-12-21". */
export function momentKey(ref: MomentRef): string {
  return [ref.kind, ref.stopId, ref.date].filter(Boolean).join('@');
}

export function parseMomentKey(key: string): MomentRef {
  const [kind, stopId, date] = key.split('@');
  return { kind: kind as MomentKind, ...(stopId ? { stopId } : {}), ...(date ? { date } : {}) };
}

/** Check document id for an item at a moment. */
export function checkId(ref: MomentRef, itemKey: string): string {
  return `${momentKey(ref)}:${itemKey}`;
}

export interface EngineInput {
  trip: Trip;
  vehicle: Vehicle | null;
  content: ContentItem[];
  custom: CustomItem[];
  /** checkId → done, used for mandatory pairs. */
  done: Record<string, boolean>;
}

export interface EngineApi {
  /** All concrete moments of a trip in chronological order. */
  momentsOf(trip: Trip): MomentRef[];
  /** The checklist for one concrete moment. */
  listFor(ref: MomentRef, input: EngineInput): ListItem[];
  /** When each moment is due (UTC). */
  schedule(trip: Trip, group: Pick<Group, 'timezone'>): ScheduledMoment[];
  /** The moment the trip is in now (or next), given phase and clock. */
  currentMoment(trip: Trip, now: number): MomentRef | null;
}
