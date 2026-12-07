/**
 * Access requests and admin approval (DESIGN §11a).
 *
 * accounts/{uid} is the only source of the approval status and is written only here (admin SDK); the
 * Firestore rules forbid all client writes, so nobody can approve themselves. Admins are recognised by the
 * custom claim `admin: true` (scripts/set-admin.mjs), never by an e-mail address.
 *
 * The logic works on a small AccessStore so it can be unit-tested with an in-memory fake; firestoreStore()
 * is the real implementation.
 */
import type { Firestore } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import type { Messaging } from 'firebase-admin/messaging';
import { P } from '../../src/model/paths';
import type { Account, AccountStatus, ApprovalVia } from '../../src/model/access';
import { sendToUsers, userLang, type OutMessage } from './send';
import { perLang, t, type Lang } from './i18n';

export interface AccessStore {
  getAccount(uid: string): Promise<Account | null>;
  /** Creates the doc; false when it already exists. */
  createAccount(uid: string, a: Account): Promise<boolean>;
  updateAccount(uid: string, patch: Partial<Account>): Promise<void>;
  /** True when the user is a member of at least one group of their users/{uid} index. */
  isMember(uid: string): Promise<boolean>;
  /** True when an open invite exists for this (lowercase) e-mail address. */
  hasInvite(email: string): Promise<boolean>;
  adminUids(): Promise<string[]>;
  /** The user's language for pushes (Dutch when unknown). */
  langOf(uid: string): Promise<Lang>;
  push(messages: OutMessage[]): Promise<void>;
}

export type AccessErrorCode = 'unauthenticated' | 'permission-denied' | 'failed-precondition' | 'invalid-argument' | 'not-found';

