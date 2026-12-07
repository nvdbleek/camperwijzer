/** Writes a trip copy (tripCopy.ts): the trip, its own items and shopping list in as few batches as possible. */
import { doc, writeBatch } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { P } from '../../model/paths';
import { clean } from './tripUtils';
import { newId } from './data';
import { buildTripCopy, type CopyOptions, type CopySource, type TripCopy } from './tripCopy';

/** Writes per batch (Firestore allows 500; stay below for safety). */
const BATCH = 450;

/** Fresh Firestore ids for a new trip in group `g` (sub-document ids are unique per trip anyway). */
export function copyIds(g: string) {
  return (kind: 'trip' | 'custom' | 'shopping') => newId(kind === 'trip' ? P.trips(g) : `${P.trips(g)}/x/${kind}`);
}

/**
 * Builds and writes the copy. Returns the new trip id at once and `written` for the server confirmation
 * (offline the batches stay queued: callers should not wait on it, see lib/sync).
 * A normal trip fits in one batch (trip first); a very long shopping list spills into more.
 */
export function copyTrip(g: string, src: CopySource, opts: CopyOptions, by: string): { id: string; copy: TripCopy; written: Promise<void> } {
  const copy = buildTripCopy(src, opts, copyIds(g), by, Date.now());
  const { id, ...trip } = copy.trip;
  const writes: [string, object][] = [
    [P.trip(g, id), clean(trip)],
    ...copy.custom.map(({ id: cid, ...c }) => [`${P.custom(g, id)}/${cid}`, clean(c)] as [string, object]),
    ...copy.shopping.map(({ id: sid, ...s }) => [`${P.shopping(g, id)}/${sid}`, clean(s)] as [string, object]),
  ];
  const commits: Promise<void>[] = [];
  for (let i = 0; i < writes.length; i += BATCH) {
    const b = writeBatch(db);
    for (const [path, data] of writes.slice(i, i + BATCH)) b.set(doc(db, path), data);
    commits.push(b.commit());
  }
  return { id, copy, written: Promise.all(commits).then(() => undefined) };
}
