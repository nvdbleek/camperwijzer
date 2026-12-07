/**
 * Weather and road warnings per trip (DESIGN §7.5). Written only by the Cloud Functions to
 * groups/{g}/trips/{t}/weather/current; read by the app. Pure types + small helpers, no Firebase.
 */
import type { Millis } from './types';

export type WarningLevel = 'info' | 'let-op' | 'gevaar';

/** Languages the Cloud Functions translate server-written texts into (Dutch is the base field). */
export type WeatherLang = 'en' | 'fr' | 'de' | 'es';

/** Day conditions the checklist engine can react to (ItemCondition.weather). */
export type WeatherFlag = 'sneeuw' | 'gladheid' | 'storm';

/** Daily forecast summary for one point. */
export interface DayForecast {
  date: string; // YYYY-MM-DD (local at the point)
  min: number | null; // °C
  max: number | null; // °C
  snowCm: number | null;
  precipMm: number | null;
  gustKmh: number | null;
  /** WMO weather code. */
  code: number | null;
}

/** A point along the route: a stop, or an interpolated point on a driving leg. */
export interface WeatherPoint {
  id: string; // stable within the doc, e.g. "s1" or "leg1-2"
  kind: 'stop' | 'onderweg';
  /** Human label, e.g. the stop name or "Onderweg naar Skidorp (2/3)". Never the home address. */
  label: string;
  stopId?: string;
  /** Model elevation used for the forecast (m). */
  elevation?: number | null;
  days: DayForecast[];
}

/** One driving leg on a travel day. */
export interface WeatherLeg {
  /** Departure moment key of this leg ("vertrek", "vertrek-tussenstop@s1", …). */
  moment: string;
  date: string; // travel day YYYY-MM-DD
  fromStopId: string | null; // null = home
  toStopId: string | null; // null = home
  /** Label, e.g. "Thuis → Tussenstop". */
  label: string;
  /** Point ids along the leg in driving order (stops at either end included). */
  pointIds: string[];
  /** Translations of `label` (the app shows tr[lang] when present, else the Dutch label). */
  tr?: Partial<Record<WeatherLang, { label: string }>>;
  flags: WeatherFlag[];
  /** Worst values over the leg points that day. */
  min: number | null;
  max: number | null;
  snowCm: number | null;
  gustKmh: number | null;
  code: number | null;
}

export interface WeatherWarning {
  /** Stable id (used to detect new warnings), e.g. "sneeuw_2030-01-04_vertrek". */
  id: string;
  level: WarningLevel;
  title: string;
  detail: string;
  day: string | null; // YYYY-MM-DD
  stopId?: string | null;
  /** Travel moment the warning belongs to (momentKey), when it concerns a leg. */
  moment?: string | null;
  source: 'open-meteo' | 'autobahn' | 'regel';
  url?: string | null;
  /** Translations of title/detail (the app shows tr[lang] when present, else the Dutch fields). */
  tr?: Partial<Record<WeatherLang, { title: string; detail: string }>>;
}

export interface TripWeather {
  fetchedAt: Millis;
  /** Last time the Autobahn API was asked (only around German travel days). */
  roadsFetchedAt?: Millis | null;
  points: WeatherPoint[];
  legs: WeatherLeg[];
  warnings: WeatherWarning[];
  /** Set when the last refresh failed; the old data stays. */
  error?: string | null;
}

/**
 * Warnings for staying at a stop (one per stop, night and kind): `stop-wind_…`, `stop-vorst_…`,
 * `stop-sneeuw_…`. They are pushed as 'weer-plek' for the night the family is there, not as route alarms.
 */
export const isStopWarning = (w: Pick<WeatherWarning, 'id'>) => w.id.startsWith('stop-');

export const LEVEL_ORDER: Record<WarningLevel, number> = { info: 0, 'let-op': 1, gevaar: 2 };

/** momentKey → flags, the engine input for ItemCondition.weather. */
export function weatherFlagsByMoment(w: Pick<TripWeather, 'legs'> | null | undefined): Record<string, WeatherFlag[]> {
  const out: Record<string, WeatherFlag[]> = {};
  for (const l of w?.legs ?? []) if (l.flags?.length) out[l.moment] = [...new Set([...(out[l.moment] ?? []), ...l.flags])];
  return out;
}

/** Warnings of one travel moment (the leg that starts with it), worst first. */
export function warningsForMoment(w: Pick<TripWeather, 'warnings'> | null | undefined, moment: string): WeatherWarning[] {
  return (w?.warnings ?? [])
    .filter(x => x.moment === moment)
    .sort((a, b) => LEVEL_ORDER[b.level] - LEVEL_ORDER[a.level]);
}

/** Dutch short description + icon name of a WMO weather code. */
export function weatherCodeInfo(code: number | null | undefined): { text: string; icon: 'sun' | 'drop' | 'snow' | 'wind' | 'alert' | 'thermo' } {
  if (code == null) return { text: 'Onbekend', icon: 'thermo' };
  if (code === 0) return { text: 'Zonnig', icon: 'sun' };
  if (code <= 2) return { text: 'Licht bewolkt', icon: 'sun' };
  if (code === 3) return { text: 'Bewolkt', icon: 'thermo' };
  if (code === 45 || code === 48) return { text: code === 48 ? 'Mist met rijp' : 'Mist', icon: 'wind' };
  if (code === 56 || code === 57 || code === 66 || code === 67) return { text: 'IJzel', icon: 'alert' };
  if (code >= 51 && code <= 55) return { text: 'Motregen', icon: 'drop' };
  if (code >= 61 && code <= 65) return { text: 'Regen', icon: 'drop' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { text: 'Sneeuw', icon: 'snow' };
  if (code >= 80 && code <= 82) return { text: 'Buien', icon: 'drop' };
  if (code >= 95) return { text: 'Onweer', icon: 'alert' };
  return { text: 'Wisselend', icon: 'thermo' };
}

/** Official live sources shown in the app (no scraping; links only). */
export const LIVE_ROAD_LINKS: { country: string; label: string; url: string }[] = [
  { country: 'DE', label: 'Autobahn (live verkeer Duitsland)', url: 'https://verkehr.autobahn.de/' },
  { country: 'DE', label: 'ADAC Verkehrsinfo', url: 'https://www.adac.de/verkehr/verkehrsinformationen/' },
  { country: 'AT', label: 'ASFINAG Verkehrsinfo', url: 'https://www.asfinag.at/verkehr/verkehrsmeldungen/' },
  { country: 'AT', label: 'ÖAMTC Verkehrsservice', url: 'https://www.oeamtc.at/verkehrsservice/' },
  { country: 'AT', label: 'Land Tirol: verkeer', url: 'https://www.tirol.gv.at/verkehr/' },
  { country: 'NL', label: 'Rijkswaterstaat verkeersinformatie', url: 'https://www.rijkswaterstaat.nl/wegen/verkeersinformatie' },
];
