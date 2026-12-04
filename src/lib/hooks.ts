import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, type FirestoreError, type QueryConstraint } from 'firebase/firestore';
import { db } from './firebase';

export interface Live<T> { data: T; loading: boolean; error: string | null }

/**
 * Right after a write that grants access (create group, accept invite) the client already sees the
 * new state locally, but the server may not have committed it yet: a listener opened in that gap gets
 * permission-denied and Firestore ends it. Resubscribe a few times with a short backoff.
 */
const RETRY_MS = [300, 800, 2000, 5000, 10000];

function useRetry(path: string | null) {
  const [attempt, setAttempt] = useState(0);
  useEffect(() => setAttempt(0), [path]);
  const onError = (e: FirestoreError, fail: () => void) => {
    if (e.code === 'permission-denied' && attempt < RETRY_MS.length) {
      const t = setTimeout(() => setAttempt(a => a + 1), RETRY_MS[attempt]);
      return () => clearTimeout(t);
    }
    fail();
    return undefined;
  };
  return { attempt, onError };
}

/** Live Firestore document; data is null when missing. `path` null = skip. */
export function useDoc<T>(path: string | null): Live<(T & { id: string }) | null> {
  const [s, set] = useState<Live<(T & { id: string }) | null>>({ data: null, loading: !!path, error: null });
  const { attempt, onError } = useRetry(path);
  useEffect(() => {
    if (!path) { set({ data: null, loading: false, error: null }); return; }
    let cancelRetry: (() => void) | undefined;
    const off = onSnapshot(doc(db, path),
      d => set({ data: d.exists() ? ({ id: d.id, ...(d.data() as T) }) : null, loading: false, error: null }),
      e => { cancelRetry = onError(e, () => set({ data: null, loading: false, error: e.code })); });
    return () => { off(); cancelRetry?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, attempt]);
  return s;
}

/** Live Firestore collection. `path` null = skip. */
export function useCollection<T>(path: string | null, ...constraints: QueryConstraint[]): Live<(T & { id: string })[]> {
  const [s, set] = useState<Live<(T & { id: string })[]>>({ data: [], loading: !!path, error: null });
  const { attempt, onError } = useRetry(path);
  useEffect(() => {
    if (!path) { set({ data: [], loading: false, error: null }); return; }
    let cancelRetry: (() => void) | undefined;
    const off = onSnapshot(query(collection(db, path), ...constraints),
      snap => set({ data: snap.docs.map(d => ({ id: d.id, ...(d.data() as T) })), loading: false, error: null }),
      e => { cancelRetry = onError(e, () => set({ data: [], loading: false, error: e.code })); });
    return () => { off(); cancelRetry?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, attempt]);
  return s;
}
