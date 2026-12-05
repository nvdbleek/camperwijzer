/**
 * Camperwijzer Cloud Functions (2nd gen, europe-west1). See functions/README.md for setup and deploy.
 *   tick          every 15 min: due moments → pushes, overdue → reminders + summary to 'ouders'
 *   onTripEvent   groups/{g}/events/{id}: phase from location, urgent "forgot something?" on exit
 *   sendTestPush  callable: test notification to all devices of the caller
 *   weather       07/11/15/18 h: Open-Meteo + Autobahn per upcoming trip → weather/current, weather pushes
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import type { TripEvent } from '../../src/model/types';
import { runTick } from './tick';
import { runWeather } from './weather/refresh';
import type { Fetch } from './weather/openmeteo';
import { handleTripEvent } from './events';
import { sendToUsers } from './send';
import type { Env } from './notify';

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
  const r = await sendToUsers(getEnv().db, getEnv().messaging, [{
    uid,
    data: { title: 'Testmelding', body: 'Meldingen werken op dit toestel.', url: '/meer', tag: 'test' },
  }]);
  return { sent: r.sent, failed: r.failed };
});
