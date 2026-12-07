/** Which trips get weather, and which weather pushes go out (DESIGN §7.5). Pure. */
import type { Member, Stop, Trip, WeatherNotice } from '../../../src/model/types';
import { isStopWarning, LEVEL_ORDER, type TripWeather, type WeatherLeg, type WeatherWarning } from '../../../src/model/weather';
import { addDays, dateOf, isValidLocal } from '../../../src/engine/time';
import type { PushData } from '../messages';
import { listText } from '../messages';
import { inQuietHours, prefsOf } from '../routing';
import { localDate, localMinutes } from '../time';
import { langOf, t, weatherCodeText, type Lang } from '../i18n';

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

/**
 * gevaar warnings (today or later) that were not in the previous doc. Without a previous doc: none (no burst on first fetch).
 * Stop warnings are left out: they go as 'weer-plek' for the night the family is there (stopNightWarnings).
 */
export function newDangers(prev: Pick<TripWeather, 'warnings'> | null, next: Pick<TripWeather, 'warnings'>, today: string): WeatherWarning[] {
  if (!prev) return [];
  const old = new Set((prev.warnings ?? []).filter(x => x.level === 'gevaar').map(x => x.id));
  return (next.warnings ?? []).filter(x => x.level === 'gevaar' && !isStopWarning(x) && (x.day ?? today) >= today && !old.has(x.id));
}

/** Under way: phase says so, or today lies between departure and return. */
export function underway(trip: Pick<Trip, 'phase' | 'depart' | 'returnHome'>, today: string): boolean {
  const k = trip.phase?.kind;
  if (k === 'onderweg' || k === 'op-stop') return true;
  if (k === 'thuis' || !isValidLocal(trip.depart)) return false;
  const end = isValidLocal(trip.returnHome) ? dateOf(trip.returnHome) : dateOf(trip.depart);
  return dateOf(trip.depart) <= today && today <= end;
}

export interface WeatherAudience { uid: string; info: boolean; alarm: boolean; plek: boolean; lang: Lang }

/**
 * Grown-ups with notifications on, outside their quiet hours, and which weather pushes they want:
 * info = the evening forecast before a travel day (incl. "let op"), alarm = danger warnings on the route,
 * plek = wind/frost/snow at tonight's stop. Children get no weather pushes.
 * @param ignoreQuiet also members in their quiet hours (gevaar at the stop: storm or severe frost tonight).
 */
export function weatherAudience(members: Member[], now: number, tz: string, ignoreQuiet = false): WeatherAudience[] {
  return members
    .filter(m => m.role !== 'kind')
    .map(m => ({ m, p: prefsOf(m) }))
    .filter(({ p }) => p.enabled && (ignoreQuiet || !inQuietHours(now, tz, p.quietHours)))
    .map(({ m, p }) => ({
      uid: m.uid, lang: langOf(m),
      info: !p.mutedMoments.includes('weer-info'), alarm: !p.mutedMoments.includes('weer-alarm'), plek: !p.mutedMoments.includes('weer-plek'),
    }))
    .filter(a => a.info || a.alarm || a.plek);
}

const WANTS: Record<WeatherNotice, (a: WeatherAudience) => boolean> = { 'weer-info': a => a.info, 'weer-alarm': a => a.alarm, 'weer-plek': a => a.plek };

/** Uids that want this kind of weather push (all weather pushes without a kind). */
export function weatherRecipients(members: Member[], now: number, tz: string, kind?: WeatherNotice): string[] {
  return weatherAudience(members, now, tz)
    .filter(a => !kind || WANTS[kind](a))
    .map(a => a.uid);
}

/**
 * The stop (with a location) where the family spends the night of `today`, while under way:
 * the stop of phase op-stop unless they leave it today, else the stop whose stay covers tonight
 * (arrival today or earlier, departure tomorrow or later). Null otherwise.
 */
export function tonightStop(trip: Pick<Trip, 'phase' | 'depart' | 'returnHome' | 'stops'>, today: string): Stop | null {
  if (!underway(trip, today)) return null;
  const located = (s: Stop) => !!s.location && Number.isFinite(s.location.lat) && Number.isFinite(s.location.lng) && isValidLocal(s.depart);
  const stays = (s: Stop) => located(s) && today < dateOf(s.depart);
  const stops = trip.stops ?? [];
  if (trip.phase?.kind === 'op-stop') {
    const id = trip.phase.stopId;
    const s = stops.find(x => x.id === id);
    if (s && stays(s)) return s;
  }
  return stops.find(s => stays(s) && isValidLocal(s.arrive) && dateOf(s.arrive) <= today) ?? null;
}

