import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { DEFAULT_PROFILES } from '../../src/model/types';
import { G, db, makeEnv, member, prefs, seed, trip } from './setup';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await makeEnv();
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seed(env);
});

const invite = (email: string, role = 'lid', profiles = ['ouders']) => ({
  email,
  role,
  profiles,
  invitedBy: 'mama',
  created: 2,
});

async function seedInvite(email: string, role = 'lid', profiles = ['ouders']) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `groups/${G}/invites/${email}`), invite(email, role, profiles));
  });
}

describe('identity', () => {
  it('verified @bleeken.eu member can read', async () => {
    await assertSucceeds(getDoc(doc(db(env, 'mama'), `groups/${G}`)));
  });
  it('wrong domain is denied, even with a member doc', async () => {
    const f = db(env, 'mama', { email: 'mama@gmail.com' });
    await assertFails(getDoc(doc(f, `groups/${G}`)));
    await assertFails(getDoc(doc(f, 'trips/legacy1')));
  });
  it('look-alike domain is denied', async () => {
    const f = db(env, 'mama', { email: 'mama@bleeken.eu.evil.com' });
    await assertFails(getDoc(doc(f, `groups/${G}`)));
  });
  it('uppercase domain is accepted', async () => {
    const f = db(env, 'mama', { email: 'Mama@BLEEKEN.EU' });
    await assertSucceeds(getDoc(doc(f, `groups/${G}`)));
  });
  it('unverified e-mail is denied', async () => {
    const f = db(env, 'mama', { verified: false });
    await assertFails(getDoc(doc(f, `groups/${G}`)));
    await assertFails(getDoc(doc(f, 'users/mama')));
    await assertFails(getDoc(doc(f, 'trips/legacy1')));
  });
  it('unauthenticated is denied', async () => {
    const f = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(f, `groups/${G}`)));
    await assertFails(getDoc(doc(f, 'trips/legacy1')));
  });
  it('unknown collections are denied', async () => {
    await assertFails(getDoc(doc(db(env, 'mama'), 'other/x')));
    await assertFails(setDoc(doc(db(env, 'mama'), 'other/x'), { a: 1 }));
  });
});

describe('group bootstrap', () => {
  const newGroup = (by: string) => ({
    name: 'Nieuw',
    createdBy: by,
    created: 5,
    timezone: 'Europe/Amsterdam',
  });

  it('creator creates group + own beheerder member + profiles + index in one batch', async () => {
    const f = db(env, 'oma');
    const b = writeBatch(f);
    b.set(doc(f, 'groups/g2'), newGroup('oma'));
    b.set(doc(f, 'groups/g2/members/oma'), member('oma', 'beheerder'));
    for (const p of DEFAULT_PROFILES) {
      b.set(doc(f, `groups/g2/profiles/${p.id}`), { name: p.name, color: p.color });
    }
    b.set(doc(f, 'users/oma'), { groups: ['g2'] });
    await assertSucceeds(b.commit());
  });

  it('group without member doc is denied', async () => {
    const f = db(env, 'oma');
    await assertFails(setDoc(doc(f, 'groups/g2'), newGroup('oma')));
  });

  it('createdBy must be self', async () => {
    const f = db(env, 'oma');
    const b = writeBatch(f);
    b.set(doc(f, 'groups/g2'), newGroup('mama'));
    b.set(doc(f, 'groups/g2/members/oma'), member('oma', 'beheerder'));
    await assertFails(b.commit());
  });

  it('cannot bootstrap as beheerder into an existing group', async () => {
    const f = db(env, 'oma');
    await assertFails(setDoc(doc(f, `groups/${G}/members/oma`), member('oma', 'beheerder')));
  });

  it('ex-creator cannot re-add themselves after leaving', async () => {
    const f = db(env, 'mama');
    await assertSucceeds(deleteDoc(doc(f, `groups/${G}/members/mama`)));
    await assertFails(setDoc(doc(f, `groups/${G}/members/mama`), member('mama', 'beheerder')));
  });

  it('cannot add a group to the user index without being a member', async () => {
    const f = db(env, 'oma');
    await assertFails(setDoc(doc(f, 'users/oma'), { groups: [G] }));
    await assertSucceeds(setDoc(doc(f, 'users/oma'), { groups: [] }));
    await assertFails(updateDoc(doc(f, 'users/oma'), { groups: [G] }));
  });

  it('beheerder can rename, others cannot; createdBy immutable', async () => {
    await assertSucceeds(updateDoc(doc(db(env, 'mama'), `groups/${G}`), { name: 'Bleeken' }));
    await assertFails(updateDoc(doc(db(env, 'papa'), `groups/${G}`), { name: 'X' }));
    await assertFails(updateDoc(doc(db(env, 'mama'), `groups/${G}`), { createdBy: 'papa' }));
    await assertFails(deleteDoc(doc(db(env, 'papa'), `groups/${G}`)));
    await assertSucceeds(deleteDoc(doc(db(env, 'mama'), `groups/${G}`)));
  });
});

