/**
 * Travel documents ("Documenten bij de hand"): metadata in Firestore groups/{g}/documents/{id}, the file
 * (PDF/JPEG/PNG ≤ 10 MB) in Cloud Storage groups/{g}/documents/{id}/{file.name}. Adults only (firestore.rules,
 * storage.rules). Pure helpers, no Firebase import.
 */
import { daysUntil } from './maintenance';
import type { Millis, Trip } from './types';

export const DOC_TYPES = ['kenteken', 'verzekering', 'pechhulp', 'reisverzekering', 'vignet', 'camping', 'acsi', 'veerboot', 'aanrijding', 'overig'] as const;
export type DocType = (typeof DOC_TYPES)[number];

/** Types that belong to the camper rather than to one trip (offline by default, shown on every trip). */
export const VEHICLE_DOC_TYPES: readonly DocType[] = ['kenteken', 'verzekering', 'pechhulp'];
/** Types that belong to every trip without a link: camper documents plus the travel insurance (and EHIC). */
export const EVERY_TRIP_DOC_TYPES: readonly DocType[] = [...VEHICLE_DOC_TYPES, 'reisverzekering'];
/** Types that can name a country (vignettes and toll: the vignette tasks check for one of that country). */
export const COUNTRY_DOC_TYPES: readonly DocType[] = ['vignet'];

export const DOC_MIME = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export type DocMime = (typeof DOC_MIME)[number];
const EXT: Record<DocMime, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };

export const DOC_MAX_BYTES = 10 * 1024 * 1024;
export const DOC_LIMITS = { title: 80, note: 1000, url: 500 } as const;
/** "Verloopt binnenkort": within this many days. */
export const DOC_SOON_DAYS = 30;

export interface DocFile { name: string; type: DocMime; size: number }

export interface TravelDoc {
  id: string;
  title: string;
  type: DocType;
  vehicleId?: string;
  tripId?: string;
  /** YYYY-MM-DD */
  expires?: string;
  /** ISO country code, for COUNTRY_DOC_TYPES (e.g. "AT" for an Austrian vignette). */
  country?: string;
  note?: string;
  /** https link (e.g. the European accident report form). */
  url?: string;
  /** Absent = note-only document. Immutable: a new file means a new document. */
  file?: DocFile;
  createdBy: string;
  created: Millis;
  /** Last editor and time. */
  by: string;
  at: Millis;
}

export type TravelDocDoc = Omit<TravelDoc, 'id'>;

export function isDocMime(t: string): t is DocMime {
  return (DOC_MIME as readonly string[]).includes(t);
}

/** Why a picked file can't be stored, or null when it's fine. */
export function checkFile(f: { type: string; size: number }): 'type' | 'size' | 'empty' | null {
  if (!isDocMime(f.type)) return 'type';
  if (f.size <= 0) return 'empty';
  if (f.size > DOC_MAX_BYTES) return 'size';
  return null;
}

/** File metadata for an upload. The stored name never contains the user's file name (privacy). */
export function docFileFor(f: { type: string; size: number }): DocFile {
  if (checkFile(f)) throw new Error('invalid file');
  const type = f.type as DocMime;
  return { name: `document.${EXT[type]}`, type, size: f.size };
}

/** Cloud Storage path of the file of a document. */
export const docFilePath = (g: string, id: string, name: string) => `groups/${g}/documents/${id}/${name}`;

export function isHttpsUrl(s: string): boolean {
  return /^https:\/\/[^ ]+$/.test(s) && s.length <= DOC_LIMITS.url;
}

export type ExpiryState = 'verlopen' | 'binnenkort' | 'ok' | 'none';

export function expiryState(expires: string | undefined, today: string, soonDays = DOC_SOON_DAYS): ExpiryState {
  if (!expires) return 'none';
  const d = daysUntil(expires, today);
  if (d === null) return 'none';
  if (d < 0) return 'verlopen';
  if (d <= soonDays) return 'binnenkort';
  return 'ok';
}

/** Trips that are under way or still to come (return date not past). */
export function currentTripIds(trips: Pick<Trip, 'id' | 'returnHome'>[], today: string): Set<string> {
  return new Set(trips.filter(t => !t.returnHome || t.returnHome.slice(0, 10) >= today).map(t => t.id));
}

/** Default for "Offline beschikbaar": camper documents and documents of a current/upcoming trip. */
export function offlineByDefault(d: Pick<TravelDoc, 'vehicleId' | 'tripId' | 'type'>, currentTrips: Set<string>): boolean {
  if (d.vehicleId || EVERY_TRIP_DOC_TYPES.includes(d.type)) return true;
  return !!d.tripId && currentTrips.has(d.tripId);
}

/** Documents for a trip screen: linked to the trip, to its camper, or camper documents without a link. */
export function docsForTrip(docs: TravelDoc[], trip: Pick<Trip, 'id' | 'vehicleId'>): TravelDoc[] {
  return docs.filter(d => d.tripId === trip.id
    || (!d.tripId && ((trip.vehicleId && d.vehicleId === trip.vehicleId) || (!d.vehicleId && EVERY_TRIP_DOC_TYPES.includes(d.type)))));
}

/** What the checklist engine needs to know about a document (ItemCondition.documentMissing). */
export type DocFacts = Pick<TravelDoc, 'type' | 'tripId' | 'vehicleId' | 'expires' | 'country'>;

/**
 * Is there a stored document of `type` for this trip that is valid until the return date? Counts documents of
 * the trip, of its camper, and unlinked ones (an unlinked vignette or insurance counts for every trip).
 */
export function hasValidDoc(docs: DocFacts[], trip: Pick<Trip, 'id' | 'vehicleId' | 'returnHome'>, type: DocType, country?: string): boolean {
  const until = (trip.returnHome ?? '').slice(0, 10);
  return docs.some(d => d.type === type
    && (!country || d.country === country)
    && (d.tripId ? d.tripId === trip.id : !d.vehicleId || d.vehicleId === trip.vehicleId)
    && (!d.expires || !until || d.expires >= until));
}
