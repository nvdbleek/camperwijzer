/** Smoke tests: the screens of this workstream render with a mocked session and data. */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DEFAULT_PROFILES } from '../../model/types';

const member = { id: 'u1', uid: 'u1', name: 'Ouder Een', email: 'ouder@bleeken.eu', role: 'beheerder', profiles: ['ouders'], notifications: undefined, joined: 1 };
vi.mock('../../app/session', () => ({
  useSession: () => ({
    user: { uid: 'u1', email: 'ouder@bleeken.eu', displayName: 'Ouder Een', emailVerified: true },
    groupId: 'g1', group: { id: 'g1', name: 'Testgezin', timezone: 'Europe/Amsterdam' }, me: member,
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
  };
});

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
  it('Gezin lists members and invites', () => {
    at('/gezin');
    expect(screen.getByText('Ouder Een')).toBeTruthy();
    expect(screen.getByText('kind@bleeken.eu')).toBeTruthy();
  });
  it('Profielen and Thuis render', () => {
    at('/gezin/profielen');
    expect(screen.getByText('Chauffeur')).toBeTruthy();
    at('/gezin/thuis');
    expect(screen.getAllByText('Thuislocatie').length).toBeGreaterThan(0);
  });
  it('new vehicle: template fills the form and shows the save bar', () => {
    at('/camper/nieuw');
    fireEvent.click(screen.getByText(/Snel invullen/));
    expect((screen.getByLabelText('Merk') as HTMLInputElement).value).toBe('Carado');
    expect(screen.getByText('Opslaan')).toBeTruthy();
  });
  it('Meer and Meldingen render', () => {
    at('/meer');
    expect(screen.getByText('Uitloggen')).toBeTruthy();
    at('/meer/meldingen');
    expect(document.getElementById('push-settings-slot')).toBeTruthy();
    expect(screen.getByText('Vertrekochtend')).toBeTruthy();
  });
  it('Onboarding offers a new group', async () => {
    render(<MemoryRouter><Onboarding /></MemoryRouter>);
    expect(await screen.findByText(/Nieuw gezin maken/)).toBeTruthy();
  });
});
