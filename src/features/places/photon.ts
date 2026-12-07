/**
 * Place search with Photon (https://photon.komoot.io), the OpenStreetMap geocoder built for search-as-you-type.
 *
 * Usage policy of the public instance (read 2026-12-07 on photon.komoot.io and the photon README):
 * "You can use the API for your project, but please be fair — extensive usage will be throttled", no availability
 * guarantee, fine for "very occasional searches". So: debounce, a minimum length, abort stale requests and cache
 * per query (see search.ts). Nominatim is not used: its policy forbids autocomplete.
 *
 * Privacy: a request carries only the typed text, the UI language and — for a trip stop — optionally the rounded
 * (2 decimals ≈ 1 km) location of the previous stop as bias. Never the home location, never user data.
 * Pure helpers only (no React), unit-tested.
 */
import type { GeoPoint, SiteFacts, Stop } from '../../model/types';

export const PHOTON_URL = 'https://photon.komoot.io/api/';
/** Languages the public Photon instance accepts; anything else is sent as "default" (local names). */
const PHOTON_LANGS = new Set(['en', 'de', 'fr']);
export const RESULT_LIMIT = 8;

export type PlaceKind = 'camping' | 'camperplaats' | 'parking' | 'town' | 'address' | 'other';

/** One search result, already flattened from the GeoJSON feature. */
export interface Place {
  id: string;
  name: string;
  /** Town or village (city / locality / district / county, the first one present). */
  locality?: string;
  /** Country name as Photon gives it (in the requested language or local). */
  country?: string;
  /** ISO 3166-1 alpha-2, upper case. */
  countryCode?: string;
  lat: number;
  lng: number;
  kind: PlaceKind;
}

/** Photon GeoJSON (only the fields we read). */
export interface PhotonFeature {
  geometry?: { type?: string; coordinates?: [number, number] };
  properties?: {
    osm_type?: string; osm_id?: number; osm_key?: string; osm_value?: string; type?: string;
    name?: string; street?: string; housenumber?: string; postcode?: string;
    city?: string; locality?: string; district?: string; county?: string; state?: string;
    country?: string; countrycode?: string;
  };
}
export interface PhotonResponse { features?: PhotonFeature[] }

export interface PhotonParams {
  /** App language (nl/en/fr/de/es). */
  lang: string;
  /** Location bias; rounded to 2 decimals before it is sent. */
  bias?: { lat: number; lng: number } | null;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

export function photonLang(appLang: string): string {
  return PHOTON_LANGS.has(appLang) ? appLang : 'default';
}

/** The request URL: q, limit, lang and (optional) rounded lat/lon bias — nothing else. */
export function photonUrl(query: string, { lang, bias }: PhotonParams): string {
  const p = new URLSearchParams({ q: query.trim(), limit: String(RESULT_LIMIT), lang: photonLang(lang) });
  if (bias && Number.isFinite(bias.lat) && Number.isFinite(bias.lng)) {
    p.set('lat', String(round2(bias.lat)));
    p.set('lon', String(round2(bias.lng)));
    // Wide radius (≈ a region) and a moderate bias: a campsite in the next country must still be found.
    p.set('zoom', '7');
    p.set('location_bias_scale', '0.3');
  }
  return `${PHOTON_URL}?${p}`;
}

/** Cache key: same text, language and (rounded) bias → same answer. */
export function cacheKey(query: string, params: PhotonParams): string {
  const b = params.bias ? `${round2(params.bias.lat)},${round2(params.bias.lng)}` : '';
  return `${photonLang(params.lang)}|${b}|${query.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

export function placeKind(osmKey?: string, osmValue?: string, type?: string): PlaceKind {
  if (osmKey === 'tourism' && osmValue === 'camp_site') return 'camping';
  if (osmKey === 'tourism' && osmValue === 'caravan_site') return 'camperplaats';
  if (osmKey === 'amenity' && osmValue === 'parking') return 'parking';
  if (osmKey === 'place' || ['city', 'locality', 'district'].includes(type ?? '')) return 'town';
  if (osmKey === 'highway' || osmKey === 'building' || type === 'street' || (type === 'house' && !osmKey)) return 'address';
  return 'other';
}

/** GeoJSON feature → Place; null when it has no usable point. */
export function toPlace(f: PhotonFeature): Place | null {
  const c = f.geometry?.coordinates;
  const p = f.properties ?? {};
  if (!c || c.length < 2) return null;
  const [lng, lat] = c;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const kind = placeKind(p.osm_key, p.osm_value, p.type);
  const street = p.street ? [p.street, p.housenumber].filter(Boolean).join(' ') : undefined;
  const name = p.name || street || p.city || '';
  if (!name) return null;
  const town = kind === 'town' ? undefined : p.city || p.locality || p.district || p.county;
  return {
    id: `${p.osm_type ?? ''}${p.osm_id ?? `${lat},${lng}`}`,
    name,
    locality: town && town !== name ? town : undefined,
    country: p.country,
    countryCode: p.countrycode?.toUpperCase(),
    lat: round6(lat),
    lng: round6(lng),
    kind,
  };
}

/** Countries in (or near) Europe, the app's travel area: ranked after the trip countries, before the rest. */
const EUROPE = new Set(('AD AL AT BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GI GR HR HU IE IS IT LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SK SM UA VA XK')
  .split(' '));

/** Flatten and rank: trip countries first (in trip order), then Europe, then the rest; stable otherwise. */
export function parsePlaces(res: PhotonResponse, tripCountries: string[] = []): Place[] {
  const seen = new Set<string>();
  const places = (res.features ?? []).map(toPlace).filter((p): p is Place => {
    if (!p || seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
  const order = tripCountries.map(c => c.toUpperCase());
  const rank = (p: Place) => {
    const i = p.countryCode ? order.indexOf(p.countryCode) : -1;
    if (i >= 0) return i;
    return p.countryCode && EUROPE.has(p.countryCode) ? order.length : order.length + 1;
  };
  return places.map((p, i) => ({ p, i, r: rank(p) })).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.p);
}

/** Site kind from the OSM tag, only when it is obvious. */
export function siteKindOf(kind: PlaceKind): SiteFacts['kind'] | undefined {
  return kind === 'camping' || kind === 'camperplaats' ? kind : undefined;
}

/**
 * What picking a place changes on a stop: the location (keeps the geofence radius), the country (when the app knows
 * it), the site kind (campsite / motorhome site, when OSM says so), and name and town only when they are still empty.
 */
export function stopPatchFor(place: Place, stop: Stop, knownCountries?: string[]): Partial<Stop> {
  const patch: Partial<Stop> = {
    location: { lat: round6(place.lat), lng: round6(place.lng), radiusM: stop.location?.radiusM ?? 300 },
  };
  if (!stop.name.trim()) patch.name = place.name;
  if (!stop.place?.trim() && place.locality) patch.place = place.locality;
  const cc = place.countryCode;
  if (cc && (!knownCountries || knownCountries.includes(cc))) patch.country = cc;
  const kind = siteKindOf(place.kind);
  if (kind) patch.site = { ...stop.site, kind };
  return patch;
}

/** The nearest earlier stop with a location: the search bias for stop `index` (never home). */
export function biasFor(stops: Stop[], index: number): GeoPoint | null {
  for (let i = index - 1; i >= 0; i--) {
    const l = stops[i]?.location;
    if (l) return { lat: round2(l.lat), lng: round2(l.lng) };
  }
  return null;
}

/** openstreetmap.org link with a marker, to check a picked place. */
export function osmLink(p: { lat: number; lng: number }): string {
  return `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}`;
}
