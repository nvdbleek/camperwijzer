/**
 * Camperwijzer Cloud Functions (2nd gen, europe-west1). See functions/README.md for setup and deploy.
 *   tick          every 15 min: due moments → pushes, overdue → reminders + summary to 'ouders'
 *   onTripEvent   groups/{g}/events/{id}: phase from location, urgent "forgot something?" on exit
 *   sendTestPush  callable: test notification to all devices of the caller
 *   weather       07/11/15/18 h: Open-Meteo + Autobahn per upcoming trip → weather/current, weather pushes
 *   requestAccess callable: create the caller's access request (accounts/{uid}), push the admins
 *   approveUser   callable (admin claim): approve a pending account
 *   rejectUser    callable (admin claim): reject a pending account
 *   onMemberCreated groups/{g}/members/{uid}: accepting an invite approves the account
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getAuth } from 'firebase-admin/auth';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import type { TripEvent } from '../../src/model/types';
import { runTick } from './tick';
import { runWeather } from './weather/refresh';
import type { Fetch } from './weather/openmeteo';
import { handleTripEvent } from './events';
import { sendToUsers, userLang } from './send';
import { isLang } from './i18n';
import { testMessage } from './messages';
import type { Env } from './notify';
import { AccessError, approveMember, decide, firestoreStore, requestAccess as runRequestAccess, type AccessStore, type Caller } from './access';

setGlobalOptions({ region: 'europe-west1', maxInstances: 2, memory: '256MiB' });

initializeApp();
let env: Env | null = null;
const getEnv = (): Env => (env ??= { db: getFirestore(), messaging: getMessaging() });

export const tick = onSchedule(
  { schedule: 'every 15 minutes', timeZone: 'Europe/Amsterdam', retryCount: 0, timeoutSeconds: 300 },
  async () => { await runTick(getEnv()); },
);

export const weather = onSchedule(
  { schedule: '0 7,11,15,18 * * *', timeZone: 'Europe/Amsterdam', retryCount: 0, timeoutSeconds: 300 },
  async () => { await runWeather(getEnv(), fetch as unknown as Fetch); },
);

export const onTripEvent = onDocumentCreated('groups/{groupId}/events/{eventId}', async event => {
  const data = event.data?.data() as TripEvent | undefined;
  if (!data) return;
  await handleTripEvent(getEnv(), event.params.groupId, event.params.eventId, { ...data, id: event.params.eventId });
});

export const sendTestPush = onCall(async req => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Log eerst in.');
  // The app may pass its current language; otherwise the member doc's `lang`.
  const asked = (req.data as { lang?: unknown } | null)?.lang;
  const lang = isLang(asked) ? asked : await userLang(getEnv().db, uid);
  const r = await sendToUsers(getEnv().db, getEnv().messaging, [{ uid, data: testMessage(lang) }]);
  return { sent: r.sent, failed: r.failed };
});

/* ---------------- Access requests and approval (DESIGN §11a) ---------------- */

let accessStore: AccessStore | null = null;
const getStore = (): AccessStore => (accessStore ??= firestoreStore(getEnv().db, getEnv().messaging, getAuth()));

function callerOf(auth: { uid: string; token: Record<string, unknown> } | undefined): Caller {
  if (!auth?.uid) throw new HttpsError('unauthenticated', 'Log eerst in.');
  const t = auth.token;
  return {
    uid: auth.uid,
    email: typeof t.email === 'string' ? t.email : undefined,
    name: typeof t.name === 'string' ? t.name : undefined,
    emailVerified: t.email_verified === true,
    admin: t.admin === true,
  };
}

async function asHttps<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof AccessError) throw new HttpsError(e.code, e.message);
    throw e;
  }
}

export const requestAccess = onCall(req => asHttps(() => runRequestAccess(getStore(), callerOf(req.auth), Date.now())));

export const approveUser = onCall(req =>
  asHttps(() => decide(getStore(), callerOf(req.auth), (req.data as { uid?: unknown } | null)?.uid, 'approved', Date.now())));

export const rejectUser = onCall(req =>
  asHttps(() => decide(getStore(), callerOf(req.auth), (req.data as { uid?: unknown } | null)?.uid, 'rejected', Date.now())));

export const onMemberCreated = onDocumentCreated('groups/{groupId}/members/{uid}', async event => {
  const m = event.data?.data() as { email?: string; name?: string } | undefined;
  if (!m) return;
  const group = await getEnv().db.doc(`groups/${event.params.groupId}`).get();
  const isCreator = group.get('createdBy') === event.params.uid;
  await approveMember(getStore(), event.params.uid, m, isCreator, Date.now());
});
