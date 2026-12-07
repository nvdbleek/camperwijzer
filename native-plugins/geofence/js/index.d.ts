/**
 * Geofence: Android-geofences rond thuis en de stops van een trip (DESIGN §8.2).
 * Bij binnenrijden/wegrijden schrijft de native kant zelf een TripEvent naar Firestore
 * (groups/{groupId}/events/{autoId}) en toont direct een lokale melding — ook als de app dicht is.
 * Op het web wijzen alle methodes af met code 'UNAVAILABLE'.
 */

export type PermissionValue = 'granted' | 'denied' | 'prompt';

export interface GeofencePermissions {
  /** Voorgrondlocatie (nauwkeurig). */
  location: PermissionValue;
  /** "Altijd toestaan" (achtergrondlocatie), nodig voor geofences. */
  background: PermissionValue;
  /** Meldingen tonen (Android 13+); daaronder altijd 'granted'. */
  notifications: PermissionValue;
}

export interface GeofenceRegion {
  /** 'home' of het stop-id. */
  id: string;
  lat: number;
  lng: number;
  radiusM: number;
  /** Naam voor de lokale melding ("Aangekomen bij …"). Optioneel. */
  name?: string;
}

export interface SetRegionsOptions {
  groupId: string;
  tripId: string;
  regions: GeofenceRegion[];
}

export interface GeofenceStatus extends GeofencePermissions {
  /** Aantal geregistreerde geofences (0 = niets actief). */
  regions: number;
  groupId: string | null;
  tripId: string | null;
}

export interface GeofencePlugin {
  /** Vraagt eerst voorgrond-, dan achtergrondlocatie ("Altijd toestaan") en op Android 13+ meldingen. */
  requestPermissions(): Promise<GeofencePermissions>;
  checkPermissions(): Promise<GeofencePermissions>;
  /** Vervangt alle geofences; blijft bewaard over herstart en app-update heen. */
  setRegions(options: SetRegionsOptions): Promise<GeofenceStatus>;
  /** Verwijdert alle geofences en de bewaarde configuratie. */
  clear(): Promise<void>;
  getStatus(): Promise<GeofenceStatus>;
  /** Opent de app-instellingen van Android (na een eerdere weigering). */
  openSettings(): Promise<void>;
  /**
   * Opent een reisdocument met de systeemviewer (PDF-app, galerij). `data` = base64 zonder data:-prefix.
   * Het bestand staat tijdelijk in de cache-map van de app (hooguit één tegelijk). Fout 'NO_VIEWER' als er
   * geen app is die het type opent.
   */
  openDocument(options: { data: string; mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' }): Promise<void>;
  /** Wist die tijdelijke kopie (bij uitloggen). */
  clearDocuments(): Promise<void>;
}

export declare const Geofence: GeofencePlugin;
