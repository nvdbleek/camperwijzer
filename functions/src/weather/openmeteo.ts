/**
 * Open-Meteo (https://open-meteo.com): free, no key, fair use < 10 000 calls/day for non-commercial use.
 * Two calls per trip refresh, all points at once: elevation (to keep straight-line points on a
 * realistic road height) and the daily forecast. Only rounded coordinates are sent.
 */
import type { DayForecast } from '../../../src/model/weather';
import type { LatLng } from './route';
import type { Forecasts } from './rules';

export type Fetch = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const BASE = 'https://api.open-meteo.com/v1';
export const DAILY = ['temperature_2m_min', 'temperature_2m_max', 'snowfall_sum', 'precipitation_sum', 'weathercode', 'wind_gusts_10m_max'];
/** Below this, interpolated points keep their own height; above it they are capped (see roadElevation). */
export const ROAD_ELEVATION_FLOOR = 1000;

const list = (xs: number[]) => xs.map(x => String(Math.round(x * 100) / 100)).join(',');

async function getJson(fetchFn: Fetch, url: string): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const r = await fetchFn(url, { signal: ctrl.signal, headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

export function elevationUrl(points: LatLng[]): string {
  return `${BASE}/elevation?latitude=${list(points.map(p => p.lat))}&longitude=${list(points.map(p => p.lng))}`;
}

export function forecastUrl(points: LatLng[], elevations: (number | null)[], start: string, end: string): string {
  const elev = elevations.map(e => (e == null ? 'nan' : String(Math.round(e)))).join(',');
  return `${BASE}/forecast?latitude=${list(points.map(p => p.lat))}&longitude=${list(points.map(p => p.lng))}`
    + `&elevation=${elev}&daily=${DAILY.join(',')}&timezone=auto&start_date=${start}&end_date=${end}`;
}

export async function fetchElevations(fetchFn: Fetch, points: LatLng[]): Promise<(number | null)[]> {
  if (!points.length) return [];
  const j = await getJson(fetchFn, elevationUrl(points)) as { elevation?: (number | null)[] };
  return points.map((_, i) => (typeof j.elevation?.[i] === 'number' ? j.elevation[i] : null));
}

/**
 * The height used for a straight-line point: its terrain height, but never above the higher end of
 * the leg (or ROAD_ELEVATION_FLOOR). A line from the Rhine to an Alpine valley crosses 2500 m peaks
 * that no road goes over; without this cap every winter trip would get "heavy snow" warnings.
 */
export function roadElevation(terrain: number | null, endHeights: (number | null)[]): number | null {
  if (terrain == null) return null;
  const cap = Math.max(ROAD_ELEVATION_FLOOR, ...endHeights.filter((h): h is number => h != null));
  return Math.min(terrain, cap);
}

type DailyJson = { elevation?: number; daily?: Record<string, (number | string | null)[]> };

export function parseDaily(j: DailyJson): { elevation: number | null; days: DayForecast[] } {
  const d = j.daily ?? {};
  const time = (d.time ?? []) as string[];
  const num = (k: string, i: number) => { const v = d[k]?.[i]; return typeof v === 'number' && Number.isFinite(v) ? v : null; };
  return {
    elevation: typeof j.elevation === 'number' ? j.elevation : null,
    days: time.map((date, i) => ({
      date,
      min: num('temperature_2m_min', i),
      max: num('temperature_2m_max', i),
      snowCm: num('snowfall_sum', i),
      precipMm: num('precipitation_sum', i),
      gustKmh: num('wind_gusts_10m_max', i),
      code: num('weathercode', i),
    })),
  };
}

/** Daily forecasts for points (keyed by id). One location → object, several → array (Open-Meteo). */
export async function fetchForecasts(
  fetchFn: Fetch, points: (LatLng & { id: string })[], elevations: (number | null)[], start: string, end: string,
): Promise<Forecasts> {
  if (!points.length) return {};
  const j = await getJson(fetchFn, forecastUrl(points, elevations, start, end));
  const arr = (Array.isArray(j) ? j : [j]) as DailyJson[];
  const out: Forecasts = {};
  points.forEach((p, i) => { if (arr[i]) out[p.id] = parseDaily(arr[i]!); });
  return out;
}
