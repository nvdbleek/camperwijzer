/**
 * Recurring own tasks of the group ("Bij elke trip"): groups/{g}/customItems/{id} (rules: match /customItems/{id}).
 * They join every trip's lists (engine: EngineInput.recurring). Turning a trip item into a recurring one and back
 * keeps the document id, so the item key (`eigen-{id}`) and its ticks stay the same.
 */
import { doc, setDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useCollection } from '../../lib/hooks';
import { P } from '../../model/paths';
import type { CustomItem, RecurringItem } from '../../model/types';
import { clean } from './tripUtils';
import { newId } from './data';

/** Most recurring tasks a group keeps (the screen stops offering "add" beyond this). */
export const RECURRING_MAX = 100;

const recurringDoc = (g: string, id: string) => doc(db, `${P.groupCustom(g)}/${id}`);
const tripCustomDoc = (g: string, t: string, id: string) => doc(db, `${P.custom(g, t)}/${id}`);

export const useRecurring = (g: string | null) => useCollection<CustomItem>(g ? P.groupCustom(g) : null);

/** The fields of a recurring task (no id, no stop binding). */
export function recurringOf(item: Omit<CustomItem, 'id'> | CustomItem): Omit<RecurringItem, 'id'> {
  return clean({
    moment: item.moment, text: item.text, profile: item.profile || 'iedereen',
    ...(item.pairText ? { pairText: item.pairText } : {}),
    created: item.created, createdBy: item.createdBy,
  });
}

export function addRecurring(g: string, item: Omit<RecurringItem, 'id'>) {
  const id = newId(P.groupCustom(g));
  return { id, written: setDoc(recurringDoc(g, id), recurringOf(item)) };
}

/** Edit text, profile, pair text or moment; created/createdBy stay. */
export function saveRecurring(g: string, item: RecurringItem) {
  const { id, ...rest } = item;
  return setDoc(recurringDoc(g, id), recurringOf(rest));
}

export function deleteRecurring(g: string, id: string) {
  return deleteDoc(recurringDoc(g, id));
}

/** "Maak vaste taak": the trip item becomes a recurring task (same id, stop binding dropped), in one batch. */
export function makeRecurring(g: string, tripId: string, item: CustomItem, by: string) {
  const b = writeBatch(db);
  b.set(recurringDoc(g, item.id), recurringOf({ ...item, created: Date.now(), createdBy: by }));
  b.delete(tripCustomDoc(g, tripId, item.id));
  return b.commit();
}

/** "Alleen deze trip": the recurring task becomes an item of this trip only (same id), in one batch. */
export function makeTripOnly(g: string, tripId: string, item: CustomItem, by: string) {
  const b = writeBatch(db);
  b.set(tripCustomDoc(g, tripId, item.id), { ...recurringOf(item), created: Date.now(), createdBy: by });
  b.delete(recurringDoc(g, item.id));
  return b.commit();
}
