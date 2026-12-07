/**
 * Runs the app's REAL write functions (groupOps, trips/data) against the emulator with the real rules,
 * so client code and firestore.rules can't drift apart. Each step acts as a given user.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, type Firestore } from 'firebase/firestore';
import { makeEnv, db as dbFor, setAccount } from './setup';

const cur = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/firebase', () => ({
  get db() { return cur.db; }, app: {}, auth: {}, googleProvider: {},
}));

import {
  acceptInvite, createGroup, createInvite, createPersonalGroup, findMyInvites, joinFamily, saveHome, saveProfile, saveVehicle,
  saveMyLang, saveMyNotifications, setActiveGroup, spaceStatus,
} from '../../src/lib/groupOps';
import { addCustom, saveTrip, setAssignment, setCheck, setClaim, setGas, saveLoad, deleteLoad, setPhase } from '../../src/features/trips/data';
import { addShopping, clearShopping, deleteShopping, editShopping, setShoppingClaim, setShoppingDone } from '../../src/features/trips/shoppingData';
import { applyTemplate, caradoI338Template, cleanVehicle, emptyVehicle, markDone } from '../../src/features/vehicle/helpers';
import { VEHICLE_CATALOGUE } from '../../src/features/vehicle/catalogue';
import { BREAKDOWN_PRESETS, pickProvider } from '../../src/model/breakdown';
import type { Trip } from '../../src/model/types';
import { gasAfterSwap } from '../../src/engine/gas';
import { copyTrip } from '../../src/features/trips/copyData';
import { addRecurring, deleteRecurring, makeRecurring, makeTripOnly, saveRecurring } from '../../src/features/trips/recurringData';
import type { CustomItem } from '../../src/model/types';
import type { ShoppingItem } from '../../src/model/shopping';
import { computeLoad } from '../../src/engine/load';

let env: RulesTestEnvironment;
const as = (uid: string) => { cur.db = dbFor(env, uid) as Firestore; };
const me = (uid: string) => ({ uid, email: `${uid}@example.com`, displayName: uid });
let g = '';

beforeAll(async () => { env = await makeEnv(); await env.clearFirestore(); });
afterAll(async () => { await env?.cleanup(); });

describe('client writes pass the rules', () => {
  // 'ouder' was approved by an admin; 'partner' and 'kind' are new (pending) and get in through the invite.
  it('createGroup', async () => { await setAccount(env, 'ouder', 'approved'); as('ouder'); g = await createGroup(me('ouder'), 'Testgezin', 'Europe/Amsterdam'); expect(g).toBeTruthy(); });
  it('invite + accept (adult and kid)', async () => {
    as('ouder');
    await createInvite(g, { email: 'Partner@example.com', role: 'lid', profiles: ['ouders', 'chauffeur'] }, { uid: 'ouder', name: 'ouder' }, 'Testgezin');
    await createInvite(g, { email: 'kind@example.com', role: 'kind', profiles: ['kinderen'] }, { uid: 'ouder', name: 'ouder' }, 'Testgezin');
    await setAccount(env, 'partner', 'pending');
    as('partner');
    const inv = await findMyInvites('partner@example.com');
    expect(inv.length).toBe(1);
    await acceptInvite(me('partner'), inv[0]);
    as('kind');
    await acceptInvite(me('kind'), (await findMyInvites('kind@example.com'))[0]);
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
    // Breakdown assistance: every preset as prefilled in the editor (a number typed where the preset has none).
    for (const p of BREAKDOWN_PRESETS) {
      const b = pickProvider({ provider: '', phone: '', membership: ' TEST-0000 ', note: '' }, p.id)!;
      await saveVehicle(g, { ...v, id: `pech-${p.id}`, breakdown: { ...b, phone: b.phone || '+31 00 000 00 00', name: b.name || 'Eigen pechhulp' } });
    }
    expect(cleanVehicle({ ...v, breakdown: pickProvider(undefined, 'anwb') }).breakdown).toEqual({
      provider: 'anwb', name: 'ANWB Alarmcentrale', phone: '+31 70 314 14 14', phoneHome: '088 269 28 88',
    });
    await saveHome(g, { lat: 52.1, lng: 5.1, radiusM: 300 });
    as('kind');
    await saveMyNotifications(g, 'kind', { enabled: true, mutedMoments: ['dagelijks'], quietHours: { start: '21:00', end: '07:30' } });
    // App language (Meer → Taal): own member doc only; new members already carry it.
    await saveMyLang(g, 'kind', 'de');
    expect((await getDoc(doc(cur.db as Firestore, `groups/${g}/members/kind`))).data()?.lang).toBe('de');
    as('ouder');
    expect((await getDoc(doc(cur.db as Firestore, `groups/${g}/members/ouder`))).data()?.lang).toBe('nl');
    await expect(saveMyLang(g, 'kind', 'en')).rejects.toThrow();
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
    // Weight plan: the calculator saves the resolved plan (every default filled in), also with 6 own lines.
    const v1 = caradoI338Template(emptyVehicle('v1'));
    await saveLoad(g, 't1', { ...computeLoad(trip, v1).load, bikes: 2, extras: Array.from({ length: 6 }, (_, i) => ({ label: `Regel ${i + 1}`, kg: 10 })) }, 'partner');
    await deleteLoad(g, 't1');
    await saveLoad(g, 't1', computeLoad(trip, v1).load, 'partner');
    await addCustom(g, 't1', { moment: 'aankomst-bestemming', text: 'Fietsslot aan het hek', profile: 'iedereen', pairText: 'Fietsslot terug', stopId: 's2', created: 2, createdBy: 'partner' });
  });
  it('kid: claim, tick, untick, custom item, phase + event', async () => {
    as('kind');
    await setClaim(g, 't1', 'inpakken:eigen-tas', { uid: 'kind', name: 'kind' });
    await setCheck(g, 't1', 'inpakken:eigen-tas', true, { uid: 'kind', name: 'kind' });
    await setCheck(g, 't1', 'inpakken:eigen-tas', false, { uid: 'kind', name: 'kind' });
    await addCustom(g, 't1', { moment: 'inpakken', text: 'Knuffel', profile: 'kinderen', created: 3, createdBy: 'kind' });
    await expect(saveLoad(g, 't1', { waterL: 100 }, 'kind')).rejects.toThrow();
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
  it('copy trip: trip, own items and shopping list in one batch (real copyTrip)', async () => {
    as('partner');
    const fdb = cur.db as Firestore;
    const kids = (sub: string) => getDocs(collection(fdb, `groups/${g}/trips/t1/${sub}`));
    const custom = (await kids('custom')).docs.map(d => ({ ...(d.data() as CustomItem), id: d.id }));
    addShopping(g, 't1', { text: 'koffie', stopId: 's2' }, { uid: 'partner', name: 'partner' });
    const shopping = (await kids('shopping')).docs.map(d => ({ ...(d.data() as ShoppingItem), id: d.id }));
    const src = (await getDoc(doc(fdb, `groups/${g}/trips/t1`))).data() as Trip;
    const r = copyTrip(g, { trip: { ...src, id: 't1' }, custom, shopping, memberUids: ['ouder', 'partner', 'kind'], profileIds: ['iedereen', 'ouders', 'kinderen'] },
      { departDate: '2031-12-17', name: 'Testtrip 2031', shopping: true, assignments: true }, 'partner');
    await r.written;
    const copy = (await getDoc(doc(fdb, `groups/${g}/trips/${r.id}`))).data() as Trip;
    expect(copy).toMatchObject({ name: 'Testtrip 2031', depart: '2031-12-17T07:00', phase: { kind: 'voorbereiding' }, createdBy: 'partner' });
    expect(copy.gas).toBeUndefined();
    expect((await getDocs(collection(fdb, `groups/${g}/trips/${r.id}/custom`))).size).toBe(custom.length);
    expect((await getDocs(collection(fdb, `groups/${g}/trips/${r.id}/shopping`))).docs.every(d => d.data().done === false)).toBe(true);
    expect((await getDocs(collection(fdb, `groups/${g}/trips/${r.id}/checks`))).size).toBe(0);
    // Kids cannot create trips, so not copy them either.
    as('kind');
    await expect(copyTrip(g, { trip: { ...src, id: 't1' }, custom: [], shopping: [], memberUids: [], profileIds: [] },
      { departDate: '2032-01-01', name: 'X', shopping: false, assignments: false }, 'kind').written).rejects.toThrow();
  });
  it('recurring tasks: add, edit, make trip-only and back, delete; kids cannot', async () => {
    as('ouder');
    const r = addRecurring(g, { moment: 'aankomst-bestemming', text: 'Wifi-code vragen', profile: 'ouders', pairText: 'Wifi uit', created: 5, createdBy: 'ouder' });
    await r.written;
    await saveRecurring(g, { id: r.id, moment: 'aankomst-bestemming', text: 'Wifi-code', profile: 'iedereen', created: 5, createdBy: 'ouder' });
    const item: CustomItem = { id: r.id, moment: 'aankomst-bestemming', text: 'Wifi-code', profile: 'iedereen', created: 5, createdBy: 'ouder' };
    await makeTripOnly(g, 't1', item, 'ouder');
    expect((await getDoc(doc(cur.db as Firestore, `groups/${g}/trips/t1/custom/${r.id}`))).exists()).toBe(true);
    await makeRecurring(g, 't1', { ...item, stopId: 's2' }, 'ouder');
    expect((await getDoc(doc(cur.db as Firestore, `groups/${g}/customItems/${r.id}`))).data()?.stopId).toBeUndefined();
    as('kind');
    await expect(addRecurring(g, { moment: 'inpakken', text: 'Knuffel', profile: 'kinderen', created: 6, createdBy: 'kind' }).written).rejects.toThrow();
    await expect(makeTripOnly(g, 't1', item, 'kind')).rejects.toThrow();
    as('partner');
    await deleteRecurring(g, r.id);
  });
});

// Optional families (DESIGN §3.1a): start alone, later join the family created above.
describe('personal space, then joining a family', () => {
  const read = async (path: string) => {
    let data: unknown = null;
    await env.withSecurityRulesDisabled(async ctx => { const d = await getDoc(doc(ctx.firestore(), path)); data = d.exists() ? d.data() : null; });
    return data as Record<string, unknown> | null;
  };

  it('empty personal space: created once, removed on joining', async () => {
    await setAccount(env, 'nieuw', 'approved');
    as('nieuw');
    const solo = await createPersonalGroup(me('nieuw'), 'Europe/Amsterdam');
    expect(await createPersonalGroup(me('nieuw'), 'Europe/Amsterdam')).toBe(solo); // never a second group
    expect((await read(`groups/${solo}`))?.name).toBe('Camper van nieuw');
    await saveHome(solo, { lat: 50.1, lng: 4.1, radiusM: 300 });
    expect(await spaceStatus(solo)).toEqual({ solo: true, empty: true });
    as('ouder');
    await createInvite(g, { email: 'nieuw@example.com', role: 'kind', profiles: ['kinderen'] }, { uid: 'ouder', name: 'ouder' }, 'Testgezin');
    as('nieuw');
    const [inv] = await findMyInvites('nieuw@example.com');
    expect(await joinFamily(me('nieuw'), inv!, solo, [solo])).toBe('deleted');
    expect(await read(`groups/${solo}`)).toBeNull();
    expect(await read(`groups/${solo}/members/nieuw`)).toBeNull();
    expect(await read('users/nieuw')).toEqual({ groups: [g] });
  });

  it('personal space with a trip and a camper: stays, family first, can switch back', async () => {
    await setAccount(env, 'vol', 'approved');
    as('vol');
    const solo = await createPersonalGroup(me('vol'), 'Europe/Amsterdam');
    await saveVehicle(solo, caradoI338Template(emptyVehicle('v1')));
    await saveTrip(solo, {
      id: 'eigen', name: 'Eigen trip', vehicleId: 'v1', season: 'zomer', ski: false, countries: ['NL'], people: { adults: 1, children: 0 },
      depart: '2030-07-01T09:00', returnHome: '2030-07-08T18:00', timezone: 'Europe/Amsterdam', stops: [],
      phase: { kind: 'voorbereiding' }, assignments: {}, created: 1, createdBy: 'vol',
    });
    expect(await spaceStatus(solo)).toEqual({ solo: true, empty: false });
    as('ouder');
    await createInvite(g, { email: 'vol@example.com', role: 'lid', profiles: ['ouders'] }, { uid: 'ouder', name: 'ouder' }, 'Testgezin');
    as('vol');
    const [inv] = await findMyInvites('vol@example.com');
    expect(await joinFamily(me('vol'), inv!, solo, [solo])).toBe('kept');
    expect(await read('users/vol')).toEqual({ groups: [g, solo] });
    expect(await read(`groups/${solo}/trips/eigen`)).not.toBeNull();
    expect(await read(`groups/${g}/members/vol`)).toMatchObject({ role: 'lid' });
    await setActiveGroup('vol', [g, solo], solo);
    expect(await read('users/vol')).toEqual({ groups: [solo, g] });
  });
});
