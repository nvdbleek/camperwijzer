import { describe, expect, it } from 'vitest';
import type { Account } from '../../src/model/access';
import type { OutMessage } from './send';
import type { Lang } from './i18n';
import { AccessError, approveMember, decide, requestAccess, requestMessage, type AccessStore } from './access';

function fakeStore(init: { accounts?: Record<string, Account>; members?: string[]; invites?: string[]; admins?: string[]; langs?: Record<string, Lang> } = {}) {
  const accounts: Record<string, Account> = { ...init.accounts };
  const pushed: OutMessage[] = [];
  const store: AccessStore = {
    getAccount: async uid => (accounts[uid] ? { ...accounts[uid] } : null),
    createAccount: async (uid, a) => { if (accounts[uid]) return false; accounts[uid] = a; return true; },
    updateAccount: async (uid, patch) => { accounts[uid] = { ...accounts[uid]!, ...patch }; },
    isMember: async uid => (init.members ?? []).includes(uid),
    hasInvite: async email => (init.invites ?? []).includes(email),
    adminUids: async () => init.admins ?? [],
    langOf: async uid => init.langs?.[uid] ?? 'nl',
    push: async m => { pushed.push(...m); },
  };
  return { store, accounts, pushed };
}

const NOW = 1000;
const newUser = { uid: 'nieuw', email: 'Nieuw@Example.com', name: 'Nieuwe Gebruiker', emailVerified: true };

describe('requestAccess', () => {
  it('creates a pending request and pushes the admins', async () => {
    const { store, accounts, pushed } = fakeStore({ admins: ['adm'] });
    expect(await requestAccess(store, newUser, NOW)).toEqual({ status: 'pending' });
    expect(accounts.nieuw).toEqual({ email: 'nieuw@example.com', name: 'Nieuwe Gebruiker', status: 'pending', requested: NOW });
    expect(pushed).toEqual([{ uid: 'adm', data: requestMessage(accounts.nieuw!) }]);
    expect(pushed[0]!.data.url).toBe('/meer/aanvragen');
  });

  it('is idempotent: a second call does not push again', async () => {
    const { store, pushed } = fakeStore({ admins: ['adm'] });
    await requestAccess(store, newUser, NOW);
    expect(await requestAccess(store, newUser, NOW + 1)).toEqual({ status: 'pending' });
    expect(pushed.length).toBe(1);
  });

  it('does not push when an invite is already waiting', async () => {
    const { store, pushed } = fakeStore({ admins: ['adm'], invites: ['nieuw@example.com'] });
    expect(await requestAccess(store, newUser, NOW)).toEqual({ status: 'pending' });
    expect(pushed).toEqual([]);
  });

  it('existing members are approved right away (back-fill), without a push', async () => {
    const { store, accounts, pushed } = fakeStore({ admins: ['adm'], members: ['nieuw'] });
    expect(await requestAccess(store, newUser, NOW)).toEqual({ status: 'approved' });
    expect(accounts.nieuw).toMatchObject({ status: 'approved', via: 'lid', decided: NOW });
    expect(pushed).toEqual([]);
  });

  it('a pending account of someone who became a member is approved', async () => {
    const { store, accounts } = fakeStore({ accounts: { nieuw: { email: 'nieuw@example.com', name: 'N', status: 'pending', requested: 1 } }, members: ['nieuw'] });
    expect(await requestAccess(store, newUser, NOW)).toEqual({ status: 'approved' });
    expect(accounts.nieuw).toMatchObject({ status: 'approved', via: 'lid', requested: 1 });
  });

  it('admins (custom claim) are approved', async () => {
    const { store, accounts } = fakeStore();
    expect(await requestAccess(store, { ...newUser, admin: true }, NOW)).toEqual({ status: 'approved' });
    expect(accounts.nieuw?.via).toBe('admin');
  });

  it('a rejected account stays rejected', async () => {
    const { store, pushed } = fakeStore({ admins: ['adm'], accounts: { nieuw: { email: 'nieuw@example.com', name: 'N', status: 'rejected', requested: 1 } } });
    expect(await requestAccess(store, newUser, NOW)).toEqual({ status: 'rejected' });
    expect(pushed).toEqual([]);
  });

  it('needs a verified e-mail', async () => {
    const { store } = fakeStore();
    await expect(requestAccess(store, { ...newUser, emailVerified: false }, NOW)).rejects.toBeInstanceOf(AccessError);
    await expect(requestAccess(store, { uid: 'x' }, NOW)).rejects.toMatchObject({ code: 'failed-precondition' });
  });
});

