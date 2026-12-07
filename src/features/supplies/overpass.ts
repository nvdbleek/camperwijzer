/**
 * "Voorzieningen in de buurt": camper supplies from OpenStreetMap via the Overpass API.
 *
 * Privacy: only rounded coordinates (2 decimals, ≈ 1 km), the radius and the category tags leave the
 * device; no ids, no names, no custom headers, no cookies. Never called with the home location and
 * never in the background: the screen only searches after an explicit tap.
 *
 * Fair use (https://wiki.openstreetmap.org/wiki/Overpass_API, checked 2026-12-07): the main instance
 * (overpass-api.de, FOSSGIS) is "for the OSM community only" and discourages use by apps, so we use the
 * private.coffee instance, which allows use "in any project", with the kumi.systems public instance as
 * fallback (a server whose database is down answers 200 with an HTML error page, so every endpoint is tried
 * in turn until one returns valid JSON). Per search one combined query with a
 * `[timeout]`/`[maxsize]`, a client-side cache of one hour (memory + sessionStorage), and a back-off
 * after 429 (rate limit) or 504 (server busy).
 */

export type SupplyCat = 'dump' | 'water' | 'lpg' | 'fuel' | 'adblue' | 'supermarket' | 'camp';

/** Display and priority order: an element that matches several categories gets the first one. */
export const SUPPLY_CATS: SupplyCat[] = ['dump', 'water', 'lpg', 'adblue', 'fuel', 'supermarket', 'camp'];
/** Selected when the screen opens without a category in the link. */
export const DEFAULT_CATS: SupplyCat[] = ['dump', 'water', 'lpg', 'fuel', 'supermarket'];
export const RADII_KM = [5, 15, 30] as const;
export type RadiusKm = (typeof RADII_KM)[number];