describe('invites', () => {
  it('beheerder invites, lid cannot', async () => {
    const i = invite('oma@bleeken.eu');
    await assertSucceeds(setDoc(doc(db(env, 'mama'), `groups/${G}/invites/oma@bleeken.eu`), i));
    await assertFails(
      setDoc(doc(db(env, 'papa'), `groups/${G}/invites/opa@bleeken.eu`), {
        ...invite('opa@bleeken.eu'),
        invitedBy: 'papa',
      }),
    );
  });

  it('invite id must be lowercase @bleeken.eu and match the email field', async () => {
    const f = db(env, 'mama');
    await assertFails(setDoc(doc(f, `groups/${G}/invites/x@gmail.com`), invite('x@gmail.com')));
    await assertFails(setDoc(doc(f, `groups/${G}/invites/Oma@bleeken.eu`), invite('Oma@bleeken.eu')));
    await assertFails(setDoc(doc(f, `groups/${G}/invites/oma@bleeken.eu`), invite('opa@bleeken.eu')));
  });

  it('invite → accept batch', async () => {
    await seedInvite('oma@bleeken.eu', 'lid', ['ouders', 'keuken']);
    const f = db(env, 'oma');
    // Onboarding query.
    await assertSucceeds(
      getDocs(query(collectionGroup(f, 'invites'), where('email', '==', 'oma@bleeken.eu'))),
    );
    // Not readable before joining: the group itself.
    await assertFails(getDoc(doc(f, `groups/${G}`)));
    const b = writeBatch(f);
    b.set(
      doc(f, `groups/${G}/members/oma`),
      member('oma', 'lid', { profiles: ['ouders', 'keuken'] }),
    );
    b.delete(doc(f, `groups/${G}/invites/oma@bleeken.eu`));
    b.set(doc(f, 'users/oma'), { groups: [G] });
    await assertSucceeds(b.commit());
    await assertSucceeds(getDoc(doc(f, `groups/${G}`)));
  });

  it('accepting with a higher role than invited is denied', async () => {
    await seedInvite('oma@bleeken.eu', 'kind', ['kinderen']);
    const f = db(env, 'oma');
    const b = writeBatch(f);
    b.set(doc(f, `groups/${G}/members/oma`), member('oma', 'beheerder', { profiles: ['kinderen'] }));
    b.delete(doc(f, `groups/${G}/invites/oma@bleeken.eu`));
    await assertFails(b.commit());
  });

  it('accepting without deleting the invite is denied', async () => {
    await seedInvite('oma@bleeken.eu');
    const f = db(env, 'oma');
    await assertFails(setDoc(doc(f, `groups/${G}/members/oma`), member('oma', 'lid')));
  });

  it('someone else cannot use the invite', async () => {
    await seedInvite('oma@bleeken.eu');
    const f = db(env, 'eve');
    await assertFails(getDoc(doc(f, `groups/${G}/invites/oma@bleeken.eu`)));
    const b = writeBatch(f);
    b.set(doc(f, `groups/${G}/members/eve`), member('eve', 'lid', { email: 'oma@bleeken.eu' }));
    b.delete(doc(f, `groups/${G}/invites/oma@bleeken.eu`));
    await assertFails(b.commit());
    await assertFails(
      getDocs(query(collectionGroup(f, 'invites'), where('email', '==', 'oma@bleeken.eu'))),
    );
  });

  it('beheerder cannot create members for others directly', async () => {
    await assertFails(setDoc(doc(db(env, 'mama'), `groups/${G}/members/oma`), member('oma', 'lid')));
  });

  it('invited user may decline', async () => {
    await seedInvite('oma@bleeken.eu');
    await assertSucceeds(deleteDoc(doc(db(env, 'oma'), `groups/${G}/invites/oma@bleeken.eu`)));
  });

  it('members can list invites', async () => {
    await seedInvite('oma@bleeken.eu');
    await assertSucceeds(getDocs(collection(db(env, 'kid'), `groups/${G}/invites`)));
  });
});