/** Error with a Firebase HttpsError code; index.ts converts it. */
export class AccessError extends Error {
  readonly code: AccessErrorCode;
  constructor(code: AccessErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface Caller {
  uid: string;
  email?: string;
  name?: string;
  emailVerified?: boolean;
  /** Custom claim admin: true. */
  admin?: boolean;
}

const clip = (s: string, n: number) => s.trim().slice(0, n);

/** The push to every admin about a new request, in the admin's language. */
export function requestMessage(a: Pick<Account, 'name' | 'email'>, lang: Lang = 'nl'): OutMessage['data'] {
  const who = a.name ? `${a.name} (${a.email})` : a.email;
  const T = t(lang);
  return { title: T.accessTitle, body: T.accessBody(who), url: '/meer/aanvragen', tag: 'toegang' };
}

/**
 * Called by the app after sign-in while accounts/{uid} is missing or pending.
 * Admins and existing members are approved right away (lazy back-fill for users from before approval);
 * everyone else gets a pending request and the admins a push, unless an invite is already waiting for them.
 */
export async function requestAccess(store: AccessStore, caller: Caller, now: number): Promise<{ status: AccountStatus }> {
  if (!caller.uid) throw new AccessError('unauthenticated', 'Log eerst in.');
  if (!caller.email || caller.emailVerified !== true) throw new AccessError('failed-precondition', 'Je e-mailadres is niet bevestigd.');
  const existing = await store.getAccount(caller.uid);
  if (existing?.status === 'approved') return { status: 'approved' };
  const via: ApprovalVia | null = caller.admin ? 'admin' : (await store.isMember(caller.uid)) ? 'lid' : null;
  if (existing) {
    if (!via) return { status: existing.status };
    await store.updateAccount(caller.uid, { status: 'approved', decided: now, via });
    return { status: 'approved' };
  }
  const email = clip(caller.email.toLowerCase(), 254);
  const account: Account = {
    email,
    name: clip(caller.name || email.split('@')[0] || '', 80),
    status: via ? 'approved' : 'pending',
    requested: now,
    ...(via ? { decided: now, via } : {}),
  };
  if (!(await store.createAccount(caller.uid, account))) {
    // Created concurrently (second tab, or the member trigger): report what is there.
    return { status: (await store.getAccount(caller.uid))?.status ?? 'pending' };
  }
  if (account.status === 'pending' && !(await store.hasInvite(email))) {
    const admins = await store.adminUids();
    if (admins.length) {
      const msg = perLang(lang => requestMessage(account, lang));
      const langs = await Promise.all(admins.map(uid => store.langOf(uid)));
      await store.push(admins.map((uid, i) => ({ uid, data: msg(langs[i]!) })));
    }
  }
  return { status: account.status };
}

/** approveUser / rejectUser: only for callers with the admin claim. */
export async function decide(
  store: AccessStore, caller: Caller, target: unknown, status: 'approved' | 'rejected', now: number,
): Promise<{ status: AccountStatus }> {
  if (!caller.uid) throw new AccessError('unauthenticated', 'Log eerst in.');
  if (caller.admin !== true) throw new AccessError('permission-denied', 'Alleen een beheerder van Camperwijzer kan aanvragen beoordelen.');
  if (typeof target !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(target)) throw new AccessError('invalid-argument', 'Ongeldige gebruiker.');
  const account = await store.getAccount(target);
  if (!account) throw new AccessError('not-found', 'Deze aanvraag bestaat niet.');
  await store.updateAccount(target, {
    status, decided: now, decidedBy: caller.uid, ...(status === 'approved' ? { via: 'beheerder' as const } : {}),
  });
  return { status };
}

/**
 * groups/{g}/members/{uid} was created. Clients can only create a member doc by bootstrapping a group (rules:
 * approved users only) or by accepting an invite of an existing family, so this marks the account approved:
 * accepting an invite is the approval.
 */
export async function approveMember(
  store: AccessStore, uid: string, member: { email?: string; name?: string }, isCreator: boolean, now: number,
): Promise<void> {
  const existing = await store.getAccount(uid);
  if (existing?.status === 'approved') return;
  const via: ApprovalVia = isCreator ? 'lid' : 'uitnodiging';
  if (existing) { await store.updateAccount(uid, { status: 'approved', decided: now, via }); return; }
  const email = clip((member.email ?? '').toLowerCase(), 254);
  const created = await store.createAccount(uid, {
    email, name: clip(member.name || email.split('@')[0] || '', 80), status: 'approved', requested: now, decided: now, via,
  });
  if (!created) await store.updateAccount(uid, { status: 'approved', decided: now, via });
}

const ALREADY_EXISTS = 6;

/** Uids with the custom claim admin: true (small user base: one pass over the Auth users). */
export async function listAdminUids(auth: Auth): Promise<string[]> {
  const out: string[] = [];
  let pageToken: string | undefined;
  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const u of page.users) if (u.customClaims?.admin === true) out.push(u.uid);
    pageToken = page.pageToken;
  } while (pageToken);
  return out;
}

export function firestoreStore(db: Firestore, messaging: Messaging, auth: Auth): AccessStore {
  return {
    async getAccount(uid) {
      const s = await db.doc(P.account(uid)).get();
      return s.exists ? (s.data() as Account) : null;
    },
    async createAccount(uid, a) {
      try {
        await db.doc(P.account(uid)).create(a);
        return true;
      } catch (e) {
        if ((e as { code?: number }).code === ALREADY_EXISTS) return false;
        throw e;
      }
    },
    async updateAccount(uid, patch) { await db.doc(P.account(uid)).set(patch, { merge: true }); },
    async isMember(uid) {
      const u = await db.doc(P.user(uid)).get();
      const groups = (u.get('groups') ?? []) as unknown[];
      for (const g of groups.slice(0, 10)) {
        if (typeof g === 'string' && g && (await db.doc(P.member(g, uid)).get()).exists) return true;
      }
      return false;
    },
    async hasInvite(email) {
      const q = await db.collectionGroup('invites').where('email', '==', email).limit(1).get();
      return !q.empty;
    },
    adminUids: () => listAdminUids(auth),
    langOf: uid => userLang(db, uid),
    async push(messages) { await sendToUsers(db, messaging, messages); },
  };
}
