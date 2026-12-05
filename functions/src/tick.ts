/** The 15-minute scheduler (DESIGN §7.1, §7.3): due moments → first notification, overdue → reminder. */
import { logger } from 'firebase-functions';
import { P } from '../../src/model/paths';
import type { ScheduledMoment, Trip } from '../../src/model/types';
import { engine } from './engineAdapter';
import { DEFAULT_TZ, lazy, loadTripCtx, runPhase, tripFromDoc, type Env } from './notify';
import { localDate } from './time';
import { runGasCheck } from './gas';
import { runMaintenanceCheck } from './maintenance';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
/** A moment noticed later than this (e.g. a trip created afterwards) is not announced any more. */
export const LATE_LIMIT = 3 * HOUR;
/** Members in quiet hours are retried this long. */
export const DEFER_LIMIT = 12 * HOUR;
/** Trips that came home more than this many days ago are skipped. */
const DAYS_AFTER_RETURN = 3;

export type Due = { phase: 'first' | 'remind'; allowNew: boolean; retryUntil: number };

/**
 * What to do for one scheduled moment at `now`. Pure.
 * first: from `at` until the reminder takes over (at least 15 min); remind: from `remindAt` for DEFER_LIMIT.
 */
export function dueActions(sm: ScheduledMoment, now: number, tripPhase: Trip['phase']['kind']): Due[] {
  if (tripPhase === 'thuis' && sm.ref.kind !== 'thuis') return [];
  const out: Due[] = [];
  const firstEnd = Math.max(sm.remindAt, sm.at + 15 * MIN);
  if (sm.at <= now && now < firstEnd) out.push({ phase: 'first', allowNew: now - sm.at <= LATE_LIMIT, retryUntil: firstEnd });
  if (sm.remindAt > sm.at && sm.remindAt <= now && now < sm.remindAt + DEFER_LIMIT) {
    out.push({ phase: 'remind', allowNew: now - sm.remindAt <= LATE_LIMIT, retryUntil: sm.remindAt + DEFER_LIMIT });
  }
  return out;
}

export async function runTick(env: Env, now = Date.now()): Promise<void> {
  const groups = await env.db.collection('groups').get();
  for (const g of groups.docs) {
    const tz: string = g.get('timezone') || DEFAULT_TZ;
    // Maintenance reminders (§7.4): vehicles read at most once a day per group.
    try {
      await runMaintenanceCheck(env, g.id, tz, now);
    } catch (e) {
      logger.error('Onderhoudscontrole mislukt', { groupId: g.id, error: String(e) });
    }
    const since = localDate(now - DAYS_AFTER_RETURN * 24 * HOUR, tz);
    // LocalDateTime strings ("2026-12-28T18:00") compare correctly against a date prefix.
    const trips = await env.db.collection(P.trips(g.id)).where('returnHome', '>=', since).get();
    for (const d of trips.docs) {
      const trip = tripFromDoc(d);
      try {
        const ctx = lazy(() => loadTripCtx(env.db, g.id, trip, tz));
        for (const sm of engine.schedule(trip, { timezone: tz })) {
          for (const due of dueActions(sm, now, trip.phase?.kind ?? 'voorbereiding')) {
            await runPhase(env, g.id, ctx, trip, sm.ref, due.phase, now, due);
          }
        }
        await runGasCheck(env, g.id, trip, tz, now);
      } catch (e) {
        logger.error('Tick mislukt voor trip', { groupId: g.id, tripId: trip.id, error: String(e) });
      }
    }
  }
}
