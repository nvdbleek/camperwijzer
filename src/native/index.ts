/**
 * Brug naar de Android-app (Capacitor, DESIGN §2a en §8.2). Op het web is alles een no-op,
 * zodat de web-app deze functies zonder voorwaarden kan aanroepen. Zie docs/android.md.
 */
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { GoogleAuthProvider, type OAuthCredential } from 'firebase/auth';
import type { GeoPoint, Trip } from '../model/types';
import type { GeofenceRegion, GeofenceStatus } from '@camperwijzer/geofence';

/** Standaardstraal van een geofence (DESIGN §8.2). */
export const DEFAULT_RADIUS_M = 300;

export function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

/** Pad binnen de app uit een deeplink (https://camperwijzer.bleeken.eu/trips/x → /trips/x). */
function pathOf(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url, 'https://camperwijzer.bleeken.eu');
    return u.pathname + u.search + u.hash;
  } catch {
    return null;
  }
}

/**
 * Eenmalig bij het opstarten (na de eerste render): terugknop, systeembalken, splash,
 * en deeplinks uit meldingen. `navigate` is de navigate-functie van React Router.
 */
let started = false;
export async function initNative(navigate: (path: string) => void): Promise<void> {
  if (!isNative() || started) return;
  started = true;
  try {
    await setupNative(navigate);
  } finally {
    // Never leave the splash up, even if a listener could not be registered.
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => {});
  }
}

async function setupNative(navigate: (path: string) => void): Promise<void> {
  const [{ App }, { StatusBar, Style }, { FirebaseMessaging }] = await Promise.all([
    import('@capacitor/app'),
    import('@capacitor/status-bar'),
    import('@capacitor-firebase/messaging'),
  ]);

  // Terugknop: terug in de geschiedenis, of de app sluiten op het beginscherm.
  await App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else void App.exitApp();
  });

  // Statusbalk-iconen volgen licht/donker (achtergrond is edge-to-edge, zie capacitor.config.ts).
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  const applyStyle = () => StatusBar.setStyle({ style: dark.matches ? Style.Dark : Style.Light }).catch(() => {});
  void applyStyle();
  dark.addEventListener('change', () => void applyStyle());

  // Deeplinks: geofence-meldingen (Intent met URL) en FCM-meldingen (data.link).
  await App.addListener('appUrlOpen', ({ url }) => {
    const p = pathOf(url);
    if (p) navigate(p);
  });
  const launch = await App.getLaunchUrl();
  const launchPath = pathOf(launch?.url);
  if (launchPath) navigate(launchPath);
  await FirebaseMessaging.addListener('notificationActionPerformed', ({ notification }) => {
    const data = (notification.data ?? {}) as Record<string, unknown>;
    const p = pathOf((data.link ?? data.url ?? data.path) as string | undefined);
    if (p) navigate(p);
  });
}

/**
 * Native Google-inlog (accountkiezer van Android). Geeft een credential terug voor
 * `signInWithCredential(auth, cred)` in de web-SDK. Ook de native Firebase-SDK is daarna
 * ingelogd; die heeft de geofence-plugin nodig om gebeurtenissen te schrijven.
 */
export async function nativeGoogleSignIn(): Promise<OAuthCredential> {
  if (!isNative()) throw new Error('nativeGoogleSignIn werkt alleen in de Android-app');
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  const res = await FirebaseAuthentication.signInWithGoogle({
    customParameters: [{ key: 'prompt', value: 'select_account' }],
  });
  const idToken = res.credential?.idToken;
  if (!idToken) throw new Error('Google-inlog gaf geen idToken terug');
  return GoogleAuthProvider.credential(idToken, res.credential?.accessToken);
}

/** Opens a travel document (PDF/image) with the Android system viewer (own plugin, temp file in the app cache). */
export async function openNativeDocument(blob: Blob, mimeType: 'application/pdf' | 'image/jpeg' | 'image/png'): Promise<void> {
  const { Geofence } = await import('@camperwijzer/geofence');
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error ?? new Error('read failed'));
    r.readAsDataURL(blob);
  });
  await Geofence.openDocument({ data, mimeType });
}

/** Native uitloggen (naast signOut van de web-SDK) en geofences opruimen. */
export async function nativeSignOut(): Promise<void> {
  if (!isNative()) return;
  const [{ FirebaseAuthentication }, { Geofence }] = await Promise.all([
    import('@capacitor-firebase/authentication'),
    import('@camperwijzer/geofence'),
  ]);
  lastRegionsKey = null;
  await Geofence.clear().catch(() => {});
  await Geofence.clearDocuments().catch(() => {});
  await FirebaseAuthentication.signOut();
}

