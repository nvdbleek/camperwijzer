import { describe, expect, it } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import type { Messaging, MulticastMessage } from 'firebase-admin/messaging';
import { ANDROID_CHANNEL, sendToUsers } from './send';

function fakeDb(tokens: { id: string; token: string; platform: string }[]) {
  const deleted: string[] = [];
  const db = {
    collection: () => ({ get: async () => ({ docs: tokens.map(t => ({ id: t.id, data: () => t })) }) }),
    doc: (path: string) => ({ delete: async () => { deleted.push(path); } }),
  } as unknown as Firestore;
  return { db, deleted };
}

function fakeMessaging(fail: Record<string, string> = {}) {
  const calls: MulticastMessage[] = [];
  const messaging = {
    sendEachForMulticast: async (m: MulticastMessage) => {
      calls.push(m);
      const responses = m.tokens.map(t => fail[t] ? { success: false, error: { code: fail[t] } } : { success: true });
      return { responses, successCount: responses.filter(r => r.success).length, failureCount: responses.filter(r => !r.success).length };
    },
  } as unknown as Messaging;
  return { messaging, calls };
}

const msg = { uid: 'u1', data: { title: 'Test', body: 'Hallo', url: '/meer', tag: 'test' } };

describe('sendToUsers', () => {
  it('sends web tokens data-only and android tokens as a notification on the taken channel', async () => {
    const { db } = fakeDb([{ id: 'w', token: 'tw', platform: 'web' }, { id: 'a', token: 'ta', platform: 'android' }]);
    const { messaging, calls } = fakeMessaging();
    const r = await sendToUsers(db, messaging, [msg]);
    expect(r.sent).toBe(2);
    const web = calls.find(c => c.tokens.includes('tw'))!;
    const android = calls.find(c => c.tokens.includes('ta'))!;
    expect(web.notification).toBeUndefined();
    expect(web.data?.url).toBe('/meer');
    expect(android.notification).toEqual({ title: 'Test', body: 'Hallo' });
    expect(android.android?.notification?.channelId).toBe(ANDROID_CHANNEL);
    expect(android.data?.url).toBe('/meer');
  });

  it('removes dead tokens from the right platform', async () => {
    const { db, deleted } = fakeDb([{ id: 'w', token: 'tw', platform: 'web' }, { id: 'a', token: 'ta', platform: 'android' }]);
    const { messaging } = fakeMessaging({ ta: 'messaging/registration-token-not-registered' });
    const r = await sendToUsers(db, messaging, [msg]);
    expect(r).toMatchObject({ sent: 1, failed: 1 });
    expect(deleted).toEqual(['users/u1/tokens/a']);
  });
});
