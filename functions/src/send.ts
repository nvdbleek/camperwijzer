/** FCM delivery to all devices of a user; removes tokens FCM no longer knows. */
import type { Firestore } from 'firebase-admin/firestore';
import type { BatchResponse, Messaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { P } from '../../src/model/paths';
import type { FcmToken } from '../../src/model/types';
import type { PushData } from './messages';

/** Error codes that mean "this token is dead": delete it. */
const DEAD = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token']);

/** Android notification channel, created by MainActivity. */
export const ANDROID_CHANNEL = 'taken';

type Tok = { id: string; token: string; platform?: FcmToken['platform'] };

export interface OutMessage { uid: string; data: PushData }
export interface SendResult { sent: number; failed: number; reached: string[] }

export async function sendToUsers(db: Firestore, messaging: Messaging, messages: OutMessage[]): Promise<SendResult> {
  const result: SendResult = { sent: 0, failed: 0, reached: [] };
  const tokenCache = new Map<string, Tok[]>();
  for (const m of messages) {
    let tokens = tokenCache.get(m.uid);
    if (!tokens) {
      const snap = await db.collection(P.tokens(m.uid)).get();
      tokens = snap.docs.map(d => ({ id: d.id, token: (d.data() as FcmToken).token, platform: (d.data() as FcmToken).platform })).filter(t => !!t.token);
      tokenCache.set(m.uid, tokens);
    }
    if (tokens.length === 0) continue;
    const data: Record<string, string> = Object.fromEntries(Object.entries(m.data).filter(([, v]) => v !== undefined)) as Record<string, string>;
    // Web: data-only, the service worker builds the notification (actions + deep link).
    // Android app: a real notification, shown by the system on the "taken" channel (the app has no service worker).
    const web = tokens.filter(t => t.platform !== 'android');
    const android = tokens.filter(t => t.platform === 'android');
    const sends: Promise<BatchResponse>[] = [];
    if (web.length) sends.push(messaging.sendEachForMulticast({
      tokens: web.map(t => t.token),
      data,
      webpush: { headers: { Urgency: m.data.urgent ? 'high' : 'normal', TTL: String(m.data.urgent ? 6 * 3600 : 24 * 3600) } },
    }));
    if (android.length) sends.push(messaging.sendEachForMulticast({
      tokens: android.map(t => t.token),
      data,
      notification: { title: m.data.title, body: m.data.body },
      android: {
        priority: 'high',
        ttl: (m.data.urgent ? 6 : 24) * 3600 * 1000,
        notification: { channelId: ANDROID_CHANNEL, tag: m.data.tag, icon: 'cw_ic_notification', color: '#1F5F8B' },
      },
    }));
    const batches = await Promise.all(sends);
    const ordered = [...web, ...android];
    const res = {
      successCount: batches.reduce((n, b) => n + b.successCount, 0),
      failureCount: batches.reduce((n, b) => n + b.failureCount, 0),
      responses: batches.flatMap(b => b.responses),
    };
    result.sent += res.successCount;
    result.failed += res.failureCount;
    if (res.successCount > 0) result.reached.push(m.uid);
    const dead: string[] = [];
    res.responses.forEach((r, i) => {
      const code = r.error?.code;
      if (code && DEAD.has(code)) dead.push(ordered[i]!.id);
      else if (r.error) logger.warn('FCM-fout', { uid: m.uid, code });
    });
    if (dead.length) {
      await Promise.all(dead.map(id => db.doc(`${P.tokens(m.uid)}/${id}`).delete()));
      tokenCache.set(m.uid, ordered.filter(t => !dead.includes(t.id)));
      logger.info('Verlopen tokens verwijderd', { uid: m.uid, count: dead.length });
    }
  }
  return result;
}