describe('members', () => {
  it('member edits own name/notifications but not role', async () => {
    const f = db(env, 'papa');
    await assertSucceeds(
      updateDoc(doc(f, `groups/${G}/members/papa`), {
        name: 'Papa',
        notifications: { enabled: true, mutedMoments: ['dagelijks'], quietHours: { start: '22:00', end: '07:00' } },
      }),
    );
    await assertFails(updateDoc(doc(f, `groups/${G}/members/papa`), { role: 'beheerder' }));
    await assertFails(updateDoc(doc(f, `groups/${G}/members/papa`), { profiles: ['chauffeur'] }));
    await assertFails(updateDoc(doc(f, `groups/${G}/members/kid`), { name: 'X' }));
    await assertFails(
      updateDoc(doc(f, `groups/${G}/members/papa`), {
        notifications: { ...prefs(), quietHours: { start: '25:00', end: '07:00' } },
      }),
    );
    await assertFails(updateDoc(doc(f, `groups/${G}/members/papa`), { extra: 1 }));
  });

  it('lid cannot self-promote and use the role in the same batch', async () => {
    const f = db(env, 'papa');
    const b = writeBatch(f);
    b.update(doc(f, `groups/${G}/members/papa`), { role: 'beheerder' });
    b.set(doc(f, `groups/${G}/invites/eve@bleeken.eu`), { ...invite('eve@bleeken.eu'), invitedBy: 'papa' });
    await assertFails(b.commit());
  });

  it('beheerder edits any member, email immutable', async () => {
    const f = db(env, 'mama');
    await assertSucceeds(updateDoc(doc(f, `groups/${G}/members/papa`), { role: 'beheerder' }));
    await assertFails(updateDoc(doc(f, `groups/${G}/members/kid`), { email: 'x@bleeken.eu' }));
  });

  it('leave and remove', async () => {
    await assertFails(deleteDoc(doc(db(env, 'papa'), `groups/${G}/members/kid`)));
    await assertSucceeds(deleteDoc(doc(db(env, 'kid'), `groups/${G}/members/kid`)));
    await assertSucceeds(deleteDoc(doc(db(env, 'mama'), `groups/${G}/members/papa`)));
  });
});

describe('non-member', () => {
  it('cannot read or write anything in the group', async () => {
    const f = db(env, 'eve');
    await assertFails(getDoc(doc(f, `groups/${G}`)));
    await assertFails(getDocs(collection(f, `groups/${G}/members`)));
    await assertFails(getDocs(collection(f, `groups/${G}/trips`)));
    await assertFails(getDoc(doc(f, `groups/${G}/trips/t1/checks/vertrek:gas`)));
    await assertFails(setDoc(doc(f, `groups/${G}/trips/t2`), trip('eve')));
    await assertFails(
      setDoc(doc(f, `groups/${G}/trips/t1/checks/x`), { done: true, by: 'eve', at: 1 }),
    );
    await assertFails(
      addDoc(collection(f, `groups/${G}/events`), {
        tripId: 't1', stopId: 'home', kind: 'exit', at: 1, source: 'knop', by: 'eve',
      }),
    );
  });
});

