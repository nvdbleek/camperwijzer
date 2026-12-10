/**
 * Firestore side of the notifications: loading a trip's context, the notification log
 * (groups/{g}/notifications/{tripId}_{momentKey}_{first|remind|exit…}) and sending.
 *
 * Idempotency: the log doc is created with create() (fails when it exists) BEFORE sending, so a
 * moment is announced at most once even when ticks overlap or retry. Members in quiet hours are
 * kept in `deferred` and picked up by later ticks with an update() guarded by the doc's update time.
 */
import { FieldValue, type DocumentSnapshot, type Firestore } from 'firebase-admin/firestore';
import type { Messaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { P } from '../../src/model/paths';
import type { Check, CustomItem, GeoPoint, Group, Member, MomentRef, Trip, Vehicle } from '../../src/model/types';
import type { DocFacts } from '../../src/model/documents';
import { RESTRICTIONS } from '../../src/data/restrictions';
import { weatherFlagsByMoment, type TripWeather } from '../../src/model/weather';
import { engine, matchRestrictions, momentKey, restrictionIds } from './engineAdapter';
import { planPhase, type Phase, type Plan, type TripCtx } from './plan';
import { sendToUsers } from './send';
import { contentFor } from './content';
import type { Lang } from './i18n';

export const DEFAULT_TZ = 'Europe/Amsterdam';
const ALREADY_EXISTS = 6;
const FAILED_PRECONDITION = 9;

export interface Env { db: Firestore; messaging: Messaging }

export async function loadGroup(db: Firestore, groupId: string): Promise<Group | null> {
  const s = await db.doc(P.group(groupId)).get();
  return s.exists ? ({ ...(s.data() as Group), id: s.id }) : null;
}

/**
 * Everything the planner needs for one trip. Reads members, checks, the trip's custom items, the group's
 * recurring tasks ("Bij elke trip", groups/{g}/customItems) and the vehicle.
 */
export async function loadTripCtx(db: Firestore, groupId: string, trip: Trip, timezone: string): Promise<TripCtx> {
  const [members, checks, custom, recurring, vehicle, weather, home, documents] = await Promise.all([
    db.collection(P.members(groupId)).get(),
    db.collection(P.checks(groupId, trip.id)).get(),
    db.collection(P.custom(groupId, trip.id)).get(),
    db.collection(P.groupCustom(groupId)).get(),
    trip.vehicleId ? db.doc(P.vehicle(groupId, trip.vehicleId)).get() : Promise.resolve(null),
    db.doc(P.weather(groupId, trip.id)).get(),
    db.doc(P.home(groupId)).get(),
    db.collection(P.documents(groupId)).get(),
  ]);
  const checkMap: Record<string, Check> = Object.fromEntries(checks.docs.map(d => [d.id, d.data() as Check]));
  const done: Record<string, boolean> = Object.fromEntries(Object.entries(checkMap).map(([id, c]) => [id, !!c.done]));
  const veh = vehicle?.exists ? ({ ...(vehicle.data() as Vehicle), id: vehicle.id }) : null;
  const input = {
    trip,
    vehicle: veh,
    content: contentFor('nl'),
    custom: custom.docs.map(d => ({ ...(d.data() as CustomItem), id: d.id })),
    recurring: recurring.docs.map(d => ({ ...(d.data() as CustomItem), id: d.id })),
    done,
    // Forecast flags per travel moment: weather items (ItemCondition.weather) join those lists.
    weather: weatherFlagsByMoment(weather.exists ? (weather.data() as TripWeather) : null),
    // Route restrictions near the stops and straight-line legs (tasks with ItemCondition.restriction), same as the app.
    restrictions: restrictionIds(matchRestrictions(trip, veh, RESTRICTIONS, home.exists ? (home.data() as GeoPoint) : null)),
    // Stored travel documents: tasks like "IMV printen" drop out, same as the app. Only the facts, never titles or notes.
    documents: documents.docs.map(d => {
      const x = d.data() as DocFacts;
      return { type: x.type, tripId: x.tripId, vehicleId: x.vehicleId, expires: x.expires, country: x.country };
    }),
  };
  return {
    trip,
    members: members.docs.map(d => ({ ...(d.data() as Member), uid: (d.data() as Member).uid || d.id })),
    checks: checkMap,
    timezone,
    list: (ref: MomentRef, lang: Lang = 'nl') => engine.listFor(ref, { ...input, content: contentFor(lang) }),
  };
}

export const tripFromDoc = (d: DocumentSnapshot): Trip => ({ ...(d.data() as Trip), id: d.id });

export const logId = (tripId: string, ref: MomentRef, suffix: string) => `${tripId}_${momentKey(ref)}_${suffix}`;

async function deliver(env: Env, groupId: string, plan: Plan): Promise<string[]> {
  if (plan.messages.length === 0) return [];
  // groupId lets the Android app tick an item off from the notification ("Klaar") without opening.
  const r = await sendToUsers(env.db, env.messaging, plan.messages.map(m => ({ ...m, data: { ...m.data, groupId } })));
  return r.reached;
}

/**
 * First notification or reminder for one moment.
 * @param allowNew create the log (and send) when it does not exist yet; false = only retry deferred members.
 * @param retryUntil deferred members are no longer retried after this time.
 */
export async function runPhase(
  env: Env, groupId: string, ctx: () => Promise<TripCtx>, trip: Trip, ref: MomentRef, phase: Phase,
  now: number, opts: { allowNew: boolean; retryUntil: number },
): Promise<void> {
  const logRef = env.db.doc(`${P.notifications(groupId)}/${logId(trip.id, ref, phase)}`);
  const snap = await logRef.get();
  if (!snap.exists) {
    if (!opts.allowNew) return;
    const plan = planPhase(await ctx(), ref, phase, now);
    try {
      await logRef.create({
        tripId: trip.id, moment: momentKey(ref), phase, created: now,
        to: plan.messages.map(m => m.uid), deferred: plan.deferred, open: plan.open, sent: false,
      });
    } catch (e) {
      if ((e as { code?: number }).code === ALREADY_EXISTS) return; // another run got there first
      throw e;
    }
    const reached = await deliver(env, groupId, plan);
    await logRef.update({ sent: true, sentAt: Date.now(), reached });
    logger.info('Melding', { groupId, tripId: trip.id, moment: momentKey(ref), phase, to: plan.messages.length, deferred: plan.deferred.length });
    return;
  }
  const deferred: string[] = snap.get('deferred') ?? [];
  if (deferred.length === 0 || now > opts.retryUntil) return;
  const plan = planPhase(await ctx(), ref, phase, now, deferred);
  const stillDeferred = plan.deferred;
  if (stillDeferred.length === deferred.length && plan.messages.length === 0) return; // nothing changed
  try {
    await logRef.update(
      { deferred: stillDeferred, to: FieldValue.arrayUnion(...plan.messages.map(m => m.uid)), lastRetry: now },
      { lastUpdateTime: snap.updateTime! },
    );
  } catch (e) {
    if ((e as { code?: number }).code === FAILED_PRECONDITION) return; // changed concurrently
    throw e;
  }
  await deliver(env, groupId, plan);
  logger.info('Uitgestelde melding', { groupId, tripId: trip.id, moment: momentKey(ref), phase, to: plan.messages.length });
}

/** Send a one-off plan (exit alert) guarded by its own log doc. Returns false when it was already sent. */
export async function runOnce(env: Env, groupId: string, id: string, meta: Record<string, unknown>, plan: Plan): Promise<boolean> {
  const logRef = env.db.doc(`${P.notifications(groupId)}/${id}`);
  try {
    await logRef.create({ ...meta, to: plan.messages.map(m => m.uid), open: plan.open, created: Date.now(), sent: false });
  } catch (e) {
    if ((e as { code?: number }).code === ALREADY_EXISTS) return false;
    throw e;
  }
  const reached = await deliver(env, groupId, plan);
  await logRef.update({ sent: true, sentAt: Date.now(), reached });
  return true;
}

/** Memoizes an async loader (trip context is only read when a moment actually needs it). */
export function lazy<T>(f: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | null = null;
  return () => (p ??= f());
}
