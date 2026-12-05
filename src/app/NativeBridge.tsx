import { useEffect, useMemo, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCollection, useDoc } from '../lib/hooks';
import { deviceLabel, tokenId } from '../lib/messaging';
import { P } from '../model/paths';
import type { FcmToken, GeoPoint, Trip } from '../model/types';
import { PERMISSIONS_CHANGED, isNative, registerNativePush, syncGeofences } from '../native';
import { useSession } from './session';

/** The trip geofences should follow: one under way, else the next one that hasn't finished. */
export function activeTrip(trips: Trip[]): Trip | null {
  const open = trips.filter(t => t.phase?.kind !== 'thuis');
  const underway = open.find(t => t.phase?.kind === 'onderweg' || t.phase?.kind === 'op-stop');
  if (underway) return underway;
  return open.filter(t => t.depart).sort((a, b) => a.depart.localeCompare(b.depart))[0] ?? null;
}

/** Android-only glue (DESIGN §8.2): native push token, geofences for the active trip. No-op on web. */
export function NativeBridge() {
  const native = isNative();
  const { user, groupId } = useSession();
  const tripsLive = useCollection<Trip>(native && groupId ? P.trips(groupId) : null);
  const homeLive = useDoc<GeoPoint>(native && groupId ? P.home(groupId) : null);
  const trips = tripsLive.data;
  const home = homeLive.data;
  // Only sync once both have really loaded: an empty list while loading would clear the geofences.
  const ready = !tripsLive.loading && !homeLive.loading && !tripsLive.error && !homeLive.error;
  const trip = useMemo(() => activeTrip(trips), [trips]);

  // Register for push now, and again when permissions may have changed (e.g. notifications allowed later).
  const [permTick, setPermTick] = useState(0);
  useEffect(() => {
    if (!native) return;
    const bump = () => setPermTick(t => t + 1);
    window.addEventListener(PERMISSIONS_CHANGED, bump);
    return () => window.removeEventListener(PERMISSIONS_CHANGED, bump);
  }, [native]);
  useEffect(() => {
    if (!native || !user) return;
    let off: (() => void) | undefined;
    let cancelled = false;
    void registerNativePush(async token => {
      const data: FcmToken = { token, platform: 'android', device: deviceLabel(), lastSeen: Date.now() };
      await setDoc(doc(db, P.tokens(user.uid), await tokenId(token)), data);
    }).then(f => { if (cancelled) f(); else off = f; });
    return () => { cancelled = true; off?.(); };
  }, [native, user, permTick]);

  useEffect(() => {
    if (!native || !groupId || !ready) return;
    void syncGeofences(groupId, trip, home ? { lat: home.lat, lng: home.lng, radiusM: home.radiusM } : null);
  }, [native, groupId, trip, home, ready]);

  return null;
}