describe('kid restrictions', () => {
  it('kid cannot change profiles, vehicles, places, members or invites', async () => {
    const f = db(env, 'kid');
    await assertFails(setDoc(doc(f, `groups/${G}/profiles/x`), { name: 'X', color: '#000' }));
    await assertFails(
      setDoc(doc(f, `groups/${G}/places/home`), { lat: 50, lng: 4 }),
    );
    await assertFails(
      setDoc(doc(f, `groups/${G}/invites/x@bleeken.eu`), { ...invite('x@bleeken.eu'), invitedBy: 'kid' }),
    );
    await assertFails(updateDoc(doc(f, `groups/${G}/members/kid`), { role: 'lid' }));
  });

  it('kid can only change trip phase', async () => {
    const f = db(env, 'kid');
    await assertSucceeds(
      updateDoc(doc(f, `groups/${G}/trips/t1`), { phase: { kind: 'onderweg', nextStopId: 's1' } }),
    );
    await assertFails(updateDoc(doc(f, `groups/${G}/trips/t1`), { name: 'Disney' }));
    await assertFails(setDoc(doc(f, `groups/${G}/trips/t2`), trip('kid')));
    await assertFails(deleteDoc(doc(f, `groups/${G}/trips/t1`)));
    await assertFails(updateDoc(doc(f, `groups/${G}/trips/t1`), { gas: { bottlesFull: 1 } }));
  });

  it('a claim can create a check document before it is ticked', async () => {
    const c = doc(db(env, 'kid'), `groups/${G}/trips/t1/checks/vertrek:claim-only`);
    await assertSucceeds(setDoc(c, { claimedBy: 'kid', claimedName: 'Kid' }, { merge: true }));
    await assertFails(setDoc(doc(db(env, 'kid'), `groups/${G}/trips/t1/checks/vertrek:claim-other`), { claimedBy: 'mama', claimedName: 'Mama' }, { merge: true }));
  });

  it('kid can tick and claim, but not on behalf of someone else', async () => {
    const f = db(env, 'kid');
    const c = doc(f, `groups/${G}/trips/t1/checks/vertrek:gas`);
    await assertSucceeds(updateDoc(c, { claimedBy: 'kid', claimedName: 'Kid' }));
    await assertSucceeds(updateDoc(c, { done: true, by: 'kid', byName: 'Kid', at: 3 }));
    await assertFails(updateDoc(c, { by: 'papa' }));
    await assertFails(
      setDoc(doc(f, `groups/${G}/trips/t1/checks/x`), { done: true, by: 'papa', at: 1 }),
    );
    await assertFails(deleteDoc(c));
  });

  it('kid cannot un-claim someone else, lid can', async () => {
    const c = `groups/${G}/trips/t1/checks/vertrek:gas`;
    await assertSucceeds(updateDoc(doc(db(env, 'mama'), c), { claimedBy: 'mama', claimedName: 'Mama' }));
    await assertFails(updateDoc(doc(db(env, 'kid'), c), { claimedBy: null, claimedName: null }));
    await assertFails(updateDoc(doc(db(env, 'kid'), c), { claimedBy: 'kid', claimedName: 'Kid' }));
    await assertSucceeds(updateDoc(doc(db(env, 'papa'), c), { claimedBy: null, claimedName: null }));
  });

  it('kid adds own custom items but cannot edit others', async () => {
    const f = db(env, 'kid');
    await assertSucceeds(
      setDoc(doc(f, `groups/${G}/trips/t1/custom/k1`), {
        moment: 'inpakken', text: 'Knuffel', profile: 'kinderen', created: 1, createdBy: 'kid',
      }),
    );
    await assertSucceeds(updateDoc(doc(f, `groups/${G}/trips/t1/custom/k1`), { text: 'Beer' }));
    await assertFails(updateDoc(doc(f, `groups/${G}/trips/t1/custom/c1`), { text: 'X' }));
    await assertFails(deleteDoc(doc(f, `groups/${G}/trips/t1/custom/c1`)));
    await assertSucceeds(deleteDoc(doc(db(env, 'mama'), `groups/${G}/trips/t1/custom/c1`)));
  });

  it('kid can log an event as themselves only', async () => {
    const f = db(env, 'kid');
    const ev = { tripId: 't1', stopId: 'home', kind: 'exit', at: 1, source: 'knop', by: 'kid' };
    await assertSucceeds(setDoc(doc(f, `groups/${G}/events/e1`), ev));
    await assertFails(setDoc(doc(f, `groups/${G}/events/e2`), { ...ev, by: 'mama' }));
    await assertFails(updateDoc(doc(f, `groups/${G}/events/e1`), { at: 2 }));
    await assertFails(deleteDoc(doc(db(env, 'mama'), `groups/${G}/events/e1`)));
  });
});

