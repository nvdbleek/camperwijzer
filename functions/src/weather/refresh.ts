/**
 * Scheduled weather refresh (DESIGN §7.5): for trips that leave within 14 days or are under way,
 * fetch Open-Meteo (+ Autobahn around German travel days), write groups/{g}/trips/{t}/weather/current
 * and send the weather pushes (evening before a travel day; new danger while under way).
 */
import { logger } from 'firebase-functions';
import { P } from '../../../src/model/paths';
import type { Member, TripPhase } from '../../../src/model/types';
import type { TripWeather, WeatherPoint, WeatherWarning } from '../../../src/model/weather';
import { addDays } from '../../../src/engine/time';
import { DEFAULT_TZ, lazy, runOnce, tripFromDoc, type Env } from '../notify';
import { localDate } from '../time';
import { fetchRoadItems, roadWarnings, touchesGermany, type RoadItem } from './autobahn';
import { fetchElevations, fetchForecasts, roadElevation, type Fetch } from './openmeteo';
import {
  dangerMessage, eveningFor, isEveningRun, MIN_REFRESH_MS, newDangers, travelWarnings, underway,
  weatherAudience, weatherWindow,
} from './plan';
import { buildRoute, type LatLng, type Route } from './route';
import { evaluate } from './rules';
import { perLang } from '../i18n';

const inRange = (d: string, start: string, end: string) => d >= start && d <= end;

/** Restrict a route to the fetched date range. */
export function routeInRange(route: Route, start: string, end: string): Route {
  const legs = route.legs.filter(l => inRange(l.date, start, end));
  const used = new Set(legs.flatMap(l => l.pointIds));
  const points = route.points
    .map(p => ({ ...p, dates: p.dates.filter(d => inRange(d, start, end)) }))
    .filter(p => p.dates.length > 0 && (p.kind === 'stop' || used.has(p.id)));
  return { points, legs };
}

/** Elevation per point for the forecast: stops their own, straight-line points capped (roadElevation). */
export function forecastElevations(route: Route, terrain: (number | null)[]): (number | null)[] {
  const byId = new Map(route.points.map((p, i) => [p.id, terrain[i] ?? null]));
  return route.points.map((p, i) => {
    if (p.kind === 'stop') return terrain[i] ?? null;
    const leg = route.legs.find(l => l.pointIds.includes(p.id));
    const ends = (leg?.pointIds ?? []).filter(id => route.points.find(q => q.id === id)?.kind === 'stop').map(id => byId.get(id) ?? null);
    return roadElevation(terrain[i] ?? null, ends);
  });
}

/** Builds the weather doc for one trip. Network only through fetchFn. */
export async function buildTripWeather(
  fetchFn: Fetch, trip: Parameters<typeof buildRoute>[0] & { season?: string }, home: LatLng | null,
  win: { start: string; end: string; today: string }, now: number, roads: () => Promise<RoadItem[]>,
): Promise<TripWeather> {
  const route = routeInRange(buildRoute(trip, home), win.start, win.end);
  if (route.points.length === 0) {
    return { fetchedAt: now, roadsFetchedAt: null, points: [], legs: [], warnings: [], error: 'Geen stops met locatie: voeg coördinaten toe aan de stops.' };
  }
  const terrain = await fetchElevations(fetchFn, route.points);
  const elevations = forecastElevations(route, terrain);
  const forecasts = await fetchForecasts(fetchFn, route.points, elevations, win.start, win.end);
  const { legs, warnings } = evaluate(route, forecasts, trip.season);

  let roadsFetchedAt: number | null = null;
  const soon = new Set([win.today, addDays(win.today, 1)]);
  const roadLegs = route.legs.filter(l => soon.has(l.date) && touchesGermany(l));
  if (roadLegs.length) {
    const items = await roads();
    roadsFetchedAt = now;
    for (const l of roadLegs) warnings.push(...roadWarnings(items, l));
  }

  const points: WeatherPoint[] = route.points.map(p => ({
    id: p.id, kind: p.kind, label: p.label, ...(p.stopId ? { stopId: p.stopId } : {}),
    elevation: forecasts[p.id]?.elevation ?? null,
    days: (forecasts[p.id]?.days ?? []).filter(d => p.dates.includes(d.date)),
  }));
  return { fetchedAt: now, roadsFetchedAt, points, legs, warnings, error: null };
}

