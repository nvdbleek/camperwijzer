/**
 * Which points to ask the weather for (DESIGN §7.5). Pure.
 *
 * Privacy: the home location is used ONLY locally (to place points on the legs from/to home and to
 * filter road messages). It is never part of `points` that go to external services: points on a
 * leg touching home must be at least HOME_MARGIN_KM away from it, and stop coordinates are rounded.
 */
import type { GeoPoint, Stop, Trip } from '../../../src/model/types';
import { momentKey } from '../../../src/engine/index';
import { addDays, dateOf, isValidLocal } from '../../../src/engine/time';
import type { TrLang } from '../i18n';
import { inAllLangs } from './texts';

export const HOME_MARGIN_KM = 30;
const R_KM = 6371;

export interface LatLng { lat: number; lng: number }

export function distanceKm(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Point at fraction f (0..1) on the straight line a→b (fine for a few hundred km). */
export function interpolate(a: LatLng, b: LatLng, f: number): LatLng {
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
}

/** ~1 km precision: enough for weather, avoids sending exact positions. */
export const roundLatLng = (p: LatLng): LatLng => ({ lat: Math.round(p.lat * 100) / 100, lng: Math.round(p.lng * 100) / 100 });

/** Number of intermediate points on a leg: 1–3 by length. */
export function intermediateCount(km: number): number {
  if (km < 60) return 0;
  if (km < 150) return 1;
  if (km < 400) return 2;
  return 3;
}

/** Shortest distance (km) from p to the segment a–b, on a local flat projection. */
export function distanceToSegmentKm(p: LatLng, a: LatLng, b: LatLng): number {
  const k = Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  const ax = a.lng * k, ay = a.lat, bx = b.lng * k, by = b.lat, px = p.lng * k, py = p.lat;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return distanceKm(p, { lat: ay + t * dy, lng: (ax + t * dx) / k });
}

export interface RoutePoint extends LatLng {
  id: string;
  kind: 'stop' | 'onderweg';
  label: string;
  /** `label` in the other languages (for warning texts); falls back to `label`. Never sent out. */
  labelTr?: Record<TrLang, string>;
  stopId?: string;
  country?: string;
  /** Dates this point is relevant for. */
  dates: string[];
}

export interface RouteLeg {
  moment: string;
  date: string;
  fromStopId: string | null;
  toStopId: string | null;
  label: string;
  /** `label` in the other languages (always set by buildRoute). */
  labelTr?: Record<TrLang, string>;
  pointIds: string[];
  /** Countries of the stops at either end (for country rules). */
  countries: string[];
  /** Full polyline incl. home, ONLY for local filtering (never sent out). */
  line: LatLng[];
}

export interface Route { points: RoutePoint[]; legs: RouteLeg[] }

const hasLoc = (s: Stop | undefined): s is Stop & { location: GeoPoint } =>
  !!s?.location && Number.isFinite(s.location.lat) && Number.isFinite(s.location.lng);

/**
 * Points and legs of a trip. Legs: home → stop1 (trip.depart), stop i → stop i+1 (stop.depart),
 * last stop → home. Stop points are relevant from arrival to departure day.
 */
export function buildRoute(trip: Pick<Trip, 'depart' | 'stops'>, home: LatLng | null): Route {
  const stops = trip.stops ?? [];
  const points = new Map<string, RoutePoint>();
  const addDates = (p: RoutePoint, dates: string[]) => { for (const d of dates) if (!p.dates.includes(d)) p.dates.push(d); };

  for (const s of stops) {
    if (!hasLoc(s) || !isValidLocal(s.arrive) || !isValidLocal(s.depart)) continue;
    const dates: string[] = [];
    for (let d = dateOf(s.arrive); d <= dateOf(s.depart); d = addDays(d, 1)) dates.push(d);
    const label = inAllLangs(T => s.name || T.stop);
    points.set(s.id, { id: s.id, kind: 'stop', label: label.nl, labelTr: label.tr, stopId: s.id, country: s.country, ...roundLatLng(s.location), dates });
  }

  const legs: RouteLeg[] = [];
  const ends: { stop: Stop | null; date: string | null; moment: string }[] = [];
  ends.push({ stop: null, date: isValidLocal(trip.depart) ? dateOf(trip.depart) : null, moment: momentKey({ kind: 'vertrek' }) });
  for (const s of stops) {
    ends.push({ stop: s, date: isValidLocal(s.depart) ? dateOf(s.depart) : null, moment: momentKey({ kind: `vertrek-${s.type}`, stopId: s.id }) });
  }
  for (let i = 0; i < ends.length; i++) {
    const from = ends[i]!;
    const to = stops[i] ?? null; // ends[i] → stops[i], or home after the last stop
    if (!from.date) continue;
    if (!from.stop && !to) continue; // no stops at all
    const a: LatLng | null = from.stop ? (hasLoc(from.stop) ? from.stop.location : null) : home;
    const b: LatLng | null = to ? (hasLoc(to) ? to.location : null) : home;
    const ids: string[] = [];
    const line: LatLng[] = [];
    if (from.stop && hasLoc(from.stop)) { ids.push(from.stop.id); addDates(points.get(from.stop.id)!, [from.date]); }
    if (a) line.push(a);
    if (a && b) {
      const km = distanceKm(a, b);
      const n = intermediateCount(km);
      for (let k = 1; k <= n; k++) {
        const p = interpolate(a, b, k / (n + 1));
        // Never near home: keep only points at least HOME_MARGIN_KM away from it.
        if (home && distanceKm(p, home) < HOME_MARGIN_KM) continue;
        const id = `leg${i + 1}-${k}`;
        const label = inAllLangs(T => T.enRoute(to ? to.name || '' : null, k, n));
        points.set(id, { id, kind: 'onderweg', label: label.nl, labelTr: label.tr, ...roundLatLng(p), dates: [from.date] });
        ids.push(id);
      }
    }
    if (b) line.push(b);
    if (to && hasLoc(to)) { ids.push(to.id); addDates(points.get(to.id)!, [from.date]); }
    const countries = [from.stop?.country, to?.country].filter((c): c is string => !!c);
    const label = inAllLangs(T => T.legLabel(from.stop ? from.stop.name || '' : null, to ? to.name || '' : null));
    legs.push({
      moment: from.moment, date: from.date, fromStopId: from.stop?.id ?? null, toStopId: to?.id ?? null,
      label: label.nl, labelTr: label.tr,
      pointIds: ids, countries, line,
    });
  }
  for (const p of points.values()) p.dates.sort();
  return { points: [...points.values()], legs };
}

/** Points as sent to external services: only rounded coordinates, nothing else. */
export const publicCoords = (points: RoutePoint[]): LatLng[] => points.map(p => roundLatLng(p));
