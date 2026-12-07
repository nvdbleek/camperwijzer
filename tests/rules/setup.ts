import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, setDoc, type Firestore } from 'firebase/firestore';

export const G = 'fam';

/** `storage`: also load storage.rules into the Storage emulator (npm run test:rules starts both). */
export async function makeEnv(opts: { storage?: boolean } = {}): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: 'demo-camperwijzer',
    firestore: { rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8') },
    ...(opts.storage ? { storage: { rules: readFileSync(resolve(process.cwd(), 'storage.rules'), 'utf8') } } : {}),
  });
}

/** Authenticated Firestore for a user; default: verified address on any domain. `admin` = custom claim. */
export function db(
  env: RulesTestEnvironment,
  uid: string,
  opts: { email?: string; verified?: boolean; admin?: boolean } = {},
): Firestore {
  return env
    .authenticatedContext(uid, {
      email: opts.email ?? `${uid}@example.com`,
      email_verified: opts.verified ?? true,
      ...(opts.admin ? { admin: true } : {}),
    })
    .firestore();
}

/** accounts/{uid} as the Cloud Functions write it (rules disabled: clients can never write it). */
export async function setAccount(
  env: RulesTestEnvironment,
  uid: string,
  status: 'pending' | 'approved' | 'rejected',
): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `accounts/${uid}`), {
      email: `${uid}@example.com`,
      name: uid,
      status,
      requested: 1,
    });
  });
}

export const prefs = () => ({ enabled: true, mutedMoments: [], quietHours: null });

export const member = (uid: string, role: 'beheerder' | 'lid' | 'kind', extra = {}) => ({
  name: uid,
  email: `${uid}@example.com`,
  role,
  profiles: role === 'kind' ? ['kinderen'] : ['ouders'],
  notifications: prefs(),
  joined: 1,
  ...extra,
});

export const trip = (createdBy: string, extra = {}) => ({
  name: 'Sölden',
  vehicleId: 'carado',
  season: 'winter',
  ski: true,
  countries: ['NL', 'DE', 'AT'],
  people: { adults: 2, children: 2 },
  depart: '2026-12-18T07:00',
  returnHome: '2027-01-02T18:00',
  timezone: 'Europe/Amsterdam',
  stops: [],
  phase: { kind: 'voorbereiding' },
  assignments: {},
  created: 1,
  createdBy,
  ...extra,
});

/** Seed group "fam" with mama (beheerder), papa (lid), kid (kind), a trip and a legacy trip. */
export async function seed(env: RulesTestEnvironment): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();
    await setDoc(doc(f, `groups/${G}`), {
      name: 'Gezin',
      createdBy: 'mama',
      created: 1,
      timezone: 'Europe/Amsterdam',
    });
    await setDoc(doc(f, `groups/${G}/members/mama`), member('mama', 'beheerder'));
    await setDoc(doc(f, `groups/${G}/members/papa`), member('papa', 'lid'));
    await setDoc(doc(f, `groups/${G}/members/kid`), member('kid', 'kind'));
    await setDoc(doc(f, `groups/${G}/profiles/iedereen`), { name: 'Iedereen', color: '#5f6368' });
    await setDoc(doc(f, `groups/${G}/trips/t1`), trip('mama'));
    await setDoc(doc(f, `groups/${G}/trips/t1/checks/vertrek:gas`), {
      done: false,
      by: null,
      at: null,
    });
    await setDoc(doc(f, `groups/${G}/trips/t1/custom/c1`), {
      moment: 'inpakken',
      text: 'Sleeën',
      profile: 'kinderen',
      created: 1,
      createdBy: 'papa',
    });
    await setDoc(doc(f, `groups/${G}/notifications/n1`), { moment: 'vertrek', to: ['mama'] });
    // Members from before the approval layer: a users index, but no accounts/{uid} doc.
    await setDoc(doc(f, `users/mama`), { groups: [G] });
    await setDoc(doc(f, `users/papa`), { groups: [G] });
    await setDoc(doc(f, `users/kid`), { groups: [G] });
    await setDoc(doc(f, `users/mama/tokens/tk1`), {
      token: 'abc',
      platform: 'web',
      lastSeen: 1,
    });
    await setDoc(doc(f, `trips/legacy1`), { name: 'Oude trip' });
    await setDoc(doc(f, `trips/legacy1/checks/x`), { done: true });
  });
}