describe('trips, profiles, vehicles', () => {
  it('lid creates trip as self; createdBy immutable; size limits', async () => {
    const f = db(env, 'papa');
    await assertSucceeds(setDoc(doc(f, `groups/${G}/trips/t2`), trip('papa')));
    await assertFails(setDoc(doc(f, `groups/${G}/trips/t3`), trip('mama')));
    await assertFails(updateDoc(doc(f, `groups/${G}/trips/t1`), { createdBy: 'papa' }));
    await assertFails(updateDoc(doc(f, `groups/${G}/trips/t1`), { name: 'x'.repeat(81) }));
    await assertFails(
      updateDoc(doc(f, `groups/${G}/trips/t1`), { stops: Array.from({ length: 31 }, () => ({})) }),
    );
  });

  it('trip gas state is validated', async () => {
    const f = db(env, 'papa');
    const t = `groups/${G}/trips/t1`;
    await assertSucceeds(updateDoc(doc(f, t), { gas: { bottlesFull: 1, inUseSince: 1000, startLevel: 0.5, lastSwapAt: 900 } }));
    await assertSucceeds(updateDoc(doc(f, t), { gas: { bottlesFull: 0 } }));
    await assertFails(updateDoc(doc(f, t), { gas: { inUseSince: 1000 } }));
    await assertFails(updateDoc(doc(f, t), { gas: { bottlesFull: 11 } }));
    await assertFails(updateDoc(doc(f, t), { gas: { bottlesFull: 1.5 } }));
    await assertFails(updateDoc(doc(f, t), { gas: { bottlesFull: 1, startLevel: 2 } }));
    await assertFails(updateDoc(doc(f, t), { gas: { bottlesFull: 1, inUseSince: -1 } }));
    await assertFails(updateDoc(doc(f, t), { gas: { bottlesFull: 1, kg: 11 } }));
  });

  it('profile iedereen cannot be deleted', async () => {
    const f = db(env, 'mama');
    await assertFails(deleteDoc(doc(f, `groups/${G}/profiles/iedereen`)));
    await assertSucceeds(setDoc(doc(f, `groups/${G}/profiles/ski`), { name: 'Ski', color: '#123' }));
    await assertSucceeds(deleteDoc(doc(f, `groups/${G}/profiles/ski`)));
  });

  it('vehicle shape is validated', async () => {
    const f = db(env, 'papa');
    const v = {
      name: 'Carado I338', make: 'Carado', model: 'I338', year: 2025, massKg: 3500,
      fuel: 'diesel', gearbox: 'automaat', equipment: { heating: 'combi-gas' }, maintenance: [],
    };
    await assertSucceeds(setDoc(doc(f, `groups/${G}/vehicles/carado`), v));
    await assertFails(setDoc(doc(f, `groups/${G}/vehicles/x`), { ...v, fuel: 'kerosine' }));
  });

  it('vehicle maintenance: items with lastDone, at most 30', async () => {
    const f = db(env, 'papa');
    const item = (i: number) => ({ key: `k${i}`, label: `Punt ${i}`, due: '2027-01-04', intervalMonths: 12, lastDone: '2026-01-04' });
    const v = {
      name: 'Camper', make: 'Merk', model: 'Model', year: 2025, massKg: 3500,
      fuel: 'diesel', gearbox: 'automaat', equipment: { heating: 'combi-gas' }, maintenance: [item(1)],
    };
    await assertSucceeds(setDoc(doc(f, `groups/${G}/vehicles/onderhoud`), v));
    await assertSucceeds(setDoc(doc(f, `groups/${G}/vehicles/onderhoud`), { ...v, maintenance: Array.from({ length: 30 }, (_, i) => item(i)) }));
    await assertFails(setDoc(doc(f, `groups/${G}/vehicles/onderhoud`), { ...v, maintenance: Array.from({ length: 31 }, (_, i) => item(i)) }));
    await assertFails(setDoc(doc(f, `groups/${G}/vehicles/onderhoud`), { ...v, maintenance: { apk: item(1) } }));
    await assertFails(setDoc(doc(db(env, 'kid'), `groups/${G}/vehicles/onderhoud`), v));
  });
});

describe('notifications', () => {
  it('members read, nobody writes', async () => {
    await assertSucceeds(getDocs(collection(db(env, 'kid'), `groups/${G}/notifications`)));
    await assertFails(setDoc(doc(db(env, 'mama'), `groups/${G}/notifications/n2`), { a: 1 }));
    await assertFails(updateDoc(doc(db(env, 'mama'), `groups/${G}/notifications/n1`), { a: 1 }));
    await assertFails(deleteDoc(doc(db(env, 'mama'), `groups/${G}/notifications/n1`)));
  });
});

