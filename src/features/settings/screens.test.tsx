/** Smoke tests: the screens of this workstream render with a mocked session and data. */
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DEFAULT_PROFILES } from '../../model/types';

const member = { id: 'u1', uid: 'u1', name: 'Ouder Een', email: 'ouder@bleeken.eu', role: 'beheerder', profiles: ['ouders'], notifications: undefined, joined: 1 };
vi.mock('../../app/session', () => ({
  useSession: () => ({
    user: { uid: 'u1', email: 'ouder@bleeken.eu', displayName: 'Ouder Een', emailVerified: true },
    groupId: 'g1', groupIds: ['g1'], groupLoading: false, group: { id: 'g1', name: 'Testgezin', timezone: 'Europe/Amsterdam' }, me: member,
    logout: vi.fn(),
  }),
}));
vi.mock('../../lib/groupOps', () => {
  const live = <T,>(data: T) => ({ data, loading: false, error: null });
  return {
    useMembers: () => live([member]),
    useInvites: () => live([{ id: 'kind@bleeken.eu', email: 'kind@bleeken.eu', role: 'kind', profiles: ['kinderen'] }]),
    useProfiles: () => live(DEFAULT_PROFILES),
    useVehicles: () => live([]),
    useVehicle: () => live(null),
    useHome: () => live(null),
    useIsAdmin: () => true,
    useIsChild: () => false,
    newVehicleId: () => 'v-new',
    listLegacyTrips: async () => [],
    findMyInvites: async () => [],
    createPersonalGroup: vi.fn(async () => 'g-new'),
    setActiveGroup: vi.fn(), joinFamily: vi.fn(), spaceStatus: vi.fn(),
    saveMyNotifications: vi.fn(async () => {}),
  };
});
// A family with several members: no nudge (optional families are tested in group/onboarding).
vi.mock('../group/onboarding/useSoloSpace', () => ({
  useSoloSpace: () => ({ solo: false, dismissed: false, dismiss: vi.fn() }),
  useMyInvites: () => ({ invites: [], reload: vi.fn() }),
}));

const { groupRoutes, Onboarding } = await import('../group/routes');
const { vehicleRoutes } = await import('../vehicle/routes');
const { settingsRoutes } = await import('./routes');

function at(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>{[...groupRoutes, ...vehicleRoutes, ...settingsRoutes].map(r => <Route key={r.path} path={r.path!} element={r.element} />)}</Routes>
    </MemoryRouter>,
  );
}

describe('screens', () => {
  it('Gezin lists members and invites', async () => {
    at('/gezin');
    expect(await screen.findByText('Ouder Een')).toBeTruthy();
    expect(screen.getByText('kind@bleeken.eu')).toBeTruthy();
  });
  it('Profielen and Thuis render', async () => {
    at('/gezin/profielen');
    expect(await screen.findByText('Chauffeur')).toBeTruthy();
    at('/gezin/thuis');
    expect((await screen.findAllByText('Thuislocatie')).length).toBeGreaterThan(0);
  });
  it('new vehicle: template fills the form and shows the save bar', async () => {
    at('/camper/nieuw');
    fireEvent.click(await screen.findByRole('button', { name: /^I338/ }));
    expect((screen.getByLabelText('Merk') as HTMLInputElement).value).toBe('Carado');
    expect(screen.getByText('Opslaan')).toBeTruthy();
  });
  it('Meer and Meldingen render', async () => {
    at('/meer');
    expect(await screen.findByText('Uitloggen')).toBeTruthy();
    at('/meer/meldingen');
    expect(await screen.findByText('Vertrekochtend')).toBeTruthy();
    expect(document.getElementById('push-settings-slot')).toBeTruthy();
  });
  it('Meldingen: the stop alarm switch (weer-plek) is saved in mutedMoments', async () => {
    const { saveMyNotifications } = await import('../../lib/groupOps');
    cleanup();
    at('/meer/meldingen');
    const box = await screen.findByRole('switch', { name: 'Wind en vorst op de camping' }) as HTMLInputElement;
    expect(screen.getByText(/waar jullie vannacht staan/)).toBeTruthy();
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    fireEvent.click(screen.getByText('Opslaan'));
    await waitFor(() => expect(saveMyNotifications).toHaveBeenCalledTimes(1));
    expect(vi.mocked(saveMyNotifications).mock.calls[0]![2].mutedMoments).toEqual(['weer-plek']);
  });
  it('Onboarding without an invite starts a personal space right away', async () => {
    const { createPersonalGroup } = await import('../../lib/groupOps');
    render(<MemoryRouter><Onboarding /></MemoryRouter>);
    expect(await screen.findByText(/Je camper wordt klaargezet/)).toBeTruthy();
    // The group is created in an effect after the invite lookup; wait for it (slow CI machines).
    await waitFor(() => expect(createPersonalGroup).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Nieuw gezin maken/)).toBeNull();
  });
});
