/** Optional families (DESIGN §3.1a): personal space, the nudge, joining a family later. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DEFAULT_PROFILES } from '../../../model/types';
import { dismissNudge, isNudgeDismissed, isSolo, personalGroupName } from './personal';

const me = { id: 'u1', uid: 'u1', name: 'Ouder Een', email: 'ouder@bleeken.eu', role: 'beheerder', profiles: ['ouders'], joined: 1 };
const state = vi.hoisted(() => ({
  members: [] as unknown[],
  invites: [] as unknown[],
  myInvites: [] as unknown[],
  groupIds: ['g1'],
  status: { solo: true, empty: true },
}));

vi.mock('../../../app/session', () => ({
  useSession: () => ({
    user: { uid: 'u1', email: 'ouder@bleeken.eu', displayName: 'Ouder Een', emailVerified: true },
    groupId: 'g1', groupIds: state.groupIds, groupLoading: false,
    group: { id: 'g1', name: 'Camper van Ouder', timezone: 'Europe/Amsterdam' }, me,
    logout: vi.fn(),
  }),
}));
vi.mock('../../../lib/hooks', () => ({
  useCollection: (path: string | null) => ({
    data: path?.endsWith('/members') ? state.members : path?.endsWith('/invites') ? state.invites : [],
    loading: false, error: null,
  }),
  useDoc: (path: string | null) => ({ data: path === 'groups/g2' ? { id: 'g2', name: 'Familie Voorbeeld' } : null, loading: false, error: null }),
}));
vi.mock('../../../lib/groupOps', () => {
  const live = <T,>(data: T) => ({ data, loading: false, error: null });
  return {
    useMembers: () => live(state.members),
    useInvites: () => live(state.invites),
    useProfiles: () => live(DEFAULT_PROFILES),
    useHome: () => live(null),
    useIsAdmin: () => true,
    findMyInvites: vi.fn(async () => state.myInvites),
    listLegacyTrips: async () => [],
    createPersonalGroup: vi.fn(async () => 'g-new'),
    spaceStatus: vi.fn(async () => state.status),
    joinFamily: vi.fn(async () => 'deleted'),
    setActiveGroup: vi.fn(async () => undefined),
    renameGroup: vi.fn(async () => undefined),
    createInvite: vi.fn(), revokeInvite: vi.fn(), updateMember: vi.fn(), removeMember: vi.fn(), acceptInvite: vi.fn(),
  };
});

// A simple in-memory localStorage (the test environment's one is not always complete).
const mem = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); },
  removeItem: (k: string) => { mem.delete(k); }, clear: () => mem.clear(),
});

const ops = await import('../../../lib/groupOps');
const { GezinPage } = await import('../GezinPage');
const { Onboarding } = await import('../Onboarding');
const { TripsFamilyNudge } = await import('./FamilyNudge');

const invite = { groupId: 'g9', email: 'ouder@bleeken.eu', role: 'lid', profiles: ['ouders'], invitedBy: 'x', created: 1, groupName: 'Familie Voorbeeld', invitedByName: 'Partner' };

function at(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<TripsFamilyNudge />} />
        <Route path="/gezin" element={<GezinPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  state.members = [me];
  state.invites = [];
  state.myInvites = [];
  state.groupIds = ['g1'];
  state.status = { solo: true, empty: true };
});

describe('personal helpers', () => {
  it('names the personal space after the first name', () => {
    expect(personalGroupName('Ouder Een')).toBe('Camper van Ouder');
    expect(personalGroupName('  ')).toBe('Mijn camper');
    expect(personalGroupName(null)).toBe('Mijn camper');
  });
  it('solo = exactly one member, no invites, loaded', () => {
    expect(isSolo(1, 0, false)).toBe(true);
    expect(isSolo(1, 1, false)).toBe(false);
    expect(isSolo(2, 0, false)).toBe(false);
    expect(isSolo(1, 0, true)).toBe(false);
  });
  it('remembers dismissal per group', () => {
    expect(isNudgeDismissed('g1')).toBe(false);
    dismissNudge('g1');
    expect(isNudgeDismissed('g1')).toBe(true);
    expect(isNudgeDismissed('g2')).toBe(false);
  });
});

describe('nudge', () => {
  it('Trips: shows the nudge while alone, hides it after "Niet nu"', async () => {
    at('/');
    expect(await screen.findByText('Samen op pad?')).toBeTruthy();
    expect(screen.getByText('Gezin maken').getAttribute('href')).toBe('/gezin?maak=1');
    fireEvent.click(screen.getByText('Niet nu'));
    expect(screen.queryByText('Samen op pad?')).toBeNull();
    expect(isNudgeDismissed('g1')).toBe(true);
  });
  it('Trips: no nudge in a family', () => {
    state.members = [me, { ...me, id: 'u2', uid: 'u2' }];
    at('/');
    expect(screen.queryByText('Samen op pad?')).toBeNull();
  });
  it('Trips: no nudge once someone is invited', () => {
    state.invites = [{ id: 'x@bleeken.eu', email: 'x@bleeken.eu' }];
    at('/');
    expect(screen.queryByText('Samen op pad?')).toBeNull();
  });
  it('Trips: a pending invite wins over the nudge', async () => {
    state.myInvites = [invite];
    at('/');
    expect(await screen.findByText(/uitgenodigd voor Familie Voorbeeld/)).toBeTruthy();
    expect(screen.queryByText('Samen op pad?')).toBeNull();
  });
  it('Gezin: dismissed nudge leaves a small entry point; "Gezin maken" asks a name, then the invite', async () => {
    dismissNudge('g1');
    at('/gezin');
    expect(screen.queryByText('Samen op pad?')).toBeNull();
    fireEvent.click(await screen.findByText('Gezin maken'));
    const name = screen.getByLabelText('Naam') as HTMLInputElement;
    expect(name.value).toBe(''); // the automatic name is not suggested as family name
    fireEvent.change(name, { target: { value: 'Familie Test' } });
    fireEvent.click(screen.getByText('Verder'));
    await waitFor(() => expect(ops.renameGroup).toHaveBeenCalledWith('g1', 'Familie Test'));
    expect(await screen.findByText('Iemand uitnodigen', { selector: 'h2' })).toBeTruthy();
  });
  it('Gezin: ?maak=1 opens the family flow', async () => {
    at('/gezin?maak=1');
    expect(await screen.findByText('Gezin maken', { selector: 'h2' })).toBeTruthy();
  });
});

describe('joining a family from a personal space', () => {
  it('empty personal space: says it is cleaned up, then joins', async () => {
    state.myInvites = [invite];
    at('/gezin');
    fireEvent.click(await screen.findByText('Bekijken'));
    expect(await screen.findByText(/is nog leeg en wordt opgeruimd/)).toBeTruthy();
    fireEvent.click(screen.getByText('Lid worden'));
    await waitFor(() => expect(ops.joinFamily).toHaveBeenCalledWith(
      { uid: 'u1', email: 'ouder@bleeken.eu', displayName: 'Ouder Een' }, invite, 'g1', ['g1']));
  });
  it('personal space with trips: warns that nothing moves along', async () => {
    state.myInvites = [invite];
    state.status = { solo: true, empty: false };
    at('/gezin');
    fireEvent.click(await screen.findByText('Bekijken'));
    expect(await screen.findByText(/gaan niet mee/)).toBeTruthy();
  });
  it('other spaces can be opened again', async () => {
    state.members = [me, { ...me, id: 'u2', uid: 'u2' }];
    state.groupIds = ['g1', 'g2'];
    at('/gezin');
    fireEvent.click(await screen.findByText('Familie Voorbeeld'));
    await waitFor(() => expect(ops.setActiveGroup).toHaveBeenCalledWith('u1', ['g1', 'g2'], 'g2'));
  });
});

describe('onboarding', () => {
  it('with an invite: shows it and offers to start alone first', async () => {
    state.myInvites = [invite];
    render(<MemoryRouter><Onboarding /></MemoryRouter>);
    expect(await screen.findByText(/uitgenodigd voor Familie Voorbeeld/)).toBeTruthy();
    expect(ops.createPersonalGroup).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Eerst zelf beginnen'));
    await waitFor(() => expect(ops.createPersonalGroup).toHaveBeenCalledTimes(1));
  });
  it('without an invite: creates the personal space once', async () => {
    render(<MemoryRouter><Onboarding /></MemoryRouter>);
    expect(await screen.findByText(/klaargezet/)).toBeTruthy();
    await waitFor(() => expect(ops.createPersonalGroup).toHaveBeenCalledTimes(1));
  });
});
