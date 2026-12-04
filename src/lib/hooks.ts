import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, type QueryConstraint } from 'firebase/firestore';
import { db } from './firebase';

export interface Live<T> { data: T; loading: boolean; error: string | null }

/** Live Firestore document; data is null when missing. `path` null = skip. */
export function useDoc<T>(path: string | null): Live<(T & { id: string }) | null> {
  const [s, set] = useState<Live<(T & { id: string }) | null>>({ data: null, loading: !!path, error: null });
  useEffect(() => {
    if (!path) { set({ data: null, loading: false, error: null }); return; }
    return onSnapshot(doc(db, path),
      d => set({ data: d.exists() ? ({ id: d.id, ...(d.data() as T) }) : null, loading: false, error: null }),
      e => set({ data: null, loading: false, error: e.code }));
  }, [path]);
  return s;
}

/** Live Firestore collection. `path` null = skip. */
export function useCollection<T>(path: string | null, ...constraints: QueryConstraint[]): Live<(T & { id: string })[]> {
  const [s, set] = useState<Live<(T & { id: string })[]>>({ data: [], loading: !!path, error: null });
  useEffect(() => {
    if (!path) { set({ data: [], loading: false, error: null }); return; }
    return onSnapshot(query(collection(db, path), ...constraints),
      snap => set({ data: snap.docs.map(d => ({ id: d.id, ...(d.data() as T) })), loading: false, error: null }),
      e => set({ data: [], loading: false, error: e.code }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  return s;
}
