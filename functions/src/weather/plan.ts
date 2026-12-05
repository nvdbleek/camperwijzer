/** Which trips get weather, and which weather pushes go out (DESIGN §7.5). Pure. */
import type { Member, Trip, WeatherNotice } from '../../../src/model/types';
import { LEVEL_ORDER, weatherCodeInfo, type TripWeather, type WeatherLeg, type WeatherWarning } from '../../../src/model/weather';
import { addDays, dateOf, isValidLocal } from '../../../src/engine/time';
import type { PushData } from '../messages';
import { listText } from '../messages';
import { inQuietHours, prefsOf } from '../routing';
import { localDate, localMinutes } from '../time';

/** Fetch from this many days before departure (Open-Meteo reaches 16 days). */
export const DAYS_AHEAD = 14;
/** Open-Meteo forecasts reach 16 days. */
const FORECAST_DAYS = 15;
/** Do not refetch within this time (overlapping or retried runs). */
export const MIN_REFRESH_MS = 2 * 60 * 60 * 1000;

/** Date range to fetch for a trip, or null when it is not upcoming within DAYS_AHEAD days or under way. */
export function weatherWindow(trip: Pick<Trip, 'depart' | 'returnHome' | 'phase'>, now: number, tz: string): { start: string; end: string; today: string } | null {
  if (trip.phase?.kind === 'thuis' || !isValidLocal(trip.depart)) return null;
  const today = localDate(now, tz);
  const departDate = dateOf(trip.depart);
  const returnDate = isValidLocal(trip.returnHome) ? dateOf(trip.returnHome) : departDate;
  if (departDate > addDays(today, DAYS_AHEAD) || returnDate < today) return null;
  const start = departDate > today ? departDate : today;
  const last = addDays(today, FORECAST_DAYS);
  return { start, end: returnDate < last ? returnDate : last, today };
}

/** The run around 18:00 announces the next travel day. */
export const isEveningRun = (now: number, tz: string) => { const m = localMinutes(now, tz); return m >= 17 * 60 && m < 22 * 60; };

/** let-op/gevaar warnings of the legs on `date`, worst first. */
export function travelWarnings(w: Pick<TripWeather, 'warnings'>, date: string): WeatherWarning[] {
  return (w.warnings ?? [])
    .filter(x => x.day === date && !!x.moment && x.level !== 'info')
    .sort((a, b) => LEVEL_ORDER[b.level] - LEVEL_ORDER[a.level]);
}

/** gevaar warnings (today or later) that were not in the previous doc. Without a previous doc: none (no burst on first fetch). */
export function newDangers(prev: Pick<TripWeather, 'warnings'> | null, next: Pick<TripWeather, 'warnings'>, today: string): WeatherWarning[] {
  if (!prev) return [];
  const old = new Set((prev.warnings ?? []).filter(x => x.level === 'gevaar').map(x => x.id));
  return (next.warnings ?? []).filter(x => x.level === 'gevaar' && (x.day ?? today) >= today && !old.has(x.id));
}

/** Under way: phase says so, or today lies between departure and return. */
export function underway(trip: Pick<Trip, 'phase' | 'depart' | 'returnHome'>, today: string): boolean {
  const k = trip.phase?.kind;
  if (k === 'onderweg' || k === 'op-stop') return true;
  if (k === 'thuis' || !isValidLocal(trip.depart)) return false;
  const end = isValidLocal(trip.returnHome) ? dateOf(trip.returnHome) : dateOf(trip.depart);
  return dateOf(trip.depart) <= today && today <= end;
}

export interface WeatherAudience { uid: string; info: boolean; alarm: boolean }

/**
 * Grown-ups with notifications on, outside their quiet hours, and which weather pushes they want:
 * info = the evening forecast before a travel day (incl. "let op"), alarm = danger warnings.
 * Children get no weather pushes.
 */
export function weatherAudience(members: Member[], now: number, tz: string): WeatherAudience[] {
  return members
    .filter(m => m.role !== 'kind')
    .map(m => ({ m, p: prefsOf(m) }))
    .filter(({ p }) => p.enabled && !inQuietHours(now, tz, p.quietHours))
    .map(({ m, p }) => ({ uid: m.uid, info: !p.mutedMoments.includes('weer-info'), alarm: !p.mutedMoments.includes('weer-alarm') }))
    .filter(a => a.info || a.alarm);
}

/** Uids that want this kind of weather push (all weather pushes without a kind). */
export function weatherRecipients(members: Member[], now: number, tz: string, kind?: WeatherNotice): string[] {
  return weatherAudience(members, now, tz)
    .filter(a => !kind || (kind === 'weer-info' ? a.info : a.alarm))
    .map(a => a.uid);
}

const lcFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** "Morgen sneeuw op de route" + summary. */
export function eveningMessage(tripId: string, warnings: WeatherWarning[]): PushData {
  const top = warnings[0]!;
  const title = top.source === 'open-meteo' ? `Morgen ${lcFirst(top.title)}` : `Morgen: ${top.title}`;
  const rest = warnings.slice(1).map(w => w.title);
  return {
    title,
    body: rest.length ? `${top.detail}\nOok: ${listText(rest, 2)}` : top.detail,
    url: `/trips/${tripId}`,
    tag: `${tripId}_weer`,
    ...(top.level === 'gevaar' ? { urgent: '1' as const } : {}),
  };
}

/** "Morgen reisdag: A → B" with the forecast, when there is nothing to warn about. */
export function forecastMessage(tripId: string, legs: Pick<WeatherLeg, 'label' | 'min' | 'max' | 'snowCm' | 'code'>[]): PushData {
  const deg = (n: number | null) => (n == null ? '?' : `${Math.round(n)}°`);
  const line = (l: (typeof legs)[number]) => {
    const snow = l.snowCm != null && l.snowCm >= 0.5 ? `, ${Math.round(l.snowCm)} cm sneeuw` : '';
    return `${weatherCodeInfo(l.code).text}, ${deg(l.min)} tot ${deg(l.max)}${snow}`;
  };
  return {
    title: `Morgen reisdag: ${legs.map(l => l.label).join(', ')}`,
    body: `${legs.map(line).join('. ')}. Geen weerswaarschuwingen.`,
    url: `/trips/${tripId}`,
    tag: `${tripId}_weer`,
  };
}

/** The evening push for one person: the warnings they want, else (info on) the plain forecast, else nothing. */
export function eveningFor(a: WeatherAudience, tripId: string, warnings: WeatherWarning[], legs: WeatherLeg[]): PushData | null {
  const wanted = warnings.filter(w => (w.level === 'gevaar' ? a.alarm : a.info));
  if (wanted.length) return eveningMessage(tripId, wanted);
  return a.info && legs.length ? forecastMessage(tripId, legs) : null;
}

/** A new danger warning while under way. */
export function dangerMessage(tripId: string, w: WeatherWarning, today: string): PushData {
  const when = !w.day || w.day === today ? 'Vandaag' : w.day === addDays(today, 1) ? 'Morgen' : `Op ${w.day.slice(8)}-${w.day.slice(5, 7)}`;
  return {
    title: `Waarschuwing: ${w.title}`,
    body: `${when} · ${w.detail}`,
    url: `/trips/${tripId}`,
    tag: `${tripId}_weer_gevaar`,
    urgent: '1',
  };
}
