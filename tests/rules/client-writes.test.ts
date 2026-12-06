/**
 * Runs the app's REAL write functions (groupOps, trips/data) against the emulator with the real rules,
 * so client code and firestore.rules can't drift apart. Each step acts as a given user.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import type { Firestore } from 'firebase/firestore';
import { makeEnv, db as dbFor } from './setup';

const cur = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/firebase', () => ({
  get db() { return cur.db; }, app: {}, auth: {}, googleProvider: {},
}));

import { acceptInvite, createGroup, createInvite, findMyInvites, saveHome, saveProfile, saveVehicle, saveMyNotifications } from '../../src/lib/groupOps';
import { addCustom, saveTrip, setAssignment, setCheck, setClaim, setGas, setPhase } from '../../src/features/trips/data';
import { addShopping, clearShopping, deleteShopping, editShopping, setShoppingClaim, setShoppingDone } from '../../src/features/trips/shoppingData';
import { applyTemplate, caradoI338Template, cleanVehicle, emptyVehicle, markDone } from '../../src/features/vehicle/helpers';
import { VEHICLE_CATALOGUE } from '../../src/features/vehicle/catalogue';
import type { Trip } from '../../src/model/types';
import { gasAfterSwap } from '../../src/engine/gas';

let env: RulesTestEnvironment;
const as = (uid: string) => { cur.db = dbFor(env, uid) as Firestore; };
const me = (uid: string) => ({ uid, email: `${uid}@bleeken.eu`, displayName: uid });
let g = '';

beforeAll(async () => { env = await makeEnv(); await env.clearFirestore(); });
afterAll(async () => { await env?.cleanup(); });

describe('client writes pass the rules', () => {
  it('createGroup', async () => { as('ouder'); g = await createGroup(me('ouder'), 'Testgezin', 'Europe/Amsterdam'); expect(g).toBeTruthy(); });
  it('invite + accept (adult and kid)', async () => {
    as('ouder');
    await createInvite(g, { email: 'Partner@bleeken.eu', role: 'lid', profiles: ['ouders', 'chauffeur'] }, { uid: 'ouder', name: 'ouder' }, 'Testgezin');
    await createInvite(g, { email: 'kind@bleeken.eu', role: 'kind', profiles: ['kinderen'] }, { uid: 'ouder', name: 'ouder' }, 'Testgezin');
    as('partner');
    const inv = await findMyInvites('partner@bleeken.eu');
    expect(inv.length).toBe(1);
    await acceptInvite(me('partner'), inv[0]);
    as('kind');
    await acceptInvite(me('kind'), (await findMyInvites('kind@bleeken.eu'))[0]);
  });
  it('profile, vehicle, home, notifications', async () => {
    as('ouder');
    await saveProfile(g, { id: 'fietsen', name: 'Fietsen', color: '#123456' });
    const v = caradoI338Template(emptyVehicle('v1'));
    await saveVehicle(g, v);
    expect(Object.keys(cleanVehicle(v))).not.toContain('id');
    // "Gedaan" stores lastDone and the next due date.
    await saveVehicle(g, { ...v, maintenance: v.maintenance.map((m, i) => (i === 0 ? markDone(m, '2026-12-05') : m)) });
    // Every catalogue template ("Kies je camper") can be saved as it is prefilled.
    for (const t of VEHICLE_CATALOGUE) await saveVehicle(g, applyTemplate(emptyVehicle(`cat-${t.id}`), t));
    await saveHome(g, { lat: 52.1, lng: 5.1, radiusM: 300 });
    as('kind');
    await saveMyNotifications(g, 'kind', { enabled: true, mutedMoments: ['dagelijks'], quietHours: { start: '21:00', end: '07:30' } });
  });
  const trip: Trip = {
    id: 't1', name: 'Testtrip', vehicleId: 'v1', season: 'winter', ski: true, countries: ['NL', 'DE', 'AT'],
    people: { adults: 2, children: 1 }, depart: '2030-12-18T07:00', returnHome: '2030-12-28T18:00', timezone: 'Europe/Amsterdam',
    stops: [
      { id: 's1', type: 'tussenstop', name: 'Camperplaats Voorbeeld', country: 'DE', arrive: '2030-12-18T17:00', depart: '2030-12-19T09:00', location: { lat: 49, lng: 10 } },
      { id: 's2', type: 'bestemming', name: 'Camping Voorbeeld', country: 'AT', arrive: '2030-12-19T15:00', depart: '2030-12-28T09:00', site: { amps: 16, metered: true, pitchGas: true, questions: ['Stekker?'] } },
    ],
    phase: { kind: 'voorbereiding' }, assignments: {}, created: 1, createdBy: 'partner',
  };
  it('trip, assignment, custom item', async () => {
    as('partner');
    await saveTrip(g, trip);
    await setAssignment(g, 't1', 'vignet-at', { type: 'member', uid: 'partner' });
    await setGas(g, 't1', gasAfterSwap(undefined, caradoI338Template(emptyVehicle('v1')), 5));
    await saveTrip(g, { ...trip, gas: { bottlesFull: 1, inUseSince: 6, startLevel: 0.75 }, stops: trip.stops.map(s => ({ ...s, heating: 'gas-elektrisch' as const })) });
    await addCustom(g, 't1', { moment: 'aankomst-bestemming', text: 'Fietsslot aan het hek', profile: 'iedereen', pairText: 'Fietsslot terug', stopId: 's2', created: 2, createdBy: 'partner' });
  });
  it('kid: claim, tick, untick, custom item, phase + event', async () => {
    as('kind');
    await setClaim(g, 't1', 'inpakken:eigen-tas', { uid: 'kind', name: 'kind' });
    await setCheck(g, 't1', 'inpakken:eigen-tas', true, { uid: 'kind', name: 'kind' });
    await setCheck(g, 't1', 'inpakken:eigen-tas', false, { uid: 'kind', name: 'kind' });
    await addCustom(g, 't1', { moment: 'inpakken', text: 'Knuffel', profile: 'kinderen', created: 3, createdBy: 'kind' });
    await setPhase(g, trip, { kind: 'op-stop', stopId: 's1' }, { stopId: 's1', kind: 'enter' }, 'kind');
  });
  it('shopping list: add, claim, tick, edit, delete, clear', async () => {
    const kind = { uid: 'kind', name: 'kind' };
    const partner = { uid: 'partner', name: 'partner' };
    as('partner');
    const melk = addShopping(g, 't1', { text: 'melk', qty: '2', category: 'boodschappen', stopId: 's1' }, partner);
    await melk.written;
    as('kind');
    const chips = addShopping(g, 't1', { text: 'chips' }, kind);
    await chips.written;
    await setShoppingClaim(g, 't1', melk.id, kind);
    await setShoppingDone(g, 't1', melk.id, true, kind);
    await setShoppingDone(g, 't1', melk.id, false, kind);
    await setShoppingClaim(g, 't1', melk.id, null);
    await editShopping(g, 't1', chips.id, { text: 'paprikachips', category: 'snoep' });
    await expect(editShopping(g, 't1', melk.id, { text: 'cola' })).rejects.toThrow();
    await expect(deleteShopping(g, 't1', melk.id)).rejects.toThrow();
    await deleteShopping(g, 't1', chips.id);
    as('partner');
    await editShopping(g, 't1', melk.id, { text: 'volle melk', qty: '' });
    await setShoppingDone(g, 't1', melk.id, true, partner);
    await clearShopping(g, 't1', [melk.id]);
  });
});
