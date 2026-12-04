/** Verifies the exact Firestore writes of the multi-document operations (the security rules depend on them). */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Op = [kind: 'set' | 'update' | 'delete', path: string, data?: unknown, opts?: unknown];
const log: { batches: Op[][]; single: Op[] } = { batches: [], single: [] };

vi.mock('./firebase', () => ({ db: {} }));
vi.mock('../app/session', () => ({ useSession: () => ({}) }));
vi.mock('firebase/firestore', () => {
  let n = 0;
  const ref = (path: string) => ({ path, id: path.split('/').pop() });
  return {
    doc: (_db: unknown, ...segs: string[]) => {
      if (typeof _db === 'object' && _db && 'col' in (_db as object)) return ref(`${(_db as { col: string }).col}/new${++n}`);
      return ref(segs.join('/'));
    },
    collection: (_db: unknown, ...segs: string[]) => ({ col: segs.join('/') }),
    collectionGroup: vi.fn(), query: vi.fn(), where: vi.fn(), getDocs: vi.fn(), getDoc: vi.fn(),
    setDoc: async (r: { path: string }, d: unknown) => { log.single.push(['set', r.path, d]); },
    updateDoc: async (r: { path: string }, d: unknown) => { log.single.push(['update', r.path, d]); },
    deleteDoc: async (r: { path: string }) => { log.single.push(['delete', r.path]); },
    arrayUnion: (...v: unknown[]) => ({ arrayUnion: v }),
    arrayRemove: (...v: unknown[]) => ({ arrayRemove: v }),
    writeBatch: () => {
      const ops: Op[] = [];
      log.batches.push(ops);
      const b = {
        set: (r: { path: string }, d: unknown, o?: unknown) => { ops.push(o ? ['set', r.path, d, o] : ['set', r.path, d]); return b; },
        update: (r: { path: string }, d: unknown) => { ops.push(['update', r.path, d]); return b; },
        delete: (r: { path: string }) => { ops.push(['delete', r.path]); return b; },
        commit: async () => undefined,
      };
      return b;
    },
  };
});

const ops = await import('./groupOps');
const me = { uid: 'u1', email: 'Ik@bleeken.eu', displayName: 'Ik' };

beforeEach(() => { log.batches = []; log.single = []; });

describe('groupOps writes', () => {
  it('createGroup: group + me as beheerder + default profiles + users index in one batch', async () => {
    const g = await ops.createGroup(me, ' Gezin ', 'Europe/Amsterdam');
    expect(log.batches).toHaveLength(1);
    const b = log.batches[0]!;
    expect(b.map(o => [o[0], o[1]])).toEqual([
      ['set', `groups/${g}`], ['set', `groups/${g}/members/u1`],
      ['set', `groups/${g}/profiles/iedereen`], ['set', `groups/${g}/profiles/ouders`], ['set', `groups/${g}/profiles/chauffeur`],
      ['set', `groups/${g}/profiles/kinderen`], ['set', `groups/${g}/profiles/keuken`],
      ['set', 'users/u1'],
    ]);
    expect(b[0]![2]).toMatchObject({ name: 'Gezin', createdBy: 'u1', timezone: 'Europe/Amsterdam' });
    expect(b[1]![2]).toMatchObject({ uid: 'u1', email: 'ik@bleeken.eu', role: 'beheerder', profiles: ['ouders'] });
    expect(b[7]![2]).toEqual({ groups: { arrayUnion: [g] } });
    expect(b[7]![3]).toEqual({ merge: true });
  });

  it('acceptInvite: member with the invite role/profiles + users index + delete invite in one batch', async () => {
    await ops.acceptInvite(me, { groupId: 'g1', email: 'ik@bleeken.eu', role: 'kind', profiles: ['kinderen'], invitedBy: 'u0', created: 1 });
    expect(log.batches).toHaveLength(1);
    const b = log.batches[0]!;
    expect(b.map(o => [o[0], o[1]])).toEqual([['set', 'groups/g1/members/u1'], ['set', 'users/u1'], ['delete', 'groups/g1/invites/ik@bleeken.eu']]);
    expect(b[0]![2]).toMatchObject({ role: 'kind', profiles: ['kinderen'], email: 'ik@bleeken.eu' });
  });

  it('createInvite: lowercased doc id and email', async () => {
    await ops.createInvite('g1', { email: ' Nieuw@Bleeken.EU ', role: 'lid', profiles: [] }, { uid: 'u1', name: 'Ik' }, 'Gezin');
    expect(log.single[0]![1]).toBe('groups/g1/invites/nieuw@bleeken.eu');
    expect(log.single[0]![2]).toMatchObject({ email: 'nieuw@bleeken.eu', role: 'lid', invitedBy: 'u1', groupName: 'Gezin' });
  });

  it('deleteProfile: profile + members + invites in one batch; never iedereen', async () => {
    await ops.deleteProfile('g1', 'keuken',
      [{ uid: 'a', profiles: ['keuken'] }, { uid: 'b', profiles: [] }] as never,
      [{ email: 'x@bleeken.eu', profiles: ['keuken'] }] as never);
    expect(log.batches[0]!.map(o => [o[0], o[1]])).toEqual([
      ['delete', 'groups/g1/profiles/keuken'], ['update', 'groups/g1/members/a'], ['update', 'groups/g1/invites/x@bleeken.eu'],
    ]);
    await expect(ops.deleteProfile('g1', 'iedereen', [], [])).rejects.toThrow();
  });

  it('removeMember: removing myself also updates my users index', async () => {
    await ops.removeMember('g1', 'u2', 'u1');
    expect(log.batches[0]!.map(o => o[1])).toEqual(['groups/g1/members/u2']);
    await ops.removeMember('g1', 'u1', 'u1');
    expect(log.batches[1]!.map(o => o[1])).toEqual(['groups/g1/members/u1', 'users/u1']);
  });
});
