/** Firestore access for the trips feature (paths from P, live hooks from lib/hooks). */
import { useMemo } from 'react';
import { collection, deleteDoc, deleteField, doc, FieldPath, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useCollection, useDoc } from '../../lib/hooks';
import { P } from '../../model/paths';
import {
  DEFAULT_PROFILES, type Assignee, type Check, type CustomItem, type Member, type Profile, type Trip,
  type TripEvent, type TripPhase, type Vehicle,
} from '../../model/types';
import { CONTENT_ITEMS, COUNTRIES } from '../../data';
import { countryTodoItems } from '../../engine';
import { clean, type PersonLite } from './tripUtils';

export const newId = (path: string) => doc(collection(db, path)).id;

/** Content items + country todos, computed once. */
export function useContent() {
  return useMemo(() => {
    const keys = new Set(CONTENT_ITEMS.map(i => i.key));
    return [...CONTENT_ITEMS, ...countryTodoItems(COUNTRIES).filter(i => !keys.has(i.key))];
  }, []);
}

export const useTrips = (g: string | null) => useCollection<Trip>(g ? P.trips(g) : null);
export const useTrip = (g: string | null, id: string | undefined) => useDoc<Trip>(g && id ? P.trip(g, id) : null);
export const useVehicles = (g: string | null) => useCollection<Vehicle>(g ? P.vehicles(g) : null);
export const useVehicle = (g: string | null, id: string | null | undefined) => useDoc<Vehicle>(g && id ? P.vehicle(g, id) : null);
export const useChecks = (g: string | null, t: string | undefined) => useCollection<Check>(g && t ? P.checks(g, t) : null);
export const useCustom = (g: string | null, t: string | undefined) => useCollection<CustomItem>(g && t ? P.custom(g, t) : null);

/** Profiles of the group, or the defaults when none are stored yet. */
export function useProfiles(g: string | null): Profile[] {
  const live = useCollection<Profile>(g ? P.profiles(g) : null);
  return useMemo(() => {
    const list = live.data.length ? live.data.map(p => ({ ...p, id: p.id })) : DEFAULT_PROFILES;
    return list.some(p => p.id === 'iedereen') ? list : [DEFAULT_PROFILES[0], ...list];
  }, [live.data]);
}

export function useMembers(g: string | null): PersonLite[] {
  const live = useCollection<Member>(g ? P.members(g) : null);
  return useMemo(() => live.data.map(m => ({ uid: m.uid ?? m.id, name: m.name || m.email || 'Lid', profiles: m.profiles ?? [] })), [live.data]);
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
