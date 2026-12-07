/** Live travel documents + their offline copies. Light: the Storage SDK is only loaded to download a copy. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useCollection } from '../../lib/hooks';
import { useOnline } from '../../lib/sync';
import { P } from '../../model/paths';
import { isoDate } from '../../model/maintenance';
import { currentTripIds, offlineByDefault, type TravelDoc, type TravelDocDoc } from '../../model/documents';
import type { Trip } from '../../model/types';
import { getPins, listOffline, offlineKey, offlineSupported, pruneOffline, setPin, storeOffline } from './offline';

/** Documents of the group; `adult` false (kids) = no listener at all (the rules deny it anyway). */
export function useDocuments(g: string | null, adult: boolean) {
  return useCollection<TravelDocDoc>(g && adult ? P.documents(g) : null);
}

export interface OfflineDocs {
  supported: boolean;
  /** "Offline beschikbaar" switched on for this document (own choice or the default). */
  wanted(d: TravelDoc): boolean;
  /** A copy of the file is on this device. */
  stored(d: TravelDoc): boolean;
  setWanted(d: TravelDoc, on: boolean): void;
  /** Call after storing a copy yourself (e.g. right after viewing). */
  refresh(): void;
}

/**
 * Keeps the offline copies in line with the choices: downloads missing copies while online and removes copies
 * of documents that are no longer wanted or no longer exist. `docs` must be the complete list of the group
 * (pass `complete` false for a partial list: then nothing is removed).
 */
export function useOfflineDocs(g: string | null, docs: TravelDoc[], trips: Pick<Trip, 'id' | 'returnHome'>[], loading: boolean, complete = true): OfflineDocs {
  const supported = offlineSupported();
  const online = useOnline();
  const [pins, setPins] = useState(getPins);
  const [keys, setKeys] = useState<Set<string>>(new Set());
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick(x => x + 1), []);
  const current = useMemo(() => currentTripIds(trips, isoDate(new Date())), [trips]);

  const wanted = useCallback((d: TravelDoc) => !!d.file && (pins[d.id] ?? offlineByDefault(d, current)), [pins, current]);

  useEffect(() => {
    if (!supported) return;
    let live = true;
    void listOffline().then(k => { if (live) setKeys(new Set(k)); });
    return () => { live = false; };
  }, [supported, tick]);

  // Download what is wanted and missing; drop what is not wanted (only with the full list).
  const plan = useMemo(() => {
    if (!g || loading) return null;
    const want = docs.filter(wanted).map(d => ({ d, key: offlineKey(g, d.id, d.file!.name) }));
    return { want, keep: new Set(want.map(w => w.key)) };
  }, [g, docs, wanted, loading]);

  useEffect(() => {
    if (!supported || !plan || !g) return;
    let live = true;
    void (async () => {
      let changed = false;
      if (complete) {
        const extra = [...keys].some(k => !plan.keep.has(k));
        if (extra) { await pruneOffline(plan.keep); changed = true; }
      }
      const missing = plan.want.filter(w => !keys.has(w.key));
      if (missing.length && online) {
        const { fetchDocumentBytes } = await import('./data');
        for (const { d } of missing) {
          if (!live) return;
          try {
            await storeOffline(g, d.id, d.file!.name, await fetchDocumentBytes(g, d));
            changed = true;
          } catch (e) {
            // Only the error code: never the document.
            console.warn('Document offline bewaren mislukt', (e as { code?: string })?.code ?? 'error');
          }
        }
      }
      if (changed && live) refresh();
    })();
    return () => { live = false; };
  }, [supported, plan, keys, online, g, complete, refresh]);

  return {
    supported,
    wanted,
    stored: d => !!g && !!d.file && keys.has(offlineKey(g, d.id, d.file.name)),
    setWanted: (d, on) => { setPin(d.id, on); setPins(getPins()); },
    refresh,
  };
}
