/**
 * Route restrictions (tunnels, mountain passes, low-emission zones) near a trip: src/data/restrictions.json.
 * Pure, shared with the Cloud Functions.
 *
 * We do not know the real route: only the stops (and home) and the straight lines between them. So:
 * - "stop": a stop lies inside a zone, or within STOP_KM of a tunnel/pass;
 * - "route": a straight-line leg between consecutive points passes a tunnel/pass within LEG_BUFFER_KM,
 *   or crosses a zone ("mogelijk op je route": the real road can be elsewhere);
 * - "land": no stop has a location; zones marked `fallbackCountry` then match on the trip's countries.
 * Passes only count when they are closed in the travel window or the vehicle exceeds a limit.
 */
import type { GeoPoint, Trip, Vehicle } from '../model/types';
import { routeCountries } from './list';

export type RestrictionKind = 'tunnel' | 'pass' | 'zone';

export interface RestrictionRules {
  gas?: { maxKgPerBottle?: number; maxKgTotal?: number; lpgFuelBanned?: boolean; appliancesOff?: boolean };
  maxHeightM?: number;
  maxWidthM?: number;
  maxLengthM?: number;
  maxMassKg?: number;
  /** Months (1–12) the road is normally closed. */
  closedMonths?: number[];
  /** Only vehicles with these fuels are affected (e.g. Dutch diesel zones). */
  fuel?: ('diesel' | 'benzine')[];
  minEmissionClass?: number;
  /** Foreign vehicles must register before entering. */
  registration?: boolean;
  sticker?: 'critair' | 'umweltplakette';
  toll?: boolean;
  /** Toll class changes above this height (m). */
  tollHeightStepM?: number;
  speedKmh?: number;
}

export interface RestrictionSource { url: string; checked: string; note?: string }

export interface Restriction {
  id: string;
  kind: RestrictionKind;
  countries: string[];
  name: string;
  detail: string;
  location: { lat: number; lng: number };
  /** Zone radius (km); point features have none. */
  radiusKm?: number;
  /** Without stop locations, match when the trip goes through the country (keeps country-level tasks). */
  fallbackCountry?: boolean;
  rules: RestrictionRules;
  sources: RestrictionSource[];
}

export type RestrictionWhere = 'stop' | 'route' | 'land';

export interface RestrictionMatch {
  restriction: Restriction;
  where: RestrictionWhere;
  /** Stop near or inside the restriction (where = 'stop'). */
  stopId?: string;
  /** Normally closed during (part of) the travel window. */
  closed: boolean;
  /** Vehicle limits exceeded: 'height' | 'width' | 'length' | 'mass'. */
  exceeded: ('height' | 'width' | 'length' | 'mass')[];
}

/** A tunnel or pass within this distance of a stop counts as "at the stop". */
export const STOP_KM = 10;
/** A tunnel or pass within this distance of a straight-line leg is "possibly on the route". */
export const LEG_BUFFER_KM = 30;

