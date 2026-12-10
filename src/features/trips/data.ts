/** Firestore access for the trips feature (paths from P, live hooks from lib/hooks). */
import { useMemo } from 'react';
import { collection, deleteDoc, deleteField, doc, FieldPath, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { CONTENT_ITEMS } from '../../data/items';
import { db } from '../../lib/firebase';
import { useCollection, useDoc } from '../../lib/hooks';
import { P } from '../../model/paths';
import {
  DEFAULT_PROFILES, type Assignee, type Check, type CustomItem, type Member, type Profile, type Trip,
  type TripEvent, type TripGas, type TripLoad, type TripLoadDoc, type TripPhase, type Vehicle,
} from '../../model/types';
import { clean, type PersonLite } from './tripUtils';
import { t, useLang } from '../../i18n';
import { withProfileNames } from '../../i18n/domain';

export const newId = (path: string) => doc(collection(db, path)).id;

export const useTrips = (g: string | null) => useCollection<Trip>(g ? P.trips(g) : null);
export const useTrip = (g: string | null, id: string | undefined) => useDoc<Trip>(g && id ? P.trip(g, id) : null);
export const useVehicles = (g: string | null) => useCollection<Vehicle>(g ? P.vehicles(g) : null);
export const useVehicle = (g: string | null, id: string | null | undefined) => useDoc<Vehicle>(g && id ? P.vehicle(g, id) : null);
export const useChecks = (g: string | null, t: string | undefined) => useCollection<Check>(g && t ? P.checks(g, t) : null);
export const useCustom = (g: string | null, t: string | undefined) => useCollection<CustomItem>(g && t ? P.custom(g, t) : null);

/** Profiles of the group, or the defaults when none are stored yet. */
export function useProfiles(g: string | null): Profile[] {
  const live = useCollection<Profile>(g ? P.profiles(g) : null);
  // Default profiles still named in Dutch are shown in the app language.
  const lang = useLang();
  return useMemo(() => {
    const list = live.data.length ? live.data.map(p => ({ ...p, id: p.id })) : DEFAULT_PROFILES;
    return withProfileNames(list.some(p => p.id === 'iedereen') ? list : [DEFAULT_PROFILES[0], ...list]);
  }, [live.data, lang]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useMembers(g: string | null): PersonLite[] {
  const live = useCollection<Member>(g ? P.members(g) : null);
  return useMemo(() => live.data.map(m => ({ uid: m.uid ?? m.id, name: m.name || m.email || t('role.lid'), profiles: m.profiles ?? [] })), [live.data]);
}

/* ---------------- writes ---------------- */

export async function saveTrip(g: string, trip: Trip) {
  const { id, ...rest } = trip;
  await setDoc(doc(db, P.trip(g, id)), clean(rest));
}

export async function deleteTrip(g: string, id: string) {
  await deleteDoc(doc(db, P.trip(g, id)));
}

export async function setPhase(g: string, trip: Trip, phase: TripPhase, event: { stopId: string; kind: 'enter' | 'exit' } | null, uid: string | null) {
  const writes: Promise<unknown>[] = [updateDoc(doc(db, P.trip(g, trip.id)), { phase: clean(phase) })];
  if (event) {
    const id = newId(P.events(g));
    const ev: Omit<TripEvent, 'id'> = { tripId: trip.id, stopId: event.stopId, kind: event.kind, at: Date.now(), source: 'knop', by: uid };
    writes.push(setDoc(doc(db, `${P.events(g)}/${id}`), ev));
  }
  await Promise.all(writes);
}

export async function setCheck(g: string, t: string, checkId: string, done: boolean, by: { uid: string; name: string }) {
  const data: Partial<Check> = done ? { done: true, by: by.uid, byName: by.name, at: Date.now() } : { done: false, by: null, byName: '', at: null };
  await setDoc(doc(db, P.check(g, t, checkId)), data, { merge: true });
}

/**
 * One-time tasks (ContentItem.once): ticking one on a trip records it on the camper, so later trips skip it;
 * unticking on that same trip takes it back. Adults only (the rules let kids write no vehicles).
 */
export async function syncOnce(g: string, trip: { id: string; vehicleId?: string | null }, vehicle: Pick<Vehicle, 'onceDone'> | null,
  itemKey: string, done: boolean, uid: string): Promise<void> {
  if (!trip.vehicleId) return;
  const ref = doc(db, P.vehicle(g, trip.vehicleId));
  if (done) await updateDoc(ref, new FieldPath('onceDone', itemKey), { tripId: trip.id, at: Date.now(), by: uid });
  else if (vehicle?.onceDone?.[itemKey]?.tripId === trip.id) await updateDoc(ref, new FieldPath('onceDone', itemKey), deleteField());
}

/** "Klaar" from a push notification: as syncOnce, for a check id of a one-time content task. */
export async function syncOnceFromPush(g: string, tripId: string, checkId: string, uid: string): Promise<void> {
  const key = checkId.slice(checkId.lastIndexOf(':') + 1);
  if (!CONTENT_ITEMS.some(i => i.key === key && i.once)) return;
  const trip = await getDoc(doc(db, P.trip(g, tripId)));
  const vehicleId = (trip.data() as Trip | undefined)?.vehicleId;
  if (vehicleId) await syncOnce(g, { id: tripId, vehicleId }, null, key, true, uid);
}

export async function setClaim(g: string, t: string, checkId: string, by: { uid: string; name: string } | null) {
  await setDoc(doc(db, P.check(g, t, checkId)), { claimedBy: by?.uid ?? null, claimedName: by?.name ?? null }, { merge: true });
}

/** Override (or reset with null) the assignee of an item for the whole trip. */
export async function setAssignment(g: string, t: string, itemKey: string, a: Assignee | null) {
  await updateDoc(doc(db, P.trip(g, t)), new FieldPath('assignments', itemKey), a ? clean(a) : deleteField());
}

export async function addCustom(g: string, t: string, item: Omit<CustomItem, 'id'>) {
  const id = newId(P.custom(g, t));
  await setDoc(doc(db, `${P.custom(g, t)}/${id}`), clean(item));
  return id;
}

export async function deleteCustom(g: string, t: string, id: string) {
  await deleteDoc(doc(db, `${P.custom(g, t)}/${id}`));
}

/** Gas bottle state of the trip (only this field, so a concurrent trip edit is not overwritten). */
export async function setGas(g: string, t: string, gas: TripGas) {
  await updateDoc(doc(db, P.trip(g, t)), { gas: clean(gas) });
}

/** Weight plan of the trip (trips/{id}/load/plan), shared by the family. */
export const useLoadPlan = (g: string | null, t: string | undefined) => useDoc<TripLoadDoc>(g && t ? P.load(g, t) : null);

/** Save the weight plan (replaces it), stamped with who saved it. */
export async function saveLoad(g: string, t: string, load: TripLoad, uid: string) {
  const data: TripLoadDoc = { ...clean(load), by: uid, at: Date.now() };
  await setDoc(doc(db, P.load(g, t)), data);
}

/** Back to the defaults. */
export async function deleteLoad(g: string, t: string) {
  await deleteDoc(doc(db, P.load(g, t)));
}
