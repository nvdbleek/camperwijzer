import { describe, expect, it, vi } from 'vitest';
import type { Vehicle } from '../../src/model/types';
import { dueReminders, maintenanceDayLogId, maintenanceMessage, maintenanceRecipients, recipientsNow, runMaintenanceCheck } from './maintenance';
import { amsterdamWinter as at, member } from './fixtures.test-util';

const TZ = 'Europe/Amsterdam';
const DAY = '2030-12-10';
const v = (id: string, name: string, maintenance: Vehicle['maintenance']) => ({ id, name, maintenance });
const vehicles = [
  v('v1', 'Camper', [
    { key: 'apk', label: 'APK', due: '2031-01-09', intervalMonths: 12 }, // 30 days
    { key: 'gaskeuring', label: 'Gaskeuring', due: '2030-12-17', intervalMonths: 24 }, // 7 days
    { key: 'banden', label: 'Banden', due: '2030-12-10', intervalMonths: 72 }, // today
    { key: 'accu', label: 'Accu', due: '2031-06-01', intervalMonths: 12 },
    { key: 'hesjes', label: 'Hesjes', due: '', intervalMonths: 12 },
  ]),
];
const members = [
  member('a', 'beheerder', []), member('b', 'lid', ['ouders']), member('c', 'lid', ['chauffeur']),
  member('k', 'kind', ['kinderen', 'ouders']), member('off', 'lid', ['ouders'], { enabled: false }),
];

describe('maintenance reminders', () => {
  it('picks the stage per item with a dedupe id', () => {
    const r = dueReminders(vehicles, DAY);
    expect(r.map(x => [x.item.key, x.stage, x.days])).toEqual([['banden', 'vandaag', 0], ['gaskeuring', '7d', 7], ['apk', '30d', 30]]);
    expect(r[0]!.logId).toBe('onderhoud_v1_banden_2030-12-10_vandaag');
  });

  it('goes to beheerders and ouders, not to children or members with notifications off', () => {
    expect(maintenanceRecipients(members).map(m => m.uid)).toEqual(['a', 'b']);
  });

  it('waits for quiet hours until noon, then skips who is still quiet', () => {
    expect(recipientsNow(members, at('06:30', DAY), TZ)).toBe('wait');
    expect((recipientsNow(members, at('07:15', DAY), TZ) as { uid: string }[]).map(m => m.uid)).toEqual(['a', 'b']);
    const night = [member('a', 'beheerder', [], { quietHours: { start: '00:00', end: '23:59' } }), member('b', 'lid', ['ouders'])];
    expect(recipientsNow(night, at('09:00', DAY), TZ)).toBe('wait');
    expect((recipientsNow(night, at('12:30', DAY), TZ) as { uid: string }[]).map(m => m.uid)).toEqual(['b']);
  });

  it('writes one push with a deep link to the vehicle', () => {
    const r = dueReminders(vehicles, DAY);
    expect(maintenanceMessage([r[1]!])).toMatchObject({ title: 'Gaskeuring verloopt over 7 dagen', url: '/camper/v1', tag: 'onderhoud' });
    const all = maintenanceMessage(r);
    expect(all.title).toBe('Onderhoud: 3 punten');
    expect(all.body).toContain('Banden verloopt vandaag');
  });
});

/** Minimal in-memory Firestore for the tick step. */
function fakeDb(docs: Record<string, Record<string, unknown>>) {
  const store = new Map(Object.entries(docs));
  const reads: string[] = [];
  const db = {
    doc: (path: string) => ({
      get: async () => { reads.push(path); return { exists: store.has(path), data: () => store.get(path) }; },
      create: async (d: Record<string, unknown>) => { if (store.has(path)) throw Object.assign(new Error('exists'), { code: 6 }); store.set(path, d); },
      update: async (d: Record<string, unknown>) => { store.set(path, { ...store.get(path), ...d }); },
    }),
    collection: (path: string) => ({
      get: async () => {
        reads.push(path);
        const docs = [...store.entries()].filter(([k]) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/'))
          .map(([k, d]) => ({ id: k.slice(path.length + 1), data: () => d }));
        return { docs };
      },
    }),
  };
  return { db, store, reads };
}

describe('runMaintenanceCheck', () => {
  it('sends once per item and stage and reads the vehicles once a day', async () => {
    const docs: Record<string, Record<string, unknown>> = {
      'groups/g/vehicles/v1': { name: 'Camper', maintenance: vehicles[0]!.maintenance },
      'users/a/tokens/t1': { token: 'tok-a', platform: 'android' },
      'users/b/tokens/t1': { token: 'tok-b', platform: 'android' },
    };
    for (const m of members) docs[`groups/g/members/${m.uid}`] = m as unknown as Record<string, unknown>;
    const { db, store, reads } = fakeDb(docs);
    const send = vi.fn(async (msg: { tokens: string[] }) => ({ successCount: msg.tokens.length, failureCount: 0, responses: msg.tokens.map(() => ({ success: true })) }));
    const env = { db, messaging: { sendEachForMulticast: send } } as never;

    await runMaintenanceCheck(env, 'g', TZ, at('06:00', DAY)); // quiet hours: wait
    expect(send).not.toHaveBeenCalled();
    expect(reads).not.toContain('groups/g/vehicles');

    await runMaintenanceCheck(env, 'g', TZ, at('07:15', DAY));
    expect(send).toHaveBeenCalledTimes(2); // a and b, one push each
    expect(store.get(`groups/g/notifications/${maintenanceDayLogId(DAY)}`)).toBeTruthy();
    expect(store.get('groups/g/notifications/onderhoud_v1_gaskeuring_2030-12-17_7d')).toMatchObject({ sent: true });

    reads.length = 0;
    await runMaintenanceCheck(env, 'g', TZ, at('07:30', DAY)); // same day: one read, nothing else
    expect(reads).toEqual([`groups/g/notifications/${maintenanceDayLogId(DAY)}`]);
    expect(send).toHaveBeenCalledTimes(2);

    await runMaintenanceCheck(env, 'g', TZ, at('08:00', '2030-12-11')); // next day: same stages → no new push
    expect(send).toHaveBeenCalledTimes(2);

    await runMaintenanceCheck(env, 'g', TZ, at('08:00', '2030-12-12')); // APK now 28 days: still 30d stage
    expect(send).toHaveBeenCalledTimes(2);
  });
});