/** Public instances that welcome app use, tried in order; a build-time VITE_OVERPASS_URL goes first. */
export const OVERPASS_URLS: string[] = [
  ...((import.meta.env?.VITE_OVERPASS_URL as string | undefined) ? [import.meta.env.VITE_OVERPASS_URL as string] : []),
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
export const OVERPASS_URL: string = OVERPASS_URLS[0]!;

export const CACHE_TTL_MS = 60 * 60_000;
export const QUERY_TIMEOUT_S = 25;
const MAX_RESULTS = 400;
const MAX_SIZE = 64 * 1024 * 1024;
const BACKOFF_START_MS = 60_000;
const BACKOFF_MAX_MS = 10 * 60_000;

export interface LatLng { lat: number; lng: number }

/** ≈ 1 km: what we send instead of the exact position. */
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const roundPoint = (p: LatLng): LatLng => ({ lat: round2(p.lat), lng: round2(p.lng) });

/* ---------------- query ---------------- */

type Filter = string; // Overpass tag filters, e.g. '["amenity"="fuel"]'

const FILTERS: Record<SupplyCat, Filter[]> = {
  dump: [
    '["amenity"="sanitary_dump_station"]',
    '["sanitary_dump_station"]["sanitary_dump_station"!="no"]',
    '["amenity"="waste_disposal"]["waste"~"chemical_toilet"]',
  ],
  water: [
    '["amenity"="water_point"]',
    '["water_point"="yes"]',
    '["amenity"="drinking_water"]["motorhome"~"^(yes|designated)$"]',
  ],
  lpg: ['["amenity"="fuel"]["fuel:lpg"="yes"]'],
  adblue: ['["amenity"="fuel"]["fuel:adblue"="yes"]'],
  fuel: ['["amenity"="fuel"]'],
  supermarket: ['["shop"="supermarket"]'],
  camp: ['["tourism"="camp_site"]', '["tourism"="caravan_site"]'],
};

/** Valid, de-duplicated categories in priority order. */
export function normCats(cats: readonly string[]): SupplyCat[] {
  return SUPPLY_CATS.filter(c => cats.includes(c));
}

/**
 * One combined Overpass QL query for all categories around a point. The point is rounded here, so a
 * caller can never send more precision than ≈ 1 km. LPG/AdBlue filters are skipped when all fuel
 * stations are asked for anyway (the mapping still recognises them).
 */
export function buildQuery(center: LatLng, radiusKm: number, cats: readonly SupplyCat[]): string {
  const p = roundPoint(center);
  const r = Math.round(Math.min(Math.max(radiusKm, 1), 30) * 1000);
  const set = normCats(cats);
  const parts = set.filter(c => !(set.includes('fuel') && (c === 'lpg' || c === 'adblue')));
  const around = `(around:${r},${p.lat},${p.lng})`;
  const lines = parts.flatMap(c => FILTERS[c].map(f => `  nwr${f}${around};`));
  return `[out:json][timeout:${QUERY_TIMEOUT_S}][maxsize:${MAX_SIZE}];\n(\n${lines.join('\n')}\n);\nout center tags ${MAX_RESULTS};`;
}

/* ---------------- response → places ---------------- */

export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export type Detail =
  | { k: 'lpg' } | { k: 'diesel' } | { k: 'adblue' } | { k: 'truckDiesel' }
  | { k: 'cassette' } | { k: 'greyWater' } | { k: 'water' } | { k: 'drinkable' } | { k: 'notDrinkable' }
  | { k: 'free' } | { k: 'fee'; v?: string } | { k: 'customers' } | { k: 'private' }
  | { k: 'hours'; v: string } | { k: 'seasonal'; v: string } | { k: 'brand'; v: string } | { k: 'motorhomes' };

export interface Place {
  /** "node/123", also the OSM path. */
  id: string;
  lat: number;
  lng: number;
  /** Matching categories (only the searched ones), priority order; [0] is the icon/fallback name. */
  cats: SupplyCat[];
  /** name, else brand/operator; null = unnamed (show the category name). */
  name: string | null;
  details: Detail[];
}

const yes = (v: string | undefined) => v === 'yes' || v === 'designated';

export function categoriesOf(tags: Record<string, string>): SupplyCat[] {
  const out: SupplyCat[] = [];
  const fuel = tags.amenity === 'fuel';
  if (tags.amenity === 'sanitary_dump_station' || (tags.sanitary_dump_station && tags.sanitary_dump_station !== 'no')
    || (tags.amenity === 'waste_disposal' && /chemical_toilet/.test(tags.waste ?? ''))) out.push('dump');
  if (tags.amenity === 'water_point' || tags.water_point === 'yes'
    || (tags.amenity === 'drinking_water' && yes(tags.motorhome))) out.push('water');
  if (fuel && tags['fuel:lpg'] === 'yes') out.push('lpg');
  if (fuel && tags['fuel:adblue'] === 'yes') out.push('adblue');
  if (fuel) out.push('fuel');
  if (tags.shop === 'supermarket') out.push('supermarket');
  if (tags.tourism === 'camp_site' || tags.tourism === 'caravan_site') out.push('camp');
  return out;
}

export function detailsOf(tags: Record<string, string>, cats: SupplyCat[]): Detail[] {
  const d: Detail[] = [];
  const fuel = tags.amenity === 'fuel';
  const named = tags.name?.trim();
  const brand = (tags.brand ?? tags.operator)?.trim();
  if (brand && named && brand !== named) d.push({ k: 'brand', v: brand });
  if (fuel) {
    if (tags['fuel:lpg'] === 'yes') d.push({ k: 'lpg' });
    if (tags['fuel:diesel'] === 'yes') d.push({ k: 'diesel' });
    if (tags['fuel:HGV_diesel'] === 'yes') d.push({ k: 'truckDiesel' });
    if (tags['fuel:adblue'] === 'yes') d.push({ k: 'adblue' });
  }
  const tag = (k: string) => tags[k] ?? tags[`sanitary_dump_station:${k}`];
  if (cats.includes('dump') || cats.includes('camp')) {
    if (yes(tag('chemical_toilet')) || /chemical_toilet/.test(tags.waste ?? '') || tags['toilets:disposal'] === 'chemical') d.push({ k: 'cassette' });
    if (yes(tag('grey_water'))) d.push({ k: 'greyWater' });
    if (cats.includes('dump') && !cats.includes('water') && (yes(tags.water_point) || yes(tag('water_point')))) d.push({ k: 'water' });
  }
  if (cats.includes('water')) {
    if (tags.drinking_water === 'yes' || tags.amenity === 'drinking_water') d.push({ k: 'drinkable' });
    else if (tags.drinking_water === 'no') d.push({ k: 'notDrinkable' });
  }
  if (cats.includes('camp') && yes(tags.motorhome)) d.push({ k: 'motorhomes' });
  if (tags.fee === 'no') d.push({ k: 'free' });
  else if (tags.fee && tags.fee !== 'no') d.push(tags.charge ? { k: 'fee', v: tags.charge } : { k: 'fee' });
  if (tags.access === 'customers') d.push({ k: 'customers' });
  else if (tags.access === 'private' || tags.access === 'no') d.push({ k: 'private' });
  if (tags.opening_hours) d.push({ k: 'hours', v: tags.opening_hours });
  if (tags.seasonal && tags.seasonal !== 'no') d.push({ k: 'seasonal', v: tags.seasonal });
  return d;
}

/** Overpass JSON → places for the searched categories (unknown / out-of-scope elements dropped). */
export function mapElements(elements: OsmElement[], cats: readonly SupplyCat[]): Place[] {
  const want = normCats(cats);
  const out: Place[] = [];
  const seen = new Set<string>();
  for (const e of elements) {
    const lat = e.lat ?? e.center?.lat;
    const lng = e.lon ?? e.center?.lon;
    if (lat === undefined || lng === undefined || !e.tags) continue;
    const id = `${e.type}/${e.id}`;
    if (seen.has(id)) continue;
    const mine = categoriesOf(e.tags).filter(c => want.includes(c));
    if (!mine.length) continue;
    seen.add(id);
    const name = e.tags.name?.trim() || e.tags.brand?.trim() || e.tags.operator?.trim() || null;
    out.push({ id, lat, lng, cats: mine, name, details: detailsOf(e.tags, mine) });
  }
  return out;
}

/** Great-circle distance in km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type PlaceAt = Place & { km: number };

/**
 * Distances from the real origin (kept on the device), nearest first, within the radius. The query
 * was centred on the rounded point, so a few hits just outside the radius are dropped here.
 */
export function withDistance(places: Place[], origin: LatLng, radiusKm: number): PlaceAt[] {
  return places
    .map(p => ({ ...p, km: distanceKm(origin, p) }))
    .filter(p => p.km <= radiusKm)
    .sort((a, b) => a.km - b.km || (a.name ?? '').localeCompare(b.name ?? ''));
}

/* ---------------- links ---------------- */

/** Android: geo: intent (the user's navigation app). Web: Google Maps directions with only the destination. */
export function navigateHref(p: LatLng, native: boolean, label?: string | null): string {
  if (native) return `geo:${p.lat},${p.lng}?q=${p.lat},${p.lng}${label ? `(${encodeURIComponent(label)})` : ''}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
}

export const osmHref = (p: Pick<Place, 'id'>) => `https://www.openstreetmap.org/${p.id}`;

/* ---------------- fetch with cache and back-off ---------------- */

export class OverpassError extends Error {
  /** 'busy': 429/504 or still backing off; 'network': offline/timeout; 'bad': other HTTP or JSON errors. */
  kind: 'busy' | 'network' | 'bad';
  /** For 'busy': when trying again makes sense (ms since epoch). */
  retryAt?: number;
  constructor(kind: OverpassError['kind'], message: string, retryAt?: number) {
    super(message);
    this.kind = kind;
    this.retryAt = retryAt;
  }
}

const STORE_PREFIX = 'cw.supplies.';
const BACKOFF_KEY = STORE_PREFIX + 'backoff';
const memory = new Map<string, { at: number; places: Place[] }>();
const inflight = new Map<string, Promise<Place[]>>();
let backoff: { until: number; ms: number } | null = null;

export function cacheKey(center: LatLng, radiusKm: number, cats: readonly SupplyCat[]): string {
  const p = roundPoint(center);
  return `${p.lat.toFixed(2)},${p.lng.toFixed(2)}|${radiusKm}|${normCats(cats).join(',')}`;
}

function session(): Storage | null {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; }
}

function readCache(key: string, now: number): Place[] | null {
  let hit = memory.get(key);
  if (!hit) {
    try {
      const raw = session()?.getItem(STORE_PREFIX + key);
      if (raw) { hit = JSON.parse(raw) as { at: number; places: Place[] }; memory.set(key, hit); }
    } catch { /* corrupt or unavailable */ }
  }
  if (!hit || now - hit.at > CACHE_TTL_MS) return null;
  return hit.places;
}

function writeCache(key: string, places: Place[], now: number) {
  const entry = { at: now, places };
  memory.set(key, entry);
  try { session()?.setItem(STORE_PREFIX + key, JSON.stringify(entry)); } catch { /* quota / private mode */ }
}

function currentBackoff(now: number): { until: number; ms: number } | null {
  if (!backoff) {
    try { const raw = session()?.getItem(BACKOFF_KEY); if (raw) backoff = JSON.parse(raw) as { until: number; ms: number }; } catch { /* ignore */ }
  }
  return backoff && backoff.until > now ? backoff : null;
}

function setBackoff(next: { until: number; ms: number } | null) {
  backoff = next;
  try {
    if (next) session()?.setItem(BACKOFF_KEY, JSON.stringify(next));
    else session()?.removeItem(BACKOFF_KEY);
  } catch { /* ignore */ }
}

/** Test helper: forget cache and back-off. */
export function resetSuppliesCache() {
  memory.clear();
  inflight.clear();
  backoff = null;
  const s = session();
  if (!s) return;
  for (let i = s.length - 1; i >= 0; i--) { const k = s.key(i); if (k?.startsWith(STORE_PREFIX)) s.removeItem(k); }
}

export interface FetchOpts {
  fetchFn?: typeof fetch;
  now?: () => number;
  signal?: AbortSignal;
}

/**
 * Places for (rounded centre, radius, categories): from the cache when younger than an hour, else one
 * POST to Overpass. Throws OverpassError. Concurrent identical searches share one request.
 */
export async function fetchSupplies(center: LatLng, radiusKm: number, cats: readonly SupplyCat[], opts: FetchOpts = {}): Promise<Place[]> {
  const now = opts.now ?? Date.now;
  const set = normCats(cats);
  if (!set.length) return [];
  const key = cacheKey(center, radiusKm, set);
  const cached = readCache(key, now());
  if (cached) return cached;
  const running = inflight.get(key);
  if (running) return running;
  const bo = currentBackoff(now());
  if (bo) throw new OverpassError('busy', 'backing off', bo.until);

  const run = (async () => {
    const fetchFn = opts.fetchFn ?? fetch;
    let last: OverpassError | null = null;
    let busyUntil = 0;
    for (const url of OVERPASS_URLS) {
      if (opts.signal?.aborted) throw new OverpassError('network', 'aborted');
      try {
        const elements = await queryOnce(fetchFn, url, buildQuery(center, radiusKm, set), now, opts.signal);
        setBackoff(null);
        const places = mapElements(elements, set);
        writeCache(key, places, now());
        return places;
      } catch (e) {
        last = e instanceof OverpassError ? e : new OverpassError('network', String(e));
        if (last.kind === 'busy') busyUntil = Math.max(busyUntil, last.retryAt ?? 0);
      }
    }
    // Every instance failed. Only back off when they were all busy/rate-limited (not for a network error).
    if (last?.kind === 'busy' || busyUntil) {
      const prev = backoff?.ms ?? 0;
      const ms = Math.min(BACKOFF_MAX_MS, Math.max(prev ? prev * 2 : BACKOFF_START_MS, busyUntil - now()));
      const until = now() + ms;
      setBackoff({ until, ms });
      throw new OverpassError('busy', last?.message ?? 'busy', until);
    }
    throw last ?? new OverpassError('network', 'no endpoint');
  })();
  inflight.set(key, run);
  try { return await run; } finally { inflight.delete(key); }
}

/** One POST to one instance. Busy, rate-limited, broken (HTML instead of JSON) → OverpassError('busy'). */
async function queryOnce(fetchFn: typeof fetch, url: string, query: string, now: () => number, signal?: AbortSignal): Promise<OsmElement[]> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), (QUERY_TIMEOUT_S + 10) * 1000);
  signal?.addEventListener('abort', () => timeout.abort());
  let res: Response;
  try {
    // A "simple" CORS request: form body, no custom headers, no cookies, origin-only referrer.
    res = await fetchFn(url, {
      method: 'POST',
      body: new URLSearchParams({ data: query }),
      credentials: 'omit',
      referrerPolicy: 'strict-origin',
      signal: timeout.signal,
    });
  } catch (e) {
    throw new OverpassError('network', e instanceof Error ? e.message : String(e));
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 429 || res.status === 504 || res.status >= 500) {
    const retryAfter = Number(res.headers?.get?.('Retry-After')) * 1000;
    throw new OverpassError('busy', `HTTP ${res.status}`, now() + (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : BACKOFF_START_MS));
  }
  if (!res.ok) throw new OverpassError('bad', `HTTP ${res.status}`);
  let json: { elements?: OsmElement[]; remark?: string };
  // A broken instance answers 200 with an HTML error page: treat it as busy so the next one is tried.
  try { json = await res.json() as typeof json; } catch { throw new OverpassError('busy', 'invalid JSON'); }
  // Overpass reports a query timeout / memory limit as 200 with a "remark".
  if (!json.elements || (json.remark && /runtime error|timed out|out of memory/i.test(json.remark) && !json.elements.length)) {
    throw new OverpassError('busy', json.remark ?? 'no elements');
  }
  return json.elements;
}
