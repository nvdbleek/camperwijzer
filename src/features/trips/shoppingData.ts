/** Firestore access for the shared shopping list of a trip (rules: match /shopping/{id}). */
import { deleteDoc, deleteField, doc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useCollection } from '../../lib/hooks';
import { P } from '../../model/paths';
import type { ShoppingItem } from '../../model/shopping';
import { newId } from './data';

type Who = { uid: string; name: string };
const itemDoc = (g: string, t: string, id: string) => doc(db, `${P.shopping(g, t)}/${id}`);

export const useShopping = (g: string | null, t: string | undefined) =>
  useCollection<ShoppingItem>(g && t ? P.shopping(g, t) : null);

/**
 * Adds an item. Returns the new id right away; the write itself is queued by Firestore (offline-friendly),
 * so callers should not block the UI on `written`.
 */
export function addShopping(g: string, t: string, item: { text: string; qty?: string; category?: string; stopId?: string }, by: Who) {
  const id = newId(P.shopping(g, t));
  const data: Omit<ShoppingItem, 'id'> = {
    text: item.text,
    ...(item.qty ? { qty: item.qty } : {}),
    ...(item.category ? { category: item.category } : {}),
    ...(item.stopId ? { stopId: item.stopId } : {}),
    done: false,
    createdBy: by.uid,
    created: Date.now(),
  };
  return { id, written: setDoc(itemDoc(g, t, id), data) };
}

export function setShoppingDone(g: string, t: string, id: string, done: boolean, by: Who) {
  return updateDoc(itemDoc(g, t, id), done
    ? { done: true, by: by.uid, byName: by.name, at: Date.now() }
    : { done: false, by: null, byName: null, at: null });
}

export function setShoppingClaim(g: string, t: string, id: string, by: Who | null) {
  return updateDoc(itemDoc(g, t, id), { claimedBy: by?.uid ?? null, claimedName: by?.name ?? null });
}

/** Edit the content (creator or non-kid). Empty optional fields are removed. */
export function editShopping(g: string, t: string, id: string, v: { text: string; qty?: string; category?: string; stopId?: string }) {
  return updateDoc(itemDoc(g, t, id), {
    text: v.text,
    qty: v.qty || deleteField(),
    category: v.category || deleteField(),
    stopId: v.stopId || deleteField(),
  });
}

export function deleteShopping(g: string, t: string, id: string) {
  return deleteDoc(itemDoc(g, t, id));
}

/** "Afgevinkte wissen" (non-kids): delete the given items in batches of ≤ 400. */
export async function clearShopping(g: string, t: string, ids: string[]) {
  for (let i = 0; i < ids.length; i += 400) {
    const b = writeBatch(db);
    for (const id of ids.slice(i, i + 400)) b.delete(itemDoc(g, t, id));
    await b.commit();
  }
}
