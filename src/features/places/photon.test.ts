import { describe, expect, it } from 'vitest';
import type { Stop } from '../../model/types';
import { biasFor, cacheKey, osmLink, parsePlaces, photonUrl, placeKind, stopPatchFor, toPlace, type PhotonFeature, type Place } from './photon';

const feature = (props: PhotonFeature['properties'], lng = 10.9629594123, lat = 47.0728011987): PhotonFeature =>
  ({ geometry: { type: 'Point', coordinates: [lng, lat] }, properties: props });

const campsite = feature({
  osm_type: 'W', osm_id: 1, osm_key: 'tourism', osm_value: 'camp_site', type: 'house',
  name: 'Camping Testdal', city: 'Testdorf', country: 'Österreich', countrycode: 'at',
});

const stop = (p: Partial<Stop> = {}): Stop => ({ id: 's1', type: 'bestemming', name: '', arrive: '', depart: '', ...p });

describe('toPlace', () => {
  it('flattens a feature: [lon, lat] order, 6 decimals, upper-case country code, campsite kind', () => {
    expect(toPlace(campsite)).toEqual({
      id: 'W1', name: 'Camping Testdal', locality: 'Testdorf', country: 'Österreich', countryCode: 'AT',
      lat: 47.072801, lng: 10.962959, kind: 'camping',
    });
  });
  it('skips features without a point or a name', () => {
    expect(toPlace({ properties: { name: 'x' } })).toBeNull();
    expect(toPlace(feature({ osm_key: 'tourism' }))).toBeNull();
    expect(toPlace(feature({ name: 'x' }, 200, 10))).toBeNull();
  });
  it('a town has no separate locality; an address uses the street when unnamed', () => {
    expect(toPlace(feature({ osm_key: 'place', osm_value: 'town', name: 'Testdorf', city: 'Testdorf' }))?.locality).toBeUndefined();
    expect(toPlace(feature({ osm_key: 'building', type: 'house', street: 'Hauptstraße', housenumber: '3', city: 'Testdorf' }))?.name).toBe('Hauptstraße 3');
  });
});

describe('placeKind', () => {
  it('maps the OSM tags', () => {
    expect(placeKind('tourism', 'camp_site')).toBe('camping');
    expect(placeKind('tourism', 'caravan_site')).toBe('camperplaats');
    expect(placeKind('amenity', 'parking')).toBe('parking');
    expect(placeKind('place', 'village')).toBe('town');
    expect(placeKind('highway', 'residential', 'street')).toBe('address');
    expect(placeKind('tourism', 'hotel')).toBe('other');
  });
});

describe('stopPatchFor', () => {
  const place = toPlace(campsite)!;
  it('fills name, town, country, location and site kind on an empty stop', () => {
    expect(stopPatchFor(place, stop(), ['NL', 'AT'])).toEqual({
      name: 'Camping Testdal', place: 'Testdorf', country: 'AT',
      location: { lat: 47.072801, lng: 10.962959, radiusM: 300 },
      site: { kind: 'camping' },
    });
  });
  it('keeps a typed name and town, the geofence radius and the other site facts', () => {
    const p = stopPatchFor(place, stop({ name: 'Onze plek', place: 'Eigen', location: { lat: 1, lng: 2, radiusM: 500 }, site: { amps: 16, kind: 'camperplaats' } }));
    expect(p.name).toBeUndefined();
    expect(p.place).toBeUndefined();
    expect(p.location).toEqual({ lat: 47.072801, lng: 10.962959, radiusM: 500 });
    expect(p.site).toEqual({ amps: 16, kind: 'camping' });
  });
  it('caravan_site → camperplaats; other kinds leave the site alone; unknown countries are not set', () => {
    const aire: Place = { ...place, kind: 'camperplaats' };
    expect(stopPatchFor(aire, stop()).site).toEqual({ kind: 'camperplaats' });
    const town: Place = { ...place, kind: 'town', countryCode: 'US' };
    const p = stopPatchFor(town, stop({ site: { amps: 6 } }), ['NL', 'AT']);
    expect(p.site).toBeUndefined();
    expect(p.country).toBeUndefined();
  });
});

describe('request', () => {
  it('sends only q, limit, lang and the rounded bias', () => {
    const u = new URL(photonUrl('  Stellplatz Würzburg ', { lang: 'nl', bias: { lat: 49.79123, lng: 9.95456 } }));
    expect(u.origin + u.pathname).toBe('https://photon.komoot.io/api/');
    expect(Object.fromEntries(u.searchParams)).toEqual({
      q: 'Stellplatz Würzburg', limit: '8', lang: 'default', lat: '49.79', lon: '9.95', zoom: '7', location_bias_scale: '0.3',
    });
  });
  it('without bias: no coordinates; supported languages pass through', () => {
    const u = new URL(photonUrl('Testdorf', { lang: 'de' }));
    expect([...u.searchParams.keys()].sort()).toEqual(['lang', 'limit', 'q']);
    expect(u.searchParams.get('lang')).toBe('de');
  });
  it('cache key normalises case and spacing and includes the bias', () => {
    expect(cacheKey('Camping  Test', { lang: 'nl' })).toBe(cacheKey(' camping test', { lang: 'es' }));
    expect(cacheKey('x', { lang: 'en', bias: { lat: 1.001, lng: 2 } })).toBe(cacheKey('x', { lang: 'en', bias: { lat: 1.004, lng: 2 } }));
    expect(cacheKey('x', { lang: 'en' })).not.toBe(cacheKey('x', { lang: 'de' }));
  });
});

describe('parsePlaces', () => {
  it('ranks trip countries first (in order), then Europe, then the rest; drops duplicates', () => {
    const f = (id: number, cc: string) => feature({ osm_type: 'N', osm_id: id, name: `P${id}`, countrycode: cc });
    const res = { features: [f(1, 'US'), f(2, 'FR'), f(3, 'AT'), f(4, 'DE'), f(4, 'DE'), f(5, 'AT')] };
    expect(parsePlaces(res, ['DE', 'AT']).map(p => p.name)).toEqual(['P4', 'P3', 'P5', 'P2', 'P1']);
    expect(parsePlaces({}).length).toBe(0);
  });
});

describe('biasFor', () => {
  it('uses the nearest earlier stop with a location, rounded; never anything for the first stop', () => {
    const stops = [stop({ id: 'a', location: { lat: 50.12345, lng: 8.98765 } }), stop({ id: 'b' }), stop({ id: 'c' })];
    expect(biasFor(stops, 0)).toBeNull();
    expect(biasFor(stops, 2)).toEqual({ lat: 50.12, lng: 8.99 });
  });
});

it('osmLink points at openstreetmap.org with a marker', () => {
  expect(osmLink({ lat: 47.1, lng: 11.2 })).toBe('https://www.openstreetmap.org/?mlat=47.1&mlon=11.2#map=17/47.1/11.2');
});