const R_EARTH = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Distance (km) from p to the segment a–b, in a local flat projection (fine at these scales). */
export function distanceToLegKm(p: { lat: number; lng: number }, a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const k = Math.cos(rad((a.lat + b.lat + p.lat) / 3));
  const xy = (q: { lat: number; lng: number }) => [rad(q.lng) * k * R_EARTH, rad(q.lat) * R_EARTH] as const;
  const [ax, ay] = xy(a); const [bx, by] = xy(b); const [px, py] = xy(p);
  const dx = bx - ax; const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Months (1–12) touched by the dates from..to (LocalDateTime or YYYY-MM-DD). Invalid dates → none. */
export function monthsBetween(from: string | undefined, to: string | undefined): number[] {
  const parse = (s?: string) => (s && /^\d{4}-\d{2}/.test(s) ? { y: Number(s.slice(0, 4)), m: Number(s.slice(5, 7)) } : null);
  const a = parse(from); const b = parse(to ?? from);
  if (!a || !b) return [];
  const out = new Set<number>();
  let y = a.y; let m = a.m;
  for (let i = 0; i < 24 && (y < b.y || (y === b.y && m <= b.m)); i++) {
    out.add(m);
    m++; if (m > 12) { m = 1; y++; }
  }
  if (!out.size) out.add(a.m);
  return [...out];
}

interface Waypoint { at: GeoPoint; stopId?: string; arrive?: string; depart?: string }

const hasLoc = (g?: GeoPoint | null): g is GeoPoint =>
  !!g && Number.isFinite(g.lat) && Number.isFinite(g.lng);

function exceededLimits(r: RestrictionRules, vehicle: Vehicle | null): RestrictionMatch['exceeded'] {
  if (!vehicle) return [];
  const out: RestrictionMatch['exceeded'] = [];
  const over = (v: number | undefined, max: number | undefined) => typeof v === 'number' && typeof max === 'number' && v > max;
  if (over(vehicle.heightM, r.maxHeightM)) out.push('height');
  if (over(vehicle.widthM, r.maxWidthM)) out.push('width');
  if (over(vehicle.lengthM, r.maxLengthM)) out.push('length');
  if (over(vehicle.massKg, r.maxMassKg)) out.push('mass');
  return out;
}

/**
 * Restrictions relevant to a trip, ordered by where (stop, route, land) and then the data order.
 * `home` (optional) adds the legs from and to home; it never leaves this function.
 */
export function matchRestrictions(
  trip: Trip, vehicle: Vehicle | null, data: Restriction[], home?: GeoPoint | null,
): RestrictionMatch[] {
  const stops = (trip.stops ?? []).filter(s => hasLoc(s.location));
  const points: Waypoint[] = [];
  if (hasLoc(home)) points.push({ at: home, depart: trip.depart });
  for (const s of stops) points.push({ at: s.location!, stopId: s.id, arrive: s.arrive, depart: s.depart });
  if (hasLoc(home) && stops.length) points.push({ at: home, arrive: trip.returnHome });
  const countries = routeCountries(trip);
  const out: RestrictionMatch[] = [];

  for (const r of data) {
    // Fuel filter (only when the fuel is known).
    if (r.rules.fuel?.length && vehicle?.fuel && !r.rules.fuel.includes(vehicle.fuel)) continue;
    const zone = r.kind === 'zone';
    const reach = zone ? (r.radiusKm ?? 0) : STOP_KM;
    let where: RestrictionWhere | null = null;
    let stopId: string | undefined;
    const months = new Set<number>();

    for (const p of points) {
      if (!p.stopId || distanceKm(p.at, r.location) > reach) continue;
      if (!where) { where = 'stop'; stopId = p.stopId; }
      monthsBetween(p.arrive, p.depart).forEach(m => months.add(m));
    }
    const buffer = zone ? (r.radiusKm ?? 0) : LEG_BUFFER_KM;
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i]!; const b = points[i + 1]!;
      if (distanceToLegKm(r.location, a.at, b.at) > buffer) continue;
      where ??= 'route';
      monthsBetween(a.depart ?? b.arrive, b.arrive ?? a.depart).forEach(m => months.add(m));
    }
    if (!where && !stops.length && r.fallbackCountry && r.countries.some(c => countries.includes(c))) {
      where = 'land';
      monthsBetween(trip.depart, trip.returnHome).forEach(m => months.add(m));
    }
    if (!where) continue;

    const closed = !!r.rules.closedMonths?.some(m => months.has(m));
    const exceeded = exceededLimits(r.rules, vehicle);
    // A pass only matters when it is closed then or too small for this vehicle.
    if (r.kind === 'pass' && !closed && !exceeded.length) continue;
    out.push({ restriction: r, where, ...(stopId ? { stopId } : {}), closed, exceeded });
  }
  const order: Record<RestrictionWhere, number> = { stop: 0, route: 1, land: 2 };
  return out.map((m, i) => ({ m, i })).sort((x, y) => order[x.m.where] - order[y.m.where] || x.i - y.i).map(x => x.m);
}

/** Ids of the matched restrictions (EngineInput.restrictions, for ItemCondition.restriction). */
export const restrictionIds = (matches: RestrictionMatch[]) => matches.map(m => m.restriction.id);