describe('trip weather', () => {
  const path = `groups/${G}/trips/t1/weather/current`;
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), path), { fetchedAt: 1, points: [], legs: [], warnings: [] });
    });
  });
  it('members (also kids) read; nobody writes, not even the beheerder', async () => {
    await assertSucceeds(getDoc(doc(db(env, 'kid'), path)));
    await assertSucceeds(getDocs(collection(db(env, 'papa'), `groups/${G}/trips/t1/weather`)));
    await assertFails(setDoc(doc(db(env, 'mama'), path), { fetchedAt: 2, points: [], legs: [], warnings: [] }));
    await assertFails(updateDoc(doc(db(env, 'mama'), path), { warnings: [] }));
    await assertFails(deleteDoc(doc(db(env, 'mama'), path)));
    await assertFails(setDoc(doc(db(env, 'papa'), `groups/${G}/trips/t1/weather/other`), { a: 1 }));
  });
  it('non-members cannot read', async () => {
    await assertFails(getDoc(doc(db(env, 'stranger'), path)));
    await assertFails(getDoc(doc(db(env, 'mama', { email: 'mama@example.org' }), path)));
  });
});

describe('users and tokens', () => {
  it('token privacy', async () => {
    await assertSucceeds(getDoc(doc(db(env, 'mama'), 'users/mama/tokens/tk1')));
    await assertFails(getDoc(doc(db(env, 'papa'), 'users/mama/tokens/tk1')));
    await assertFails(getDocs(collection(db(env, 'papa'), 'users/mama/tokens')));
    await assertFails(getDoc(doc(db(env, 'papa'), 'users/mama')));
    await assertFails(
      setDoc(doc(db(env, 'papa'), 'users/mama/tokens/tk2'), { token: 'x', platform: 'web', lastSeen: 1 }),
    );
  });

  it('token shape', async () => {
    const f = db(env, 'papa');
    await assertSucceeds(
      setDoc(doc(f, 'users/papa/tokens/t'), { token: 'x', platform: 'android', device: 'Pixel', lastSeen: 1 }),
    );
    await assertFails(setDoc(doc(f, 'users/papa/tokens/u'), { token: 'x', platform: 'ios', lastSeen: 1 }));
    await assertFails(
      setDoc(doc(f, 'users/papa/tokens/v'), { token: 'x'.repeat(4097), platform: 'web', lastSeen: 1 }),
    );
  });
});

describe('legacy trips', () => {
  it('read-only', async () => {
    const f = db(env, 'papa');
    await assertSucceeds(getDoc(doc(f, 'trips/legacy1')));
    await assertSucceeds(getDocs(collection(f, 'trips/legacy1/checks')));
    await assertFails(setDoc(doc(f, 'trips/legacy2'), { name: 'x' }));
    await assertFails(updateDoc(doc(f, 'trips/legacy1'), { name: 'x' }));
    await assertFails(setDoc(doc(f, 'trips/legacy1/checks/y'), { done: true }));
    await assertFails(deleteDoc(doc(f, 'trips/legacy1/checks/x')));
  });
});

