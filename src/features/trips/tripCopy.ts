/**
 * "Trip kopiëren": a new trip from an earlier one (pure, no Firebase; writes in copyData.ts).
 *
 * Copied: vehicle, countries, season/ski, people, timezone, stops (names, types, places, locations, site facts,
 * heating) with new stop ids, the trip's own items (re-mapped to the new stop ids), optionally the shopping list
 * (unticked, unclaimed) and assignments to members/profiles that still exist.
 * Dates: all LocalDateTimes move by the same number of calendar days as the departure, so local times stay
 * (wall-clock strings, no zone arithmetic: DST cannot shift them).
 * Not copied: ticks/claims (checks), phase (new trip starts in 'voorbereiding'), weather, gas state,
 * events and notification logs. The group's recurring tasks need no copy: they join every trip.
 */
import type { Assignee, CustomItem, LocalDateTime, Stop, Trip } from '../../model/types';
import type { ShoppingItem } from '../../model/shopping';
import { addDays, isValidLocal } from '../../engine/time';
import { parseMomentKey, momentKey } from '../../engine/keys';

export interface CopyOptions {
  /** New departure date "YYYY-MM-DD" (the departure time stays). */
  departDate: string;
  name: string;
  /** Copy the shopping list (unticked, without claims). */
  shopping: boolean;
  /** Copy assignments ("Wie doet het?") that refer to a current member or profile. */
  assignments: boolean;
}

export interface CopySource {
  trip: Trip;
  custom: CustomItem[];
  shopping: ShoppingItem[];
  /** Current members and profiles: assignments to anyone else are dropped. */
  memberUids: string[];
  profileIds: string[];
}

export interface TripCopy {
  trip: Trip;
  custom: CustomItem[];
  shopping: ShoppingItem[];
}

const DAY = 86_400_000;

/** Whole calendar days from date `a` to date `b` ("YYYY-MM-DD"). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
}

/** Moves a LocalDateTime (or a date) by `days` calendar days, keeping the time; invalid values stay. */
export function shiftLocal(ldt: LocalDateTime, days: number): LocalDateTime {
  if (!days || !/^\d{4}-\d{2}-\d{2}/.test(ldt ?? '')) return ldt;
  return addDays(ldt.slice(0, 10), days) + ldt.slice(10);
}

/** Days the copy moves by: from the old departure date to `departDate` (0 when the old one is unknown). */
export function copyOffset(trip: Trip, departDate: string): number {
  return isValidLocal(trip.depart) && /^\d{4}-\d{2}-\d{2}$/.test(departDate) ? daysBetween(trip.depart.slice(0, 10), departDate) : 0;
}

/** "Wintersport 2026" → "Wintersport 2027" when the year of the old departure is in the name. */
export function copyName(trip: Trip, departDate: string): string {
  const name = (trip.name ?? '').trim();
  const from = trip.depart?.slice(0, 4);
  const to = departDate.slice(0, 4);
  if (!/^\d{4}$/.test(from ?? '') || !/^\d{4}$/.test(to) || from === to) return name;
  return name.replace(new RegExp(`\\b${from}\\b`, 'g'), to).slice(0, 80);
}

/**
 * Builds the new trip and its sub-documents. `newId(kind)` makes document ids ('trip', 'custom', 'shopping');
 * `by` becomes the creator of every new document (the rules require that).
 */
export function buildTripCopy(src: CopySource, opts: CopyOptions, newId: (kind: 'trip' | 'custom' | 'shopping') => string,
  by: string, now: number): TripCopy {
  const old = src.trip;
  const days = copyOffset(old, opts.departDate);
  const shift = (v: LocalDateTime) => shiftLocal(v, days);

  // New stop ids in route order: s1, s2, …
  const stopMap = new Map<string, string>();
  const stops: Stop[] = (old.stops ?? []).map((s, i) => {
    const id = `s${i + 1}`;
    stopMap.set(s.id, id);
    return { ...(JSON.parse(JSON.stringify(s)) as Stop), id, arrive: shift(s.arrive), depart: shift(s.depart) };
  });

  // Own items: new ids; an item bound to a stop follows it (a stop that no longer exists drops the item).
  const customMap = new Map<string, string>();
  const custom: CustomItem[] = [];
  for (const c of src.custom) {
    if (c.stopId && !stopMap.has(c.stopId)) continue;
    const id = newId('custom');
    customMap.set(c.id, id);
    custom.push({
      id, moment: c.moment, text: c.text, profile: c.profile || 'iedereen',
      ...(c.pairText ? { pairText: c.pairText } : {}),
      ...(c.stopId ? { stopId: stopMap.get(c.stopId)! } : {}),
      created: now, createdBy: by,
    });
  }

  const assignments: Record<string, Assignee> = {};
  if (opts.assignments) {
    for (const [key, a] of Object.entries(old.assignments ?? {})) {
      const ok = a?.type === 'member' ? src.memberUids.includes(a.uid) : a?.type === 'profile' && src.profileIds.includes(a.id);
      if (!ok) continue;
      const k = remapItemOrCheckKey(key, stopMap, customMap, days);
      if (k) assignments[k] = a.type === 'member' ? { type: 'member', uid: a.uid } : { type: 'profile', id: a.id };
    }
  }

  const shopping: ShoppingItem[] = !opts.shopping ? [] : src.shopping
    .filter(i => (i.text ?? '').trim())
    .map(i => ({
      id: newId('shopping'), text: i.text,
      ...(i.qty ? { qty: i.qty } : {}),
      ...(i.category ? { category: i.category } : {}),
      ...(i.stopId && stopMap.has(i.stopId) ? { stopId: stopMap.get(i.stopId)! } : {}),
      done: false, createdBy: by, created: now,
    }));

  // Other trip fields (also ones added later, e.g. the load) are copied as they are; the state of the old trip is not.
  const trip: Trip = {
    ...(JSON.parse(JSON.stringify(old)) as Trip),
    id: newId('trip'),
    name: (opts.name.trim() || old.name || '').slice(0, 80),
    vehicleId: old.vehicleId ?? null,
    ski: !!old.ski,
    countries: [...(old.countries ?? [])],
    people: { adults: old.people?.adults ?? 2, children: old.people?.children ?? 0 },
    depart: shift(old.depart),
    returnHome: shift(old.returnHome),
    stops,
    phase: { kind: 'voorbereiding' },
    assignments,
    created: now,
    createdBy: by,
  };
  delete trip.gas;
  return { trip, custom, shopping };
}

/**
 * An assignment key is an item key ("vignet-at", "eigen-<id>", "eigen-<id>-terug") or a check id
 * ("<momentKey>:<itemKey>"). Own item ids and stop ids are re-mapped, daily dates shifted. null = drop.
 */
export function remapItemOrCheckKey(key: string, stops: Map<string, string>, custom: Map<string, string>, days: number): string | null {
  const colon = key.indexOf(':');
  const itemKey = colon < 0 ? key : key.slice(colon + 1);
  const m = /^eigen-(.+?)(-terug)?$/.exec(itemKey);
  // Keys of the group's recurring tasks (same id in every trip) stay; old trip items follow their new id.
  const newItem = m && custom.has(m[1]) ? `eigen-${custom.get(m[1])}${m[2] ?? ''}` : itemKey;
  if (colon < 0) return newItem;
  const ref = parseMomentKey(key.slice(0, colon));
  if (ref.stopId) {
    const s = stops.get(ref.stopId);
    if (!s) return null;
    ref.stopId = s;
  }
  if (ref.date) ref.date = shiftLocal(ref.date, days);
  return `${momentKey(ref)}:${newItem}`;
}
