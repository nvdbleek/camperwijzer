/**
 * groups/{g}/events/{id} (DESIGN §8.2): location (and button) events from the phones.
 * - dedupe: the same trip/stop/direction within 10 minutes counts once (several phones in the camper);
 * - phase: only 'locatie' events move the phase here (buttons already set it in the app);
 * - exit with open take-back/urgent items → immediate urgent push;
 * - enter at a stop → the arrival list right away (same log as the scheduler, so never twice).
 */
import { logger } from 'firebase-functions';
import { P } from '../../src/model/paths';
import type { TripEvent } from '../../src/model/types';
import { arrivalMomentFor, departureMomentFor, phaseAfterEvent } from './phase';
import { isDuplicateEvent } from './routing';
import { DEFAULT_TZ, lazy, loadGroup, loadTripCtx, logId, runOnce, runPhase, tripFromDoc, type Env } from './notify';
import { planExit } from './plan';
import { momentKey } from './engineAdapter';

const HOUR = 60 * 60 * 1000;

export async function handleTripEvent(env: Env, groupId: string, eventId: string, ev: TripEvent, now = Date.now()): Promise<void> {
  if (!ev?.tripId || !ev.stopId || (ev.kind !== 'enter' && ev.kind !== 'exit')) return;
  const at = typeof ev.at === 'number' ? ev.at : now;

  // Dedupe across phones with a lock doc per trip/stop/direction (no composite index needed).
  const lock = env.db.doc(`${P.notifications(groupId)}/evt_${ev.tripId}_${ev.stopId}_${ev.kind}`);
  const duplicate = await env.db.runTransaction(async tx => {
    const s = await tx.get(lock);
    if (isDuplicateEvent(s.exists ? (s.get('at') as number) : undefined, at)) return true;
    tx.set(lock, { at, eventId, source: ev.source ?? null });
    return false;
  });
  if (duplicate) { logger.info('Dubbele gebeurtenis genegeerd', { groupId, eventId }); return; }

  const tripSnap = await env.db.doc(P.trip(groupId, ev.tripId)).get();
  if (!tripSnap.exists) return;
  let trip = tripFromDoc(tripSnap);
  const group = await loadGroup(env.db, groupId);
  const tz = group?.timezone || DEFAULT_TZ;

  if (ev.source === 'locatie') {
    const next = phaseAfterEvent(trip, { ...ev, at });
    if (next) {
      await tripSnap.ref.update({ phase: next });
      trip = { ...trip, phase: next };
      logger.info('Fase bijgewerkt', { groupId, tripId: trip.id, phase: next.kind });
    }
  }

  const ctx = lazy(() => loadTripCtx(env.db, groupId, trip, tz));
  if (ev.kind === 'exit') {
    const ref = departureMomentFor(trip, ev);
    if (!ref) return;
    const plan = planExit(await ctx(), ref);
    if (plan.messages.length === 0) return;
    await runOnce(env, groupId, logId(trip.id, ref, `exit_${eventId}`),
      { tripId: trip.id, moment: momentKey(ref), phase: 'exit', eventId }, plan);
  } else if (ev.stopId !== 'home') {
    const ref = arrivalMomentFor(trip, ev);
    if (ref) await runPhase(env, groupId, ctx, trip, ref, 'first', now, { allowNew: true, retryUntil: now + 12 * HOUR });
  }
}
