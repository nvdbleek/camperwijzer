import { describe, expect, it } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import type { Trip } from '../../src/model/types';
import { loadTripCtx } from './notify';
import { planPhase } from './plan';
import { member, amsterdamWinter } from './fixtures.test-util';

/** Minimal in-memory Firestore for loadTripCtx (reads only). */
function fakeDb(docs: Record<string, Record<string, unknown>>) {
  const reads: string[] = [];
  const db = {
    doc: (path: string) => ({ get: async () => { reads.push(path); return { exists: path in docs, id: path.split('/').pop(), data: () => docs[path] }; } }),
    collection: (path: string) => ({
      get: async () => {
        reads.push(path);
        return { docs: Object.entries(docs).filter(([k]) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/'))
          .map(([k, d]) => ({ id: k.slice(path.length + 1), data: () => d })) };
      },
    }),
  };
  return { db: db as unknown as Firestore, reads };
}

// Fictional trip (public repo).
const trip: Trip = {
  id: 't1', name: 'Testtrip', vehicleId: null, season: 'winter', ski: false, countries: ['NL'],
  people: { adults: 2, children: 0 }, depart: '2030-12-11T07:00', returnHome: '2030-12-20T18:00', timezone: 'Europe/Amsterdam',
  stops: [
    { id: 's1', type: 'bestemming', name: 'Camping A', arrive: '2030-12-11T16:00', depart: '2030-12-15T10:00' },
    { id: 's2', type: 'bestemming', name: 'Camping B', arrive: '2030-12-15T15:00', depart: '2030-12-20T10:00' },
  ],
  phase: { kind: 'voorbereiding' }, assignments: {}, created: 0, createdBy: 'a',
};

describe('loadTripCtx: recurring group tasks', () => {
  const docs = {
    'groups/g/members/a': member('a', 'beheerder', ['ouders']) as unknown as Record<string, unknown>,
    'groups/g/customItems/vast1': { moment: 'inpakken', text: 'Paspoorten', profile: 'ouders', created: 0, createdBy: 'a' },
    'groups/g/customItems/vast2': { moment: 'aankomst-bestemming', text: 'Wifi-code vragen', profile: 'ouders', created: 0, createdBy: 'a' },
    'groups/g/trips/t1/custom/c1': { moment: 'inpakken', text: 'Knuffel', profile: 'ouders', created: 0, createdBy: 'a' },
  };

  it('reads groups/{g}/customItems and lists them at matching moments and every stop of the type', async () => {
    const { db, reads } = fakeDb(docs);
    const ctx = await loadTripCtx(db, 'g', trip, 'Europe/Amsterdam');
    expect(reads).toContain('groups/g/customItems');
    expect(ctx.list({ kind: 'inpakken' }).filter(l => l.own).map(l => [l.item.text, !!l.recurring])).toEqual([['Knuffel', false], ['Paspoorten', true]]);
    for (const stopId of ['s1', 's2']) {
      expect(ctx.list({ kind: 'aankomst-bestemming', stopId }).filter(l => l.own).map(l => l.item.key)).toEqual(['eigen-vast2']);
    }
  });

  it('includes them in the push for that moment', async () => {
    const { db } = fakeDb(docs);
    const ctx = await loadTripCtx(db, 'g', trip, 'Europe/Amsterdam');
    const plan = planPhase(ctx, { kind: 'aankomst-bestemming', stopId: 's2' }, 'first', amsterdamWinter('15:00', '2030-12-15'));
    expect(plan.messages.length).toBe(1);
    expect(JSON.stringify(plan.messages[0])).toContain('Wifi-code vragen');
  });
});
