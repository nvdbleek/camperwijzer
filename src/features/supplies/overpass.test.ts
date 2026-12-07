import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CACHE_TTL_MS, OVERPASS_URL, OVERPASS_URLS, OverpassError, buildQuery, cacheKey, categoriesOf, distanceKm, fetchSupplies, mapElements,
  navigateHref, normCats, osmHref, resetSuppliesCache, round2, withDistance, type OsmElement,
} from './overpass';

const ORIGIN = { lat: 46.96789, lng: 11.00712 };

describe('buildQuery', () => {
  it('rounds the centre to 2 decimals and converts the radius to metres', () => {
    const q = buildQuery(ORIGIN, 15, ['dump']);
    expect(q).toContain('(around:15000,46.97,11.01)');
    expect(q).not.toContain('46.967');
    expect(q).not.toContain('11.007');
    expect(q).toMatch(/^\[out:json\]\[timeout:25\]\[maxsize:\d+\];/);
    expect(q).toMatch(/out center tags \d+;$/);
  });

  it('one combined union with the filters of every selected category', () => {
    const q = buildQuery(ORIGIN, 5, ['supermarket', 'dump', 'water', 'camp']);
    expect(q).toContain('nwr["amenity"="sanitary_dump_station"](around:5000,46.97,11.01);');
    expect(q).toContain('nwr["amenity"="water_point"]');
    expect(q).toContain('nwr["amenity"="drinking_water"]["motorhome"~"^(yes|designated)$"]');
    expect(q).toContain('nwr["shop"="supermarket"]');
    expect(q).toContain('nwr["tourism"="caravan_site"]');
    expect(q).not.toContain('"amenity"="fuel"');
    expect(q.match(/^\(/gm)).toHaveLength(1);
  });

  it('LPG/AdBlue get their own filter, but are folded into "all fuel stations"', () => {
    expect(buildQuery(ORIGIN, 5, ['lpg'])).toContain('nwr["amenity"="fuel"]["fuel:lpg"="yes"]');
    const both = buildQuery(ORIGIN, 5, ['lpg', 'adblue', 'fuel']);
    expect(both).toContain('nwr["amenity"="fuel"](around');
    expect(both).not.toContain('fuel:lpg');
    expect(both).not.toContain('fuel:adblue');
  });

  it('clamps the radius to 1–30 km', () => {
    expect(buildQuery(ORIGIN, 100, ['fuel'])).toContain('around:30000,');
    expect(buildQuery(ORIGIN, 0, ['fuel'])).toContain('around:1000,');
  });

  it('normCats drops unknowns and keeps priority order', () => {
    expect(normCats(['fuel', 'x', 'dump', 'fuel'])).toEqual(['dump', 'fuel']);
    expect(round2(-0.005)).toBe(-0);
    expect(round2(51.2349)).toBe(51.23);
  });
});

const el = (id: number, tags: Record<string, string>, at: { lat: number; lon: number } = { lat: 46.97, lon: 11.01 }, type: OsmElement['type'] = 'node'): OsmElement =>
  type === 'node' ? { type, id, ...at, tags } : { type, id, center: at, tags };

describe('mapping', () => {
  it('categories from tags', () => {
    expect(categoriesOf({ amenity: 'fuel', 'fuel:lpg': 'yes', 'fuel:adblue': 'yes' })).toEqual(['lpg', 'adblue', 'fuel']);
    expect(categoriesOf({ tourism: 'camp_site', sanitary_dump_station: 'yes', water_point: 'yes' })).toEqual(['dump', 'water', 'camp']);
    expect(categoriesOf({ amenity: 'drinking_water' })).toEqual([]);
    expect(categoriesOf({ amenity: 'drinking_water', motorhome: 'yes' })).toEqual(['water']);
    expect(categoriesOf({ amenity: 'waste_disposal', waste: 'chemical_toilet;trash' })).toEqual(['dump']);
    expect(categoriesOf({ sanitary_dump_station: 'no', tourism: 'camp_site' })).toEqual(['camp']);
  });

  it('only searched categories; name, brand fallback, unnamed; ways use their centre', () => {
    const places = mapElements([
      el(1, { amenity: 'fuel', 'fuel:lpg': 'yes', 'fuel:diesel': 'yes', name: 'Tank Ötztal', brand: 'OMV', opening_hours: 'Mo-Su 06:00-22:00' }),
      el(2, { amenity: 'fuel', brand: 'Shell' }),
      el(3, { amenity: 'sanitary_dump_station', fee: 'no', 'sanitary_dump_station:chemical_toilet': 'yes', access: 'customers' }, { lat: 47, lon: 11 }, 'way'),
      el(4, { shop: 'supermarket', name: 'Spar' }),
      { type: 'node', id: 5 } as OsmElement, // no tags / position
    ], ['lpg', 'dump']);
    expect(places.map(p => p.id)).toEqual(['node/1', 'way/3']);
    const [fuel, dump] = places;
    expect(fuel.cats).toEqual(['lpg']);
    expect(fuel.name).toBe('Tank Ötztal');
    expect(fuel.details).toEqual([{ k: 'brand', v: 'OMV' }, { k: 'lpg' }, { k: 'diesel' }, { k: 'hours', v: 'Mo-Su 06:00-22:00' }]);
    expect(dump.name).toBeNull();
    expect(dump.lat).toBe(47);
    expect(dump.details).toEqual([{ k: 'cassette' }, { k: 'free' }, { k: 'customers' }]);
    expect(mapElements([el(2, { amenity: 'fuel', brand: 'Shell' })], ['fuel'])[0].name).toBe('Shell');
  });

  it('distance, radius filter and sorting by distance', () => {
    const places = mapElements([
      el(1, { shop: 'supermarket', name: 'Far' }, { lat: 47.1, lon: 11.0 }),
      el(2, { shop: 'supermarket', name: 'Near' }, { lat: 46.97, lon: 11.0 }),
      el(3, { shop: 'supermarket', name: 'Outside' }, { lat: 47.3, lon: 11.0 }),
    ], ['supermarket']);
    const r = withDistance(places, ORIGIN, 15);
    expect(r.map(p => p.name)).toEqual(['Near', 'Far']);
    expect(r[0].km).toBeLessThan(1);
    expect(r[1].km).toBeCloseTo(distanceKm(ORIGIN, { lat: 47.1, lng: 11 }), 6);
    expect(distanceKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111.19, 1);
  });

  it('links: geo: intent natively, destination-only directions on the web, OSM object page', () => {
    expect(navigateHref({ lat: 47, lng: 11 }, true, 'A & B')).toBe('geo:47,11?q=47,11(A%20%26%20B)');
    expect(navigateHref({ lat: 47, lng: 11 }, false)).toBe('https://www.google.com/maps/dir/?api=1&destination=47,11');
    expect(osmHref({ id: 'way/3' })).toBe('https://www.openstreetmap.org/way/3');
  });
});

const ok = (elements: OsmElement[]) => new Response(JSON.stringify({ elements }), { status: 200 });

describe('fetchSupplies', () => {
  let now = 1_000_000;
  const clock = () => now;
  beforeEach(() => { resetSuppliesCache(); now = 1_000_000; });
  afterEach(() => resetSuppliesCache());

  it('one POST with only the query (rounded coordinates), no custom headers, no credentials', async () => {
    const fetchFn = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ok([el(1, { amenity: 'water_point' })]));
    const r = await fetchSupplies(ORIGIN, 5, ['water'], { fetchFn: fetchFn as unknown as typeof fetch, now: clock });
    expect(r).toHaveLength(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe(OVERPASS_URL);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toBeUndefined();
    expect(init?.credentials).toBe('omit');
    const body = init?.body as URLSearchParams;
    expect([...body.keys()]).toEqual(['data']);
    expect(body.get('data')).toContain('around:5000,46.97,11.01');
    expect(body.get('data')).not.toContain('46.967');
  });

  it('caches for an hour in memory and sessionStorage, per rounded location + radius + categories', async () => {
    const fetchFn = vi.fn(async () => ok([el(1, { amenity: 'water_point' })]));
    const f = fetchFn as unknown as typeof fetch;
    await fetchSupplies(ORIGIN, 5, ['water'], { fetchFn: f, now: clock });
    await fetchSupplies({ lat: 46.971, lng: 11.012 }, 5, ['water'], { fetchFn: f, now: clock }); // same rounded point
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('cw.supplies.' + cacheKey(ORIGIN, 5, ['water']))).toContain('node/1');
    await fetchSupplies(ORIGIN, 15, ['water'], { fetchFn: f, now: clock });
    await fetchSupplies(ORIGIN, 5, ['water', 'dump'], { fetchFn: f, now: clock });
    expect(fetchFn).toHaveBeenCalledTimes(3);
    now += CACHE_TTL_MS + 1;
    await fetchSupplies(ORIGIN, 5, ['water'], { fetchFn: f, now: clock });
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });

  it('identical searches in flight share one request', async () => {
    const fetchFn = vi.fn(async () => ok([]));
    const f = fetchFn as unknown as typeof fetch;
    await Promise.all([fetchSupplies(ORIGIN, 5, ['fuel'], { fetchFn: f, now: clock }), fetchSupplies(ORIGIN, 5, ['fuel'], { fetchFn: f, now: clock })]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('429/504: busy error, then backs off without calling the server, doubling', async () => {
    const fetchFn = vi.fn(async () => new Response('busy', { status: 429 }));
    const f = fetchFn as unknown as typeof fetch;
    const e1 = await fetchSupplies(ORIGIN, 5, ['fuel'], { fetchFn: f, now: clock }).catch((e: unknown) => e) as OverpassError;
    expect(e1).toBeInstanceOf(OverpassError);
    expect(e1.kind).toBe('busy');
    expect(e1.retryAt).toBe(now + 60_000);
    const e2 = await fetchSupplies(ORIGIN, 5, ['dump'], { fetchFn: f, now: clock }).catch((e: unknown) => e) as OverpassError;
    expect(e2.kind).toBe('busy');
    expect(fetchFn).toHaveBeenCalledTimes(OVERPASS_URLS.length); // every instance tried once, then none
    now += 61_000;
    fetchFn.mockImplementationOnce(async () => new Response('timeout', { status: 504 }));
    const e3 = await fetchSupplies(ORIGIN, 5, ['fuel'], { fetchFn: f, now: clock }).catch((e: unknown) => e) as OverpassError;
    expect(e3.retryAt).toBe(now + 120_000);
    now += 121_000;
    fetchFn.mockImplementationOnce(async () => ok([]));
    await expect(fetchSupplies(ORIGIN, 5, ['fuel'], { fetchFn: f, now: clock })).resolves.toEqual([]);
  });

  it('falls back to the next instance when one answers HTML instead of JSON (database down)', async () => {
    const html = new Response('<html>Error: runtime error: open64</html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    const fetchFn = vi.fn(async (_url: RequestInfo | URL) => ok([el(1, { amenity: 'water_point' })]));
    fetchFn.mockImplementationOnce(async () => html);
    const r = await fetchSupplies(ORIGIN, 5, ['water'], { fetchFn: fetchFn as unknown as typeof fetch, now: clock });
    expect(r).toHaveLength(1);
    expect(fetchFn.mock.calls.map(c => c[0])).toEqual(OVERPASS_URLS.slice(0, 2));
  });

  it('network and HTTP errors', async () => {
    const down = vi.fn(async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    await expect(fetchSupplies(ORIGIN, 5, ['fuel'], { fetchFn: down, now: clock })).rejects.toMatchObject({ kind: 'network' });
    const bad = vi.fn(async () => new Response('no', { status: 400 })) as unknown as typeof fetch;
    await expect(fetchSupplies(ORIGIN, 5, ['fuel'], { fetchFn: bad, now: clock })).rejects.toMatchObject({ kind: 'bad', message: 'HTTP 400' });
    const remark = vi.fn(async () => new Response(JSON.stringify({ elements: [], remark: 'runtime error: Query timed out' }), { status: 200 })) as unknown as typeof fetch;
    await expect(fetchSupplies(ORIGIN, 5, ['fuel'], { fetchFn: remark, now: clock })).rejects.toMatchObject({ kind: 'busy' });
  });

  it('no categories: no request', async () => {
    const fetchFn = vi.fn();
    expect(await fetchSupplies(ORIGIN, 5, [], { fetchFn: fetchFn as unknown as typeof fetch })).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