/** Stop warnings of one stop for the night of `date`, worst first. */
export function stopNightWarnings(w: Pick<TripWeather, 'warnings'>, stopId: string, date: string): WeatherWarning[] {
  return (w.warnings ?? [])
    .filter(x => isStopWarning(x) && x.stopId === stopId && x.day === date)
    .sort((a, b) => LEVEL_ORDER[b.level] - LEVEL_ORDER[a.level]);
}

/** 'wind' | 'vorst' | 'sneeuw' from a stop warning id ("stop-wind_s2_2030-12-22"). */
export const stopEvent = (w: Pick<WeatherWarning, 'id'>) => w.id.slice('stop-'.length, w.id.indexOf('_'));

/** Wind/frost/snow at tonight's stop. gevaar: "Waarschuwing: …" and urgent. One tag per event, so they do not replace each other. */
export function stopMessage(tripId: string, w: WeatherWarning, lang: Lang = 'nl'): PushData {
  const T = t(lang);
  const text = warningText(w, lang);
  const danger = w.level === 'gevaar';
  return {
    title: danger ? T.warning(text.title) : text.title,
    body: `${T.tonight} · ${text.detail}`,
    url: `/trips/${tripId}`,
    tag: `${tripId}_weer_plek_${stopEvent(w)}`,
    ...(danger ? { urgent: '1' as const } : {}),
  };
}

/** A warning's title and detail in `lang` (from `tr`; Dutch when missing). */
export function warningText(w: Pick<WeatherWarning, 'title' | 'detail' | 'tr'>, lang: Lang): { title: string; detail: string } {
  const x = lang === 'nl' ? undefined : w.tr?.[lang];
  return x?.title ? x : { title: w.title, detail: w.detail };
}

/** A leg's label in `lang` (from `tr`; Dutch when missing). */
export const legLabel = (l: Pick<WeatherLeg, 'label' | 'tr'>, lang: Lang) => (lang === 'nl' ? l.label : l.tr?.[lang]?.label || l.label);

/** "Morgen sneeuw op de route" + summary. */
export function eveningMessage(tripId: string, warnings: WeatherWarning[], lang: Lang = 'nl'): PushData {
  const T = t(lang);
  const top = warnings[0]!;
  const topText = warningText(top, lang);
  const title = T.eveningTitle(topText.title, top.source === 'open-meteo');
  const rest = warnings.slice(1).map(w => warningText(w, lang).title);
  return {
    title,
    body: rest.length ? `${topText.detail}\n${T.also}${listText(rest, 2, ' · ', lang)}` : topText.detail,
    url: `/trips/${tripId}`,
    tag: `${tripId}_weer`,
    ...(top.level === 'gevaar' ? { urgent: '1' as const } : {}),
  };
}

/** "Morgen reisdag: A → B" with the forecast, when there is nothing to warn about. */
export function forecastMessage(tripId: string, legs: Pick<WeatherLeg, 'label' | 'tr' | 'min' | 'max' | 'snowCm' | 'code'>[], lang: Lang = 'nl'): PushData {
  const T = t(lang);
  const deg = (n: number | null) => (n == null ? '?' : `${Math.round(n)}°`);
  const line = (l: (typeof legs)[number]) => {
    const snow = l.snowCm != null && l.snowCm >= 0.5 ? `, ${T.snowCm(Math.round(l.snowCm))}` : '';
    return `${weatherCodeText(l.code, lang)}, ${T.range(deg(l.min), deg(l.max))}${snow}`;
  };
  return {
    title: T.forecastTitle(legs.map(l => legLabel(l, lang)).join(', ')),
    body: `${legs.map(line).join('. ')}. ${T.noWarnings}`,
    url: `/trips/${tripId}`,
    tag: `${tripId}_weer`,
  };
}

/** The evening push for one person: the warnings they want, else (info on) the plain forecast, else nothing. */
export function eveningFor(a: WeatherAudience, tripId: string, warnings: WeatherWarning[], legs: WeatherLeg[]): PushData | null {
  const wanted = warnings.filter(w => (w.level === 'gevaar' ? a.alarm : a.info));
  if (wanted.length) return eveningMessage(tripId, wanted, a.lang);
  return a.info && legs.length ? forecastMessage(tripId, legs, a.lang) : null;
}

/** A new danger warning while under way. */
export function dangerMessage(tripId: string, w: WeatherWarning, today: string, lang: Lang = 'nl'): PushData {
  const T = t(lang);
  const text = warningText(w, lang);
  const when = !w.day || w.day === today ? T.today : w.day === addDays(today, 1) ? T.tomorrow : T.onDay(w.day.slice(8), w.day.slice(5, 7));
  return {
    title: T.warning(text.title),
    body: `${when} · ${text.detail}`,
    url: `/trips/${tripId}`,
    tag: `${tripId}_weer_gevaar`,
    urgent: '1',
  };
}
