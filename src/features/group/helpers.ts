/** Pure helpers for the group feature (no Firebase imports, unit-tested). */
import type { GeoPoint, MemberRole, NotificationPrefs, Profile } from '../../model/types';
import { t, type Key } from '../../i18n';

/** Lowercased, trimmed e-mail address. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** True for a syntactically valid address (any domain: invites go to any Google account, DESIGN §11a). */
export function isAllowedEmail(email: string): boolean {
  const e = normalizeEmail(email);
  const at = e.lastIndexOf('@');
  const local = e.slice(0, at);
  const domain = e.slice(at + 1);
  return /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e) && e.length <= 254
    && !local.startsWith('.') && !local.endsWith('.') && !local.includes('..')
    && !domain.split('.').some(p => p.startsWith('-') || p.endsWith('-'));
}

/** Explains what is wrong with an invite address, or null when it is fine. */
export function emailProblem(email: string): string | null {
  const e = normalizeEmail(email);
  if (!e) return t('email.empty');
  if (!e.includes('@')) return t('email.notEmail');
  if (!isAllowedEmail(e)) return t('email.invalid');
  return null;
}

/** Catalog keys of the role names and explanations. */
export const ROLE_LABEL: Record<MemberRole, Key> = { beheerder: 'role.beheerder', lid: 'role.lid', kind: 'role.kind' };
export const ROLE_HELP: Record<MemberRole, Key> = { beheerder: 'role.help.beheerder', lid: 'role.help.lid', kind: 'role.help.kind' };
/** "Als beheerder", "Als lid", … */
export const ROLE_AS: Record<MemberRole, Key> = { beheerder: 'role.as.beheerder', lid: 'role.as.lid', kind: 'role.as.kind' };

export const DEFAULT_NOTIFICATIONS: NotificationPrefs = {
  enabled: true,
  mutedMoments: [],
  quietHours: { start: '22:00', end: '07:00' },
};

/** Palette offered when recolouring a profile. */
export const PROFILE_COLORS = ['#5f6368', '#1a73e8', '#e37400', '#188038', '#a142f4', '#d93025', '#007b83', '#b06000', '#3949ab', '#c2185b'];

/** URL-safe profile id from a name, unique against `taken`. */
export function profileSlug(name: string, taken: Iterable<string>): string {
  const base = name.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'profiel';
  const set = new Set(taken);
  if (!set.has(base)) return base;
  for (let i = 2; ; i++) if (!set.has(`${base}-${i}`)) return `${base}-${i}`;
}

/** Profiles sorted with "iedereen" first, then by name. */
export function sortProfiles<T extends Profile>(ps: T[]): T[] {
  return [...ps].sort((a, b) => (a.id === 'iedereen' ? -1 : b.id === 'iedereen' ? 1 : a.name.localeCompare(b.name, 'nl')));
}

function validLatLng(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}

function dms(deg: string, min: string | undefined, sec: string | undefined, hemi: string): number {
  const v = Number(deg) + Number(min ?? 0) / 60 + Number(sec ?? 0) / 3600;
  return /[SW]/i.test(hemi) ? -v : v;
}

function round6(n: number): number { return Math.round(n * 1e6) / 1e6; }

/**
 * Coordinates from a pasted Google Maps link or plain text.
 * Understands "!3dlat!4dlng" (place pin), "?q=lat,lng" / "query=" / "ll=" / "destination=", "@lat,lng,zoom",
 * plain "lat, lng" / "lat lng" and degrees-minutes-seconds like 52°22'12"N 4°53'42"E.
 * Short links (maps.app.goo.gl) contain no coordinates: returns null.
 */
export function parseCoordinates(input: string): { lat: number; lng: number } | null {
  let s = input.trim();
  if (!s) return null;
  try { s = decodeURIComponent(s.replace(/\+/g, ' ')); } catch { /* keep as is */ }
  const num = '(-?\\d{1,3}(?:\\.\\d+)?)';
  const patterns: RegExp[] = [
    new RegExp(`!3d${num}!4d${num}`),
    new RegExp(`[?&](?:q|query|ll|sll|destination|center|daddr)=(?:loc:)?\\s*${num}\\s*,\\s*${num}`),
    new RegExp(`@${num},${num}`),
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m) { const lat = Number(m[1]), lng = Number(m[2]); if (validLatLng(lat, lng)) return { lat, lng }; }
  }
  const d = s.match(/(\d{1,3}(?:[.,]\d+)?)°\s*(?:(\d{1,2}(?:[.,]\d+)?)['′]\s*)?(?:(\d{1,2}(?:[.,]\d+)?)(?:"|″|'')\s*)?([NSZ])[\s,]+(\d{1,3}(?:[.,]\d+)?)°\s*(?:(\d{1,2}(?:[.,]\d+)?)['′]\s*)?(?:(\d{1,2}(?:[.,]\d+)?)(?:"|″|'')\s*)?([EWO])/i);
  if (d) {
    const c = (x: string | undefined) => x?.replace(',', '.');
    // Dutch: Z = zuid (south), O = oost (east).
    const lat = dms(c(d[1])!, c(d[2]), c(d[3]), d[4]!.toUpperCase() === 'Z' ? 'S' : d[4]!);
    const lng = dms(c(d[5])!, c(d[6]), c(d[7]), d[8]!.toUpperCase() === 'O' ? 'E' : d[8]!);
    if (validLatLng(lat, lng)) return { lat: round6(lat), lng: round6(lng) };
  }
  if (/^https?:/i.test(s)) return null;
  const p = s.match(new RegExp(`^${num}\\s*[,;\\s]\\s*${num}$`));
  if (p) { const lat = Number(p[1]), lng = Number(p[2]); if (validLatLng(lat, lng)) return { lat, lng }; }
  return null;
}

export function mapsUrl(p: Pick<GeoPoint, 'lat' | 'lng'>): string {
  return `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
}

export const DEFAULT_HOME_RADIUS_M = 300;