/** Thuis + stops met locatie → geofence-regio's. Puur; ook bruikbaar in tests. */
export function tripRegions(trip: Trip, home: GeoPoint | null | undefined): GeofenceRegion[] {
  const regions: GeofenceRegion[] = [];
  if (home) regions.push({ id: 'home', lat: home.lat, lng: home.lng, radiusM: home.radiusM ?? DEFAULT_RADIUS_M, name: 'thuis' });
  for (const s of trip.stops) {
    if (!s.location) continue;
    regions.push({ id: s.id, lat: s.location.lat, lng: s.location.lng, radiusM: s.location.radiusM ?? DEFAULT_RADIUS_M, name: s.name });
  }
  return regions;
}

let lastRegionsKey: string | null = null;

/**
 * Zet de geofences voor de actieve trip (thuis + stops). Aanroepen als de actieve trip, zijn stops
 * of de thuislocatie wijzigen; ongewijzigde invoer doet niets. Een afgelopen trip (fase 'thuis')
 * of `trip = null` ruimt de geofences van die trip op. Gooit nooit; geeft de status terug (of null).
 */
export async function syncGeofences(
  groupId: string,
  trip: Trip | null,
  home: GeoPoint | null | undefined,
): Promise<GeofenceStatus | null> {
  if (!isNative()) return null;
  const { Geofence } = await import('@camperwijzer/geofence');
  try {
    if (!trip || trip.phase.kind === 'thuis') {
      const st = await Geofence.getStatus();
      if (st.groupId === groupId && (!trip || st.tripId === trip.id)) {
        await Geofence.clear();
        lastRegionsKey = null;
      }
      return await Geofence.getStatus();
    }
    const regions = tripRegions(trip, home);
    const key = JSON.stringify([groupId, trip.id, regions]);
    if (key === lastRegionsKey) return await Geofence.getStatus();
    const st = await Geofence.setRegions({ groupId, tripId: trip.id, regions });
    lastRegionsKey = key;
    return st;
  } catch (e) {
    console.warn('[geofence]', e);
    return null;
  }
}

/** Vraagt locatie (ook "Altijd toestaan") en meldingen. Bijv. achter een knop in Instellingen. */
export async function requestLocationPermissions() {
  if (!isNative()) return null;
  const { Geofence } = await import('@camperwijzer/geofence');
  return Geofence.requestPermissions();
}

/** Opent de Android-instellingen van de app, voor toestemmingen die eerder zijn geweigerd. */
export async function openAppSettings(): Promise<void> {
  if (!isNative()) return;
  const { Geofence } = await import('@camperwijzer/geofence');
  await Geofence.openSettings();
}

/** Seintje dat toestemmingen kunnen zijn gewijzigd (NativeBridge registreert dan opnieuw voor push). */
export const PERMISSIONS_CHANGED = 'cw:permissions-changed';

export async function geofenceStatus(): Promise<GeofenceStatus | null> {
  if (!isNative()) return null;
  const { Geofence } = await import('@camperwijzer/geofence');
  return Geofence.getStatus().catch(() => null);
}

/**
 * Pushmeldingen die binnenkomen terwijl de app open is: Android toont die zelf niet,
 * de app laat ze zien als snackbar (zelfde als op het web).
 */
export async function onNativeForegroundPush(
  cb: (d: { title?: string; body?: string; url?: string; checkId?: string; checks?: string }) => void,
): Promise<() => void> {
  if (!isNative()) return () => {};
  const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
  const handle = await FirebaseMessaging.addListener('notificationReceived', ({ notification }) => {
    const data = (notification.data ?? {}) as Record<string, string | undefined>;
    cb({ title: notification.title ?? data.title, body: notification.body ?? data.body, url: data.url ?? data.link, checkId: data.checkId, checks: data.checks });
  });
  return () => void handle.remove();
}

/**
 * Native pushmeldingen (FCM). Vraagt toestemming, geeft het token door en ook latere vernieuwingen.
 * `onToken` slaat het op als users/{uid}/tokens/{token} met platform 'android'.
 * Geeft een functie terug die de luisteraar weer opruimt.
 */
export async function registerNativePush(
  onToken: (token: string, platform: 'android') => void | Promise<void>,
): Promise<() => void> {
  if (!isNative()) return () => {};
  const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
  const perm = await FirebaseMessaging.requestPermissions();
  if (perm.receive !== 'granted') return () => {};
  const handle: PluginListenerHandle = await FirebaseMessaging.addListener('tokenReceived', ({ token }) => {
    void onToken(token, 'android');
  });
  const { token } = await FirebaseMessaging.getToken();
  if (token) await onToken(token, 'android');
  return () => void handle.remove();
}
