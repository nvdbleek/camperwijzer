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
  deleteField,
  doc,
  FieldPath,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { DEFAULT_PROFILES } from '../../src/model/types';
import { G, db, makeEnv, member, prefs, seed, setAccount, trip } from './setup';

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
  it('verified member can read', async () => {
    await assertSucceeds(getDoc(doc(db(env, 'mama'), `groups/${G}`)));
  });
  it('any e-mail domain is fine for a member', async () => {
    const f = db(env, 'mama', { email: 'mama@gmail.com' });
    await assertSucceeds(getDoc(doc(f, `groups/${G}`)));
    await assertSucceeds(getDoc(doc(f, 'trips/legacy1')));
  });
  it('uppercase e-mail is accepted', async () => {
    const f = db(env, 'mama', { email: 'Mama@EXAMPLE.COM' });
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
  // Creating a group needs an approved account (see describe('approval')).
  beforeEach(async () => { await setAccount(env, 'oma', 'approved'); });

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
    const i = invite('oma@example.com');
    await assertSucceeds(setDoc(doc(db(env, 'mama'), `groups/${G}/invites/oma@example.com`), i));
    await assertFails(
      setDoc(doc(db(env, 'papa'), `groups/${G}/invites/opa@example.com`), {
        ...invite('opa@example.com'),
        invitedBy: 'papa',
      }),
    );
  });

  it('invite id must be a lowercase e-mail address (any domain) matching the email field', async () => {
    const f = db(env, 'mama');
    await assertSucceeds(setDoc(doc(f, `groups/${G}/invites/x@gmail.com`), invite('x@gmail.com')));
    await assertFails(setDoc(doc(f, `groups/${G}/invites/Oma@example.com`), invite('Oma@example.com')));
    await assertFails(setDoc(doc(f, `groups/${G}/invites/oma@example.com`), invite('opa@example.com')));
    await assertFails(setDoc(doc(f, `groups/${G}/invites/geen-adres`), invite('geen-adres')));
    await assertFails(setDoc(doc(f, `groups/${G}/invites/a@b@example.com`), invite('a@b@example.com')));
    await assertFails(setDoc(doc(f, `groups/${G}/invites/oma@localhost`), invite('oma@localhost')));
  });

  it('invite → accept batch', async () => {
    await seedInvite('oma@example.com', 'lid', ['ouders', 'keuken']);
    const f = db(env, 'oma');
    // Onboarding query.
    await assertSucceeds(
      getDocs(query(collectionGroup(f, 'invites'), where('email', '==', 'oma@example.com'))),
    );
    // Not readable before joining: the group itself.
    await assertFails(getDoc(doc(f, `groups/${G}`)));
    const b = writeBatch(f);
    b.set(
      doc(f, `groups/${G}/members/oma`),
      member('oma', 'lid', { profiles: ['ouders', 'keuken'] }),
    );
    b.delete(doc(f, `groups/${G}/invites/oma@example.com`));
    b.set(doc(f, 'users/oma'), { groups: [G] });
    await assertSucceeds(b.commit());
    await assertSucceeds(getDoc(doc(f, `groups/${G}`)));
  });

  it('accepting with a higher role than invited is denied', async () => {
    await seedInvite('oma@example.com', 'kind', ['kinderen']);
    const f = db(env, 'oma');
    const b = writeBatch(f);
    b.set(doc(f, `groups/${G}/members/oma`), member('oma', 'beheerder', { profiles: ['kinderen'] }));
    b.delete(doc(f, `groups/${G}/invites/oma@example.com`));
    await assertFails(b.commit());
  });

  it('accepting without deleting the invite is denied', async () => {
    await seedInvite('oma@example.com');
    const f = db(env, 'oma');
    await assertFails(setDoc(doc(f, `groups/${G}/members/oma`), member('oma', 'lid')));
  });

  it('someone else cannot use the invite', async () => {
    await seedInvite('oma@example.com');
    const f = db(env, 'eve');
    await assertFails(getDoc(doc(f, `groups/${G}/invites/oma@example.com`)));
    const b = writeBatch(f);
    b.set(doc(f, `groups/${G}/members/eve`), member('eve', 'lid', { email: 'oma@example.com' }));
    b.delete(doc(f, `groups/${G}/invites/oma@example.com`));
    await assertFails(b.commit());
    await assertFails(
      getDocs(query(collectionGroup(f, 'invites'), where('email', '==', 'oma@example.com'))),
    );
  });

  it('beheerder cannot create members for others directly', async () => {
    await assertFails(setDoc(doc(db(env, 'mama'), `groups/${G}/members/oma`), member('oma', 'lid')));
  });

  it('invited user may decline', async () => {
    await seedInvite('oma@example.com');
    await assertSucceeds(deleteDoc(doc(db(env, 'oma'), `groups/${G}/invites/oma@example.com`)));
  });

  it('members can list invites', async () => {
    await seedInvite('oma@example.com');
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

  it('member sets own language (enum only); nobody else may change it', async () => {
    const f = db(env, 'papa');
    await assertSucceeds(updateDoc(doc(f, `groups/${G}/members/papa`), { lang: 'fr' }));
    await assertSucceeds(updateDoc(doc(f, `groups/${G}/members/papa`), { lang: 'nl', name: 'Papa' }));
    await assertFails(updateDoc(doc(f, `groups/${G}/members/papa`), { lang: 'it' }));
    await assertFails(updateDoc(doc(f, `groups/${G}/members/papa`), { lang: 3 }));
    await assertFails(updateDoc(doc(f, `groups/${G}/members/kid`), { lang: 'en' }));
    // A beheerder can edit members, but not someone else's language; their own is fine.
    const m = db(env, 'mama');
    await assertFails(updateDoc(doc(m, `groups/${G}/members/papa`), { lang: 'de' }));
    await assertSucceeds(updateDoc(doc(m, `groups/${G}/members/papa`), { role: 'lid' }));
    await assertSucceeds(updateDoc(doc(m, `groups/${G}/members/mama`), { lang: 'es' }));
  });

  it('lid cannot self-promote and use the role in the same batch', async () => {
    const f = db(env, 'papa');
    const b = writeBatch(f);
    b.update(doc(f, `groups/${G}/members/papa`), { role: 'beheerder' });
    b.set(doc(f, `groups/${G}/invites/eve@example.com`), { ...invite('eve@example.com'), invitedBy: 'papa' });
    await assertFails(b.commit());
  });

  it('beheerder edits any member, email immutable', async () => {
    const f = db(env, 'mama');
    await assertSucceeds(updateDoc(doc(f, `groups/${G}/members/papa`), { role: 'beheerder' }));
    await assertFails(updateDoc(doc(f, `groups/${G}/members/kid`), { email: 'x@example.com' }));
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
      setDoc(doc(f, `groups/${G}/invites/x@example.com`), { ...invite('x@example.com'), invitedBy: 'kid' }),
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

  it('trip weight plan (load/plan) is validated: fields, ranges, own lines, adults only', async () => {
    const f = db(env, 'papa');
    const p = `groups/${G}/trips/t1/load/plan`;
    const line = (i: number) => ({ label: `Regel ${i}`, kg: 5 });
    const stamp = { by: 'papa', at: 1000 };
    const full = {
      ...stamp, adultKg: 80, childKg: 30.5, waterL: 20, fuelPct: 100, tankL: 75, bottles: 2, bottleKg: 16.5, bikes: 2, bikeKg: 25,
      carrierKg: 12, luggageKg: 25, gearKg: 50, fittedKg: 120, extras: [{ label: "Ski's", kg: 32 }],
    };
    await assertSucceeds(setDoc(doc(f, p), full));
    await assertSucceeds(setDoc(doc(f, p), stamp));
    // Worst case within the rules' expression budget: every field plus 6 lines with 40-character labels.
    await assertSucceeds(setDoc(doc(f, p), { ...full, extras: Array.from({ length: 6 }, (_, i) => ({ label: `${i}`.padEnd(40, 'x'), kg: 500 })) }));
    await assertSucceeds(setDoc(doc(f, p), { ...stamp, extras: Array.from({ length: 6 }, (_, i) => line(i)) }));
    await assertFails(setDoc(doc(f, p), { ...stamp, extras: Array.from({ length: 7 }, (_, i) => line(i)) }));
    await assertFails(setDoc(doc(f, p), { ...stamp, extras: [...Array.from({ length: 5 }, (_, i) => line(i)), { label: 'x', kg: 501 }] }));
    await assertFails(setDoc(doc(f, p), { ...stamp, extras: [{ label: '', kg: 1 }] }));
    await assertFails(setDoc(doc(f, p), { ...stamp, extras: [{ label: 'x'.repeat(41), kg: 1 }] }));
    await assertFails(setDoc(doc(f, p), { ...stamp, extras: [{ label: 'x', kg: 1, note: 'y' }] }));
    await assertFails(setDoc(doc(f, p), { ...stamp, extras: [{ label: 'x' }] }));
    await assertFails(setDoc(doc(f, p), { ...stamp, extras: 'x' }));
    await assertFails(setDoc(doc(f, p), { ...full, owner: 'x' }));
    await assertFails(setDoc(doc(f, p), { ...stamp, bottles: 1.5 }));
    await assertFails(setDoc(doc(f, p), { ...stamp, bottles: 11 }));
    await assertFails(setDoc(doc(f, p), { ...stamp, bikes: 9 }));
    await assertFails(setDoc(doc(f, p), { ...stamp, fuelPct: 101 }));
    await assertFails(setDoc(doc(f, p), { ...stamp, waterL: -1 }));
    await assertFails(setDoc(doc(f, p), { ...stamp, adultKg: '75' }));
    // Stamped with the writer, and only the one document 'plan'.
    await assertFails(setDoc(doc(f, p), { by: 'mama', at: 1000 }));
    await assertFails(setDoc(doc(f, p), { at: 1000 }));
    await assertFails(setDoc(doc(f, `groups/${G}/trips/t1/load/other`), stamp));
    // Kids read it but cannot change or delete it; outsiders cannot read it.
    await assertSucceeds(getDoc(doc(db(env, 'kid'), p)));
    await assertFails(setDoc(doc(db(env, 'kid'), p), { by: 'kid', at: 1 }));
    await assertFails(deleteDoc(doc(db(env, 'kid'), p)));
    await assertFails(getDoc(doc(db(env, 'stranger'), p)));
    await assertSucceeds(deleteDoc(doc(f, p)));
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

  it('vehicle from the catalogue: template reference, seats, berths and tanks are validated', async () => {
    const f = db(env, 'papa');
    const v = {
      name: 'Carado T338', make: 'Carado', model: 'T338 Edition27', year: 2027, massKg: 3500, fuel: 'diesel', gearbox: 'handmatig',
      equipment: { heating: 'combi-gas' }, maintenance: [],
      bodyType: 'halfintegraal', chassis: 'Ford Transit', engine: '2.0 diesel, 130 pk', gears: 6,
      seats: 4, berths: 2, freshWaterL: 122, wasteWaterL: 92, templateId: 'carado-t338-ed27',
    };
    const at = doc(f, `groups/${G}/vehicles/t338`);
    await assertSucceeds(setDoc(at, v));
    await assertFails(setDoc(at, { ...v, templateId: 'Carado T338' }));
    await assertFails(setDoc(at, { ...v, templateId: '' }));
    await assertFails(setDoc(at, { ...v, templateId: 'x'.repeat(81) }));
    await assertFails(setDoc(at, { ...v, seats: 2.5 }));
    await assertFails(setDoc(at, { ...v, berths: 40 }));
    await assertFails(setDoc(at, { ...v, freshWaterL: -1 }));
    await assertFails(setDoc(at, { ...v, wasteWaterL: '92' }));
    await assertFails(setDoc(at, { ...v, gears: 0 }));
    await assertFails(setDoc(at, { ...v, bodyType: 'caravan' }));
    await assertFails(setDoc(at, { ...v, chassis: 'x'.repeat(81) }));
    await assertFails(setDoc(at, { ...v, source: 'https://example.org' }));
  });

  it('vehicle breakdown assistance: provider, phone numbers, membership and note are validated', async () => {
    const f = db(env, 'papa');
    const v = {
      name: 'Camper', make: 'Merk', model: 'Model', year: 2025, massKg: 3500,
      fuel: 'diesel', gearbox: 'automaat', equipment: { heating: 'combi-gas' }, maintenance: [],
    };
    const b = { provider: 'anwb', name: 'ANWB Alarmcentrale', phone: '+31 70 314 14 14', phoneHome: '088 269 28 88', membership: 'TEST-0000', note: 'Pas in het dashboardkastje' };
    const at = doc(f, `groups/${G}/vehicles/pech`);
    await assertSucceeds(setDoc(at, { ...v, breakdown: b }));
    await assertSucceeds(setDoc(at, { ...v, breakdown: { provider: 'oeamtc', phone: '120' } }));
    await assertSucceeds(setDoc(at, { ...v, breakdown: { provider: 'anders', name: 'Mijn pechhulp', phone: '(0)12-345 678' } }));
    await assertFails(setDoc(at, { ...v, breakdown: { provider: 'anwb' } }));
    await assertFails(setDoc(at, { ...v, breakdown: { phone: '+31 70 314 14 14' } }));
    await assertFails(setDoc(at, { ...v, breakdown: { ...b, provider: 'ANWB Europa' } }));
    await assertFails(setDoc(at, { ...v, breakdown: { ...b, phone: 'bel de ANWB' } }));
    await assertFails(setDoc(at, { ...v, breakdown: { ...b, phone: '12' } }));
    await assertFails(setDoc(at, { ...v, breakdown: { ...b, phone: `+${'1'.repeat(26)}` } }));
    await assertFails(setDoc(at, { ...v, breakdown: { ...b, phoneHome: '088 ANWB' } }));
    await assertFails(setDoc(at, { ...v, breakdown: { ...b, membership: 'x'.repeat(41) } }));
    await assertFails(setDoc(at, { ...v, breakdown: { ...b, note: 'x'.repeat(201) } }));
    await assertFails(setDoc(at, { ...v, breakdown: { ...b, name: 'x'.repeat(61) } }));
    await assertFails(setDoc(at, { ...v, breakdown: { ...b, email: 'pech@example.com' } }));
    await assertFails(setDoc(at, { ...v, breakdown: '+31 70 314 14 14' }));
    await assertFails(setDoc(doc(db(env, 'kid'), `groups/${G}/vehicles/pech`), { ...v, breakdown: b }));
  });

  it('vehicle one-time tasks and fixed gear: adults write, kids cannot, sizes are limited', async () => {
    const f = db(env, 'papa');
    const v = {
      name: 'Camper', make: 'Merk', model: 'Model', year: 2025, massKg: 3500,
      fuel: 'diesel', gearbox: 'automaat', equipment: { heating: 'combi-gas' }, maintenance: [],
    };
    const at = doc(f, `groups/${G}/vehicles/once`);
    await assertSucceeds(setDoc(at, { ...v, fixedGear: ['pak-cee', 'pak-waterslang'], onceDone: {} }));
    // A tick on a trip (syncOnce) and taking it back.
    await assertSucceeds(updateDoc(at, new FieldPath('onceDone', 'kettingen-oefenen'), { tripId: 't1', at: 1, by: 'papa' }));
    await assertSucceeds(updateDoc(at, new FieldPath('onceDone', 'kettingen-oefenen'), deleteField()));
    await assertFails(updateDoc(doc(db(env, 'kid'), `groups/${G}/vehicles/once`), new FieldPath('onceDone', 'kettingen-oefenen'), { tripId: 't1', at: 1, by: 'kid' }));
    await assertFails(setDoc(at, { ...v, fixedGear: 'pak-cee' }));
    await assertFails(setDoc(at, { ...v, fixedGear: Array.from({ length: 61 }, (_, i) => `k${i}`) }));
    await assertFails(setDoc(at, { ...v, onceDone: ['kettingen-oefenen'] }));
    await assertFails(setDoc(at, { ...v, onceDone: Object.fromEntries(Array.from({ length: 61 }, (_, i) => [`k${i}`, { tripId: 't', at: 1, by: 'papa' }])) }));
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

describe('recurring own tasks (customItems)', () => {
  const path = (id: string) => `groups/${G}/customItems/${id}`;
  const ok = { moment: 'aankomst-bestemming', text: 'Wifi-code vragen', profile: 'ouders', pairText: 'Wifi terug', created: 1, createdBy: 'mama' };

  it('members read; non-kids create, update and delete', async () => {
    await assertSucceeds(setDoc(doc(db(env, 'mama'), path('r1')), ok));
    await assertSucceeds(getDocs(collection(db(env, 'kid'), `groups/${G}/customItems`)));
    await assertSucceeds(updateDoc(doc(db(env, 'papa'), path('r1')), { text: 'Wachtwoord wifi' }));
    await assertSucceeds(deleteDoc(doc(db(env, 'papa'), path('r1'))));
  });

  it('kids cannot write, outsiders cannot read', async () => {
    await assertFails(setDoc(doc(db(env, 'kid'), path('r2')), { ...ok, createdBy: 'kid' }));
    await assertSucceeds(setDoc(doc(db(env, 'mama'), path('r2')), ok));
    await assertFails(updateDoc(doc(db(env, 'kid'), path('r2')), { text: 'X' }));
    await assertFails(deleteDoc(doc(db(env, 'kid'), path('r2'))));
    await assertFails(getDocs(collection(db(env, 'stranger'), `groups/${G}/customItems`)));
  });

  it('strict shape: no stop binding, known moment, limits, own createdBy, immutable creator', async () => {
    const m = db(env, 'mama');
    await assertFails(setDoc(doc(m, path('a')), { ...ok, stopId: 's1' }));
    await assertFails(setDoc(doc(m, path('b')), { ...ok, moment: 'ooit' }));
    await assertFails(setDoc(doc(m, path('c')), { ...ok, text: '' }));
    await assertFails(setDoc(doc(m, path('d')), { ...ok, text: 'x'.repeat(201) }));
    await assertFails(setDoc(doc(m, path('e')), { ...ok, pairText: '' }));
    await assertFails(setDoc(doc(m, path('f')), { ...ok, createdBy: 'papa' }));
    await assertFails(setDoc(doc(m, path('g')), { ...ok, done: true }));
    const { profile: _p, ...noProfile } = ok;
    await assertFails(setDoc(doc(m, path('h')), noProfile));
    await assertSucceeds(setDoc(doc(m, path('i')), ok));
    await assertFails(updateDoc(doc(db(env, 'papa'), path('i')), { createdBy: 'papa' }));
    await assertFails(updateDoc(doc(db(env, 'papa'), path('i')), { created: 5 }));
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
    await assertFails(getDoc(doc(db(env, 'mama', { verified: false }), path)));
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
    await assertFails(getDoc(doc(db(env, 'mama', { verified: false }), `${col}/s1`)));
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
      await setDoc(doc(f, `groups/${G}/invites/alleen@example.com`), invite('alleen@example.com'));
    });
  });

  it('accepts an invite while already in a personal group, then puts the family first', async () => {
    const f = db(env, 'alleen');
    const b = writeBatch(f);
    b.set(doc(f, `groups/${G}/members/alleen`), member('alleen', 'lid'));
    b.set(doc(f, 'users/alleen'), { groups: [SOLO, G] });
    b.delete(doc(f, `groups/${G}/invites/alleen@example.com`));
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

describe('approval (accounts/{uid}, DESIGN §11a)', () => {
  const token = { token: 'x', platform: 'web', lastSeen: 1 };
  const account = (uid: string, status: string) => ({ email: `${uid}@example.com`, name: uid, status, requested: 1 });

  // The createGroup batch of the app: group + own beheerder member + default profiles + users index.
  function bootstrap(f: ReturnType<typeof db>, uid: string, g = 'g9', opts: { email?: string; before?: string[] } = {}) {
    const b = writeBatch(f);
    b.set(doc(f, `groups/${g}`), { name: 'Nieuw', createdBy: uid, created: 5, timezone: 'Europe/Amsterdam' });
    b.set(doc(f, `groups/${g}/members/${uid}`), member(uid, 'beheerder', opts.email ? { email: opts.email } : {}));
    for (const p of DEFAULT_PROFILES) b.set(doc(f, `groups/${g}/profiles/${p.id}`), { name: p.name, color: p.color });
    b.set(doc(f, `users/${uid}`), { groups: [...(opts.before ?? []), g] });
    return b.commit();
  }

  it('a new user without an account doc cannot create or read family data', async () => {
    const f = db(env, 'nieuw', { email: 'nieuw@gmail.com' });
    await assertFails(bootstrap(f, 'nieuw', 'g9', { email: 'nieuw@gmail.com' }));
    await assertFails(setDoc(doc(f, 'users/nieuw'), { groups: [] }));
    await assertFails(setDoc(doc(f, 'users/nieuw/tokens/t'), token));
    await assertFails(getDoc(doc(f, 'trips/legacy1')));
    await assertFails(getDoc(doc(f, `groups/${G}`)));
    await assertFails(setDoc(doc(f, `groups/${G}/trips/t9`), trip('nieuw')));
    await assertFails(setDoc(doc(f, `groups/${G}/places/home`), { lat: 50, lng: 4 }));
  });

  for (const status of ['pending', 'rejected'] as const) {
    it(`a ${status} account is denied the same`, async () => {
      await setAccount(env, 'nieuw', status);
      const f = db(env, 'nieuw');
      await assertFails(bootstrap(f, 'nieuw'));
      await assertFails(setDoc(doc(f, 'users/nieuw/tokens/t'), token));
      await assertFails(getDoc(doc(f, 'trips/legacy1')));
    });
  }

  it('a pending user cannot fake membership in the users index', async () => {
    await setAccount(env, 'nieuw', 'pending');
    await assertFails(setDoc(doc(db(env, 'nieuw'), 'users/nieuw'), { groups: [G] }));
  });

  it('reads own status but can never set it (no self-approval)', async () => {
    await setAccount(env, 'nieuw', 'pending');
    const f = db(env, 'nieuw');
    await assertSucceeds(getDoc(doc(f, 'accounts/nieuw')));
    await assertSucceeds(getDoc(doc(db(env, 'ander'), 'accounts/ander'))); // missing: still readable
    await assertFails(updateDoc(doc(f, 'accounts/nieuw'), { status: 'approved' }));
    await assertFails(setDoc(doc(f, 'accounts/nieuw'), account('nieuw', 'approved')));
    await assertFails(deleteDoc(doc(f, 'accounts/nieuw')));
    await assertFails(setDoc(doc(db(env, 'ander'), 'accounts/ander'), account('ander', 'approved')));
    // Not someone else's, not the list; a group beheerder is not a Camperwijzer admin.
    await assertFails(getDoc(doc(db(env, 'ander'), 'accounts/nieuw')));
    await assertFails(getDoc(doc(db(env, 'mama'), 'accounts/nieuw')));
    await assertFails(getDocs(query(collection(f, 'accounts'), where('status', '==', 'pending'))));
    // Members cannot approve someone either.
    await assertFails(updateDoc(doc(db(env, 'mama'), 'accounts/nieuw'), { status: 'approved' }));
  });

  it('an approved account can create a group and register for push', async () => {
    await setAccount(env, 'nieuw', 'approved');
    const f = db(env, 'nieuw', { email: 'nieuw@gmail.com' });
    await assertSucceeds(bootstrap(f, 'nieuw', 'g9', { email: 'nieuw@gmail.com' }));
    await assertSucceeds(setDoc(doc(f, 'users/nieuw/tokens/t'), token));
    await assertSucceeds(getDoc(doc(f, 'groups/g9')));
  });

  it('admin (custom claim) lists pending requests and is approved, but writes no accounts', async () => {
    await setAccount(env, 'nieuw', 'pending');
    const a = db(env, 'adm', { admin: true });
    await assertSucceeds(getDocs(query(collection(a, 'accounts'), where('status', '==', 'pending'))));
    await assertSucceeds(getDoc(doc(a, 'accounts/nieuw')));
    await assertFails(updateDoc(doc(a, 'accounts/nieuw'), { status: 'approved' }));
    await assertSucceeds(bootstrap(a, 'adm', 'g8'));
    // Unverified e-mail with the claim: still nothing.
    await assertFails(getDocs(collection(db(env, 'adm2', { admin: true, verified: false }), 'accounts')));
  });

  it('existing members without an account doc keep working', async () => {
    const papa = db(env, 'papa');
    await assertSucceeds(setDoc(doc(papa, 'users/papa/tokens/t'), token));
    await assertSucceeds(getDoc(doc(papa, 'trips/legacy1')));
    await assertSucceeds(setDoc(doc(papa, `groups/${G}/trips/t2`), trip('papa')));
    await assertSucceeds(setDoc(doc(db(env, 'kid'), `groups/${G}/trips/t1/checks/vertrek:gas`), { done: true, by: 'kid', at: 2 }));
    await assertSucceeds(bootstrap(db(env, 'mama'), 'mama', 'g7', { before: [G] }));
  });

  it('accepting an invite (any domain) approves a pending user', async () => {
    await setAccount(env, 'nieuw', 'pending');
    await assertSucceeds(setDoc(doc(db(env, 'mama'), `groups/${G}/invites/nieuw@gmail.com`), invite('nieuw@gmail.com')));
    const f = db(env, 'nieuw', { email: 'nieuw@gmail.com' });
    await assertSucceeds(getDocs(query(collectionGroup(f, 'invites'), where('email', '==', 'nieuw@gmail.com'))));
    const b = writeBatch(f);
    b.set(doc(f, `groups/${G}/members/nieuw`), member('nieuw', 'lid', { email: 'nieuw@gmail.com' }));
    b.set(doc(f, 'users/nieuw'), { groups: [G] });
    b.delete(doc(f, `groups/${G}/invites/nieuw@gmail.com`));
    await assertSucceeds(b.commit());
    // Now in: the group, push, legacy trips; even before the Cloud Function updates accounts/{uid}.
    await assertSucceeds(getDoc(doc(f, `groups/${G}`)));
    await assertSucceeds(setDoc(doc(f, 'users/nieuw/tokens/t'), token));
    await assertSucceeds(getDoc(doc(f, 'trips/legacy1')));
  });

  it('a pending user may decline an invite', async () => {
    await seedInvite('nieuw@gmail.com');
    await assertSucceeds(deleteDoc(doc(db(env, 'nieuw', { email: 'nieuw@gmail.com' }), `groups/${G}/invites/nieuw@gmail.com`)));
  });
});