export async function runWeather(env: Env, fetchFn: Fetch, now = Date.now()): Promise<void> {
  let roadCache: Promise<RoadItem[]> | null = null;
  const roads = () => (roadCache ??= fetchRoadItems(fetchFn));
  const groups = await env.db.collection('groups').get();
  for (const g of groups.docs) {
    const tz: string = g.get('timezone') || DEFAULT_TZ;
    const today = localDate(now, tz);
    const trips = await env.db.collection(P.trips(g.id)).where('returnHome', '>=', today).get();
    const home = lazy(async () => {
      const s = await env.db.doc(P.home(g.id)).get();
      const lat = Number(s.get('lat')), lng = Number(s.get('lng'));
      return s.exists && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
    });
    const members = lazy(async () => (await env.db.collection(P.members(g.id)).get()).docs
      .map(d => ({ ...(d.data() as Member), uid: (d.data() as Member).uid || d.id })));
    for (const d of trips.docs) {
      const trip = tripFromDoc(d);
      const win = weatherWindow(trip, now, trip.timezone || tz);
      if (!win) continue;
      try {
        const ref = env.db.doc(P.weather(g.id, trip.id));
        const prevSnap = await ref.get();
        const prev = prevSnap.exists ? (prevSnap.data() as TripWeather) : null;
        let doc = prev;
        let fresh = false;
        if (!prev || !(prev.fetchedAt > now - MIN_REFRESH_MS)) {
          try {
            doc = await buildTripWeather(fetchFn, trip, await home(), win, now, roads);
            await ref.set(doc);
            fresh = true;
            logger.info('Weer bijgewerkt', { groupId: g.id, tripId: trip.id, points: doc.points.length, warnings: doc.warnings.length });
          } catch (e) {
            logger.warn('Weer ophalen mislukt', { groupId: g.id, tripId: trip.id, error: String(e) });
            if (prev) await ref.update({ error: 'Weerbericht ophalen mislukt; dit is de vorige verwachting.' });
          }
        }
        if (doc) await sendWeatherPushes(env, g.id, trip, fresh ? prev : doc, doc, win.today, now, tz, members);
      } catch (e) {
        logger.error('Weer mislukt voor trip', { groupId: g.id, tripId: trip.id, error: String(e) });
      }
    }
  }
}

/** Evening-before push and new-danger pushes, each deduped by its own log doc in groups/{g}/notifications. */
export async function sendWeatherPushes(
  env: Env, groupId: string, trip: { id: string; phase: TripPhase; depart: string; returnHome: string },
  prev: TripWeather | null, doc: TripWeather, today: string, now: number, tz: string, members: () => Promise<Member[]>,
): Promise<void> {
  let announced = new Set<string>();
  if (isEveningRun(now, tz)) {
    const tomorrow = addDays(today, 1);
    const ws = travelWarnings(doc, tomorrow);
    const legs = (doc.legs ?? []).filter(l => l.date === tomorrow);
    if (ws.length || legs.length) {
      const messages = weatherAudience(await members(), now, tz)
        .map(a => ({ uid: a.uid, data: eveningFor(a, trip.id, ws, legs) }))
        .filter((m): m is { uid: string; data: NonNullable<typeof m.data> } => m.data != null);
      const sent = await runOnce(env, groupId, `${trip.id}_weer_${tomorrow}`,
        { tripId: trip.id, moment: 'weer', phase: 'weer-avond', day: tomorrow, warnings: ws.map(w => w.id) },
        { messages, deferred: [], open: ws.length });
      if (sent) announced = new Set(ws.map(w => w.id));
    }
  }
  if (!underway(trip, today)) return;
  const dangers: WeatherWarning[] = newDangers(prev, doc, today).filter(w => !announced.has(w.id));
  for (const w of dangers) {
    const msg = perLang(lang => dangerMessage(trip.id, w, today, lang));
    const to = weatherAudience(await members(), now, tz).filter(a => a.alarm);
    await runOnce(env, groupId, `${trip.id}_weer_gevaar_${w.id}`,
      { tripId: trip.id, moment: 'weer', phase: 'weer-gevaar', day: w.day, warning: w.id },
      { messages: to.map(a => ({ uid: a.uid, data: msg(a.lang) })), deferred: [], open: 1 });
  }
}
