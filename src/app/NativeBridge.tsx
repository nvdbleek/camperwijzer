import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCollection, useDoc } from '../lib/hooks';
import { deviceLabel, tokenId } from '../lib/messaging';
import { P } from '../model/paths';
import type { FcmToken, GeoPoint, Trip } from '../model/types';
import { initNative, isNative, registerNativePush, syncGeofences } from '../native';
import { useSession } from './session';

/** The trip geofences should follow: one under way, else the next one that hasn't finished. */
export function activeTrip(trips: Trip[]): Trip | null {
  const open = trips.filter(t => t.phase?.kind !== 'thuis');
  const underway = open.find(t => t.phase?.kind === 'onderweg' || t.phase?.kind === 'op-stop');
  if (underway) return underway;
  return open.filter(t => t.depart).sort((a, b) => a.depart.localeCompare(b.depart))[0] ?? null;
}

/** Android-only glue (DESIGN §8.2): back button/splash, native push token, geofences for the active trip. No-op on web. */
export function NativeBridge() {
  const native = isNative();
  const navigate = useNavigate();
  const { user, groupId } = useSession();
  const trips = useCollection<Trip>(native && groupId ? P.trips(groupId) : null).data;
  const home = useDoc<GeoPoint>(native && groupId ? P.home(groupId) : null).data;
  const trip = useMemo(() => activeTrip(trips), [trips]);

  useEffect(() => { if (native) void initNative(path => navigate(path)); }, [native, navigate]);

  useEffect(() => {
    if (!native || !user) return;
    let off: (() => void) | undefined;
    void registerNativePush(async token => {
      const data: FcmToken = { token, platform: 'android', device: deviceLabel(), lastSeen: Date.now() };
      await setDoc(doc(db, P.tokens(user.uid), await tokenId(token)), data);
    }).then(f => { off = f; });
    return () => off?.();
  }, [native, user]);

  useEffect(() => {
    if (!native || !groupId) return;
    void syncGeofences(groupId, trip, home ? { lat: home.lat, lng: home.lng, radiusM: home.radiusM } : null);
  }, [native, groupId, trip, home]);

  return null;
}
