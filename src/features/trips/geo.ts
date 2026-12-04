import type { GeoPoint } from '../../model/types';

const valid = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/**
 * Parse a pasted Google Maps link or plain coordinates into a GeoPoint.
 * Supports "47.1, 11.2", "47.1 11.2", ".../@47.1,11.2,15z", "?q=47.1,11.2", "ll=", "query=",
 * "!3d47.1!4d11.2" (place links) and "geo:47.1,11.2". Returns null when nothing usable is found.
 */
export function parseLocation(text: string): GeoPoint | null {
  const s = decodeURIComponent((text ?? '').trim()).replace(/\+/g, ' ');
  if (!s) return null;
  const num = String.raw`(-?\d{1,3}(?:\.\d+)?)`;
  const patterns = [
    new RegExp(String.raw`!3d${num}!4d${num}`),
    new RegExp(String.raw`@${num},\s*${num}`),
    new RegExp(String.raw`[?&](?:q|ll|query|destination|center|daddr)=${num},\s*${num}`),
    new RegExp(String.raw`geo:${num},\s*${num}`),
    new RegExp(String.raw`^${num}\s*[,; ]\s*${num}$`),
  ];
  for (const re of patterns) {
    const m = re.exec(s);
    if (m) {
      const lat = Number(m[1]), lng = Number(m[2]);
      if (valid(lat, lng)) return { lat: round(lat), lng: round(lng) };
    }
  }
  return null;
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

export const mapsLink = (p: GeoPoint) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