describe('trip shopping list', () => {
  const col = `groups/${G}/trips/t1/shopping`;
  const item = (createdBy: string, extra = {}) => ({ text: 'Melk', qty: '2', category: 'boodschappen', done: false, createdBy, created: 1, ...extra });
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `${col}/s1`), item('mama'));
    });
  });

  it('members (also kids) read; non-members do not', async () => {
    await assertSucceeds(getDocs(collection(db(env, 'kid'), col)));
    await assertFails(getDocs(collection(db(env, 'stranger'), col)));
    await assertFails(getDoc(doc(db(env, 'mama', { email: 'mama@example.org' }), `${col}/s1`)));
  });

  it('writers (kids too) add items as themselves', async () => {
    await assertSucceeds(setDoc(doc(db(env, 'kid'), `${col}/k1`), item('kid', { stopId: 's1' })));
    await assertSucceeds(setDoc(doc(db(env, 'papa'), `${col}/p1`), { text: 'Brood', done: false, createdBy: 'papa', created: 2 }));
    await assertFails(setDoc(doc(db(env, 'kid'), `${col}/k2`), item('mama')));
    await assertFails(setDoc(doc(db(env, 'stranger'), `${col}/x1`), item('stranger')));
  });

  it('shape and size limits', async () => {
    const f = db(env, 'papa');
    await assertFails(setDoc(doc(f, `${col}/a`), item('papa', { text: '' })));
    await assertFails(setDoc(doc(f, `${col}/b`), item('papa', { text: 'x'.repeat(121) })));
    await assertSucceeds(setDoc(doc(f, `${col}/c`), item('papa', { text: 'x'.repeat(120), qty: 'q'.repeat(20) })));
    await assertFails(setDoc(doc(f, `${col}/d`), item('papa', { qty: 'q'.repeat(21) })));
    await assertFails(setDoc(doc(f, `${col}/e`), item('papa', { category: 'c'.repeat(41) })));
    await assertFails(setDoc(doc(f, `${col}/f`), item('papa', { done: 'nee' })));
    await assertFails(setDoc(doc(f, `${col}/g`), item('papa', { prijs: 3 })));
    await assertFails(setDoc(doc(f, `${col}/h`), { text: 'Melk', createdBy: 'papa', created: 1 }));
    await assertFails(setDoc(doc(f, `${col}/i`), item('papa', { created: 'gisteren' })));
    await assertFails(updateDoc(doc(f, `${col}/s1`), { createdBy: 'papa' }));
    await assertFails(updateDoc(doc(f, `${col}/s1`), { created: 2 }));
  });

  it('kid ticks and claims as self only', async () => {
    const c = doc(db(env, 'kid'), `${col}/s1`);
    await assertSucceeds(updateDoc(c, { claimedBy: 'kid', claimedName: 'Kid' }));
    await assertSucceeds(updateDoc(c, { done: true, by: 'kid', byName: 'Kid', at: 3 }));
    await assertSucceeds(updateDoc(c, { done: false, by: null, byName: null, at: null }));
    await assertFails(updateDoc(c, { done: true, by: 'papa', byName: 'Papa', at: 3 }));
    await assertFails(setDoc(doc(db(env, 'kid'), `${col}/k3`), item('kid', { done: true, by: 'papa', at: 1 })));
    await assertFails(setDoc(doc(db(env, 'kid'), `${col}/k4`), item('kid', { claimedBy: 'mama', claimedName: 'Mama' })));
  });

  it('kid cannot release or take over someone else\'s claim, lid can', async () => {
    const p = `${col}/s1`;
    await assertSucceeds(updateDoc(doc(db(env, 'mama'), p), { claimedBy: 'mama', claimedName: 'Mama' }));
    await assertFails(updateDoc(doc(db(env, 'kid'), p), { claimedBy: null, claimedName: null }));
    await assertFails(updateDoc(doc(db(env, 'kid'), p), { claimedBy: 'kid', claimedName: 'Kid' }));
    await assertSucceeds(updateDoc(doc(db(env, 'papa'), p), { claimedBy: null, claimedName: null }));
  });

  it('only the creator or a non-kid edits the content or deletes', async () => {
    const kid = db(env, 'kid');
    await assertFails(updateDoc(doc(kid, `${col}/s1`), { text: 'Chips' }));
    await assertFails(updateDoc(doc(kid, `${col}/s1`), { qty: '10' }));
    await assertFails(updateDoc(doc(kid, `${col}/s1`), { category: 'snoep' }));
    await assertFails(updateDoc(doc(kid, `${col}/s1`), { stopId: 's2' }));
    await assertFails(deleteDoc(doc(kid, `${col}/s1`)));
    await assertSucceeds(setDoc(doc(kid, `${col}/k1`), item('kid')));
    await assertSucceeds(updateDoc(doc(kid, `${col}/k1`), { text: 'Chips', category: 'snoep' }));
    await assertSucceeds(deleteDoc(doc(kid, `${col}/k1`)));
    await assertSucceeds(updateDoc(doc(db(env, 'papa'), `${col}/s1`), { text: 'Volle melk' }));
    await assertSucceeds(deleteDoc(doc(db(env, 'papa'), `${col}/s1`)));
    await assertFails(deleteDoc(doc(db(env, 'stranger'), `${col}/s1`)));
  });
});