describe('approve / reject', () => {
  const pending = (): Record<string, Account> => ({ nieuw: { email: 'nieuw@example.com', name: 'N', status: 'pending', requested: 1 } });

  it('admin approves', async () => {
    const { store, accounts } = fakeStore({ accounts: pending() });
    expect(await decide(store, { uid: 'adm', admin: true }, 'nieuw', 'approved', NOW)).toEqual({ status: 'approved' });
    expect(accounts.nieuw).toMatchObject({ status: 'approved', decided: NOW, decidedBy: 'adm', via: 'beheerder' });
  });

  it('admin rejects', async () => {
    const { store, accounts } = fakeStore({ accounts: pending() });
    await decide(store, { uid: 'adm', admin: true }, 'nieuw', 'rejected', NOW);
    expect(accounts.nieuw).toMatchObject({ status: 'rejected', decidedBy: 'adm' });
    expect(accounts.nieuw?.via).toBeUndefined();
  });

  it('non-admins cannot approve, not even themselves', async () => {
    const { store, accounts } = fakeStore({ accounts: pending() });
    await expect(decide(store, { uid: 'nieuw' }, 'nieuw', 'approved', NOW)).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(decide(store, { uid: 'nieuw', admin: false }, 'nieuw', 'approved', NOW)).rejects.toMatchObject({ code: 'permission-denied' });
    expect(accounts.nieuw?.status).toBe('pending');
  });

  it('validates the target', async () => {
    const { store } = fakeStore({ accounts: pending() });
    await expect(decide(store, { uid: 'adm', admin: true }, '../x', 'approved', NOW)).rejects.toMatchObject({ code: 'invalid-argument' });
    await expect(decide(store, { uid: 'adm', admin: true }, 42, 'approved', NOW)).rejects.toMatchObject({ code: 'invalid-argument' });
    await expect(decide(store, { uid: 'adm', admin: true }, 'onbekend', 'approved', NOW)).rejects.toMatchObject({ code: 'not-found' });
  });
});

describe('approveMember (invite accepted)', () => {
  it('approves a pending account via the invite', async () => {
    const { store, accounts } = fakeStore({ accounts: { nieuw: { email: 'nieuw@example.com', name: 'N', status: 'pending', requested: 1 } } });
    await approveMember(store, 'nieuw', { email: 'nieuw@example.com', name: 'N' }, false, NOW);
    expect(accounts.nieuw).toMatchObject({ status: 'approved', via: 'uitnodiging', decided: NOW, requested: 1 });
  });

  it('creates an approved account when there was none', async () => {
    const { store, accounts } = fakeStore();
    await approveMember(store, 'nieuw', { email: 'Nieuw@Example.com', name: 'Nieuw' }, false, NOW);
    expect(accounts.nieuw).toEqual({ email: 'nieuw@example.com', name: 'Nieuw', status: 'approved', requested: NOW, decided: NOW, via: 'uitnodiging' });
  });

  it('leaves an approved account alone', async () => {
    const approved: Account = { email: 'a@example.com', name: 'A', status: 'approved', requested: 1, decided: 2, decidedBy: 'adm', via: 'beheerder' };
    const { store, accounts } = fakeStore({ accounts: { a: approved } });
    await approveMember(store, 'a', { email: 'a@example.com' }, true, NOW);
    expect(accounts.a).toEqual(approved);
  });
});
