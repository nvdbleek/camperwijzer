/**
 * Official German motorway API (Autobahn GmbH, https://verkehr.autobahn.de/o/autobahn/): free, no key.
 * Per motorway: warnings (incidents, damage) and closures. There is no geographic query, so we ask
 * a fixed list of long-distance motorways and keep the messages within CORRIDOR_KM of the legs'
 * straight line (incl. home, which never leaves this function). Only around German travel days.
 */
import type { WeatherWarning } from '../../../src/model/weather';
import { distanceToSegmentKm, type LatLng, type RouteLeg } from './route';
import type { Fetch } from './openmeteo';
import { inAllLangs } from './texts';

const BASE = 'https://verkehr.autobahn.de/o/autobahn';
/** North–south and east–west trunk motorways (covers NL/BE → South Germany → AT). */
export const ROADS = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A31', 'A40', 'A44', 'A45', 'A57', 'A61', 'A63', 'A65', 'A67', 'A81', 'A93', 'A95', 'A96'];
const SERVICES = ['warning', 'closure'] as const;
export const CORRIDOR_KM = 20;
const MAX_PER_LEG = 8;

/** Rough box around Germany: decides whether a leg is worth asking about. */
const inGermanyBox = (p: LatLng) => p.lat >= 47.25 && p.lat <= 55.1 && p.lng >= 5.85 && p.lng <= 15.05;

export function touchesGermany(leg: Pick<RouteLeg, 'countries' | 'line'>): boolean {
  if (leg.countries.includes('DE')) return true;
  const [a, b] = [leg.line[0], leg.line[leg.line.length - 1]];
  if (!a || !b) return false;
  for (let f = 0; f <= 1; f += 0.1) if (inGermanyBox({ lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f })) return true;
  return false;
}

export interface RoadItem {
  identifier?: string;
  title?: string;
  subtitle?: string;
  display_type?: string;
  isBlocked?: string | boolean;
  future?: boolean;
  coordinate?: { lat?: number | string; long?: number | string };
  description?: string[];
}

export function distanceToLine(p: LatLng, line: LatLng[]): number {
  if (line.length === 1) return distanceToSegmentKm(p, line[0]!, line[0]!);
  let d = Infinity;
  for (let i = 0; i + 1 < line.length; i++) d = Math.min(d, distanceToSegmentKm(p, line[i]!, line[i + 1]!));
  return d;
}

const safeId = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);

/** Road items near one leg → warnings (closures: let-op, other messages: info), nearest first. */
export function roadWarnings(items: RoadItem[], leg: Pick<RouteLeg, 'line' | 'moment' | 'date' | 'toStopId'>): WeatherWarning[] {
  const near: { item: RoadItem; d: number }[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const lat = Number(item.coordinate?.lat), lng = Number(item.coordinate?.long);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || leg.line.length === 0) continue;
    // Closed ramps are noise for a through journey; one roadworks project has many of them.
    if (item.display_type === 'CLOSURE_ENTRY_EXIT') continue;
    const key = (item.title ?? '').trim() || item.identifier || `${lat}${lng}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const d = distanceToLine({ lat, lng }, leg.line);
    if (d <= CORRIDOR_KM) near.push({ item, d });
  }
  near.sort((a, b) => a.d - b.d);
  return near.slice(0, MAX_PER_LEG).map(({ item }) => {
    const closure = (item.display_type ?? '').startsWith('CLOSURE');
    const blocked = item.isBlocked === true || item.isBlocked === 'true';
    const full = closure && item.display_type === 'CLOSURE' && !item.future;
    const raw = (item.description ?? []).map(s => s.trim()).filter(Boolean).filter(s => !/^Ereignisnummer/.test(s)).join(' · ');
    // The German road text stays as it is; only our own framing ("Afsluiting: …") is translated.
    const detail = raw.length > 280 ? `${raw.slice(0, 277)}…` : raw;
    const road = `${(item.title ?? '').trim()}${item.subtitle ? ` (${item.subtitle.trim()})` : ''}`;
    const texts = inAllLangs(X => ({
      title: `${closure ? (item.future ? X.road.plannedClosure : X.road.closure) : X.road.notice}${X.road.sep}${road}`,
      detail,
    }));
    return {
      id: `ab_${safeId(leg.moment)}_${safeId(item.identifier ?? item.title ?? 'x')}`,
      level: full || blocked ? 'let-op' : 'info',
      title: texts.nl.title,
      detail,
      day: leg.date, moment: leg.moment, stopId: leg.toStopId, source: 'autobahn', url: 'https://verkehr.autobahn.de/',
      tr: texts.tr,
    } satisfies WeatherWarning;
  });
}

/** All warning + closure items of the ROADS list (2 × ROADS.length small GETs). Failing roads are skipped. */
export async function fetchRoadItems(fetchFn: Fetch, roads = ROADS): Promise<RoadItem[]> {
  const jobs = roads.flatMap(r => SERVICES.map(async s => {
    try {
      const res = await fetchFn(`${BASE}/${r}/services/${s}`, { headers: { accept: 'application/json' } });
      if (!res.ok) return [];
      const j = await res.json() as Record<string, RoadItem[] | undefined>;
      return j[s] ?? [];
    } catch {
      return [];
    }
  }));
  return (await Promise.all(jobs)).flat();
}