// Optional families (DESIGN §3.1a): personal group "solo" of user "alleen", who is then invited into G.
describe('personal space and joining a family', () => {
  const SOLO = 'solo';
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore();
      await setDoc(doc(f, `groups/${SOLO}`), { name: 'Mijn camper', createdBy: 'alleen', created: 1, timezone: 'Europe/Amsterdam' });
      await setDoc(doc(f, `groups/${SOLO}/members/alleen`), member('alleen', 'beheerder'));
      await setDoc(doc(f, `groups/${SOLO}/profiles/iedereen`), { name: 'Iedereen', color: '#5f6368' });
      await setDoc(doc(f, `users/alleen`), { groups: [SOLO] });
      await setDoc(doc(f, `groups/${G}/invites/alleen@bleeken.eu`), invite('alleen@bleeken.eu'));
    });
  });

  it('accepts an invite while already in a personal group, then puts the family first', async () => {
    const f = db(env, 'alleen');
    const b = writeBatch(f);
    b.set(doc(f, `groups/${G}/members/alleen`), member('alleen', 'lid'));
    b.set(doc(f, 'users/alleen'), { groups: [SOLO, G] });
    b.delete(doc(f, `groups/${G}/invites/alleen@bleeken.eu`));
    await assertSucceeds(b.commit());
    await assertSucceeds(setDoc(doc(f, 'users/alleen'), { groups: [G, SOLO] }));
  });

  it('cannot put a group first that it did not join', async () => {
    await assertFails(setDoc(doc(db(env, 'alleen'), 'users/alleen'), { groups: [G, SOLO] }));
  });

  it('cleans up its own empty group: contents + group first, membership last', async () => {
    const f = db(env, 'alleen');
    const a = writeBatch(f);
    a.delete(doc(f, `groups/${SOLO}/profiles/iedereen`));
    a.delete(doc(f, `groups/${SOLO}`));
    await assertSucceeds(a.commit());
    const b = writeBatch(f);
    b.delete(doc(f, `groups/${SOLO}/members/alleen`));
    b.set(doc(f, 'users/alleen'), { groups: [] });
    await assertSucceeds(b.commit());
  });

  it("'iedereen' can only go together with the whole group, and only by a beheerder", async () => {
    await assertFails(deleteDoc(doc(db(env, 'alleen'), `groups/${SOLO}/profiles/iedereen`)));
    await assertFails(deleteDoc(doc(db(env, 'mama'), `groups/${G}/profiles/iedereen`)));
    const papa = db(env, 'papa');
    const b = writeBatch(papa);
    b.delete(doc(papa, `groups/${G}/profiles/iedereen`));
    b.delete(doc(papa, `groups/${G}`));
    await assertFails(b.commit());
    const kid = db(env, 'kid');
    const k = writeBatch(kid);
    k.delete(doc(kid, `groups/${G}/profiles/iedereen`));
    k.delete(doc(kid, `groups/${G}`));
    await assertFails(k.commit());
  });

  it('cannot delete the group in the same batch that removes its own membership', async () => {
    const f = db(env, 'alleen');
    const b = writeBatch(f);
    b.delete(doc(f, `groups/${SOLO}`));
    b.delete(doc(f, `groups/${SOLO}/members/alleen`));
    await assertFails(b.commit());
  });

  it("others cannot delete someone's personal group or its contents", async () => {
    await assertFails(deleteDoc(doc(db(env, 'mama'), `groups/${SOLO}`)));
    await assertFails(deleteDoc(doc(db(env, 'mama'), `groups/${SOLO}/profiles/iedereen`)));
    await assertFails(deleteDoc(doc(db(env, 'mama'), `groups/${SOLO}/members/alleen`)));
    // ...and a family member who is not beheerder cannot delete the family group.
    await assertFails(deleteDoc(doc(db(env, 'papa'), `groups/${G}`)));
  });

  it('nobody can take over a personal group', async () => {
    const f = db(env, 'mama');
    await assertFails(setDoc(doc(f, `groups/${SOLO}/members/mama`), member('mama', 'beheerder')));
    await assertFails(updateDoc(doc(f, `groups/${SOLO}`), { name: 'Overgenomen' }));
    await assertFails(setDoc(doc(f, `groups/${SOLO}`), { name: 'Overgenomen', createdBy: 'mama', created: 2, timezone: 'Europe/Amsterdam' }));
  });
});
