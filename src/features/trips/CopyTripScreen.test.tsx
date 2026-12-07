import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useParams } from 'react-router-dom';
import type { CustomItem, Trip } from '../../model/types';
import { suggestDepart } from './CopyTripScreen';

const role = vi.hoisted(() => ({ value: 'lid' }));
vi.mock('../../app/session', () => ({
  useSession: () => ({ groupId: 'g1', user: { uid: 'u1', displayName: 'Papa' }, me: { name: 'Papa', role: role.value } }),
}));

// Fictional trip (public repo).
const trip: Trip = {
  id: 't1', name: 'Skireis 2026', vehicleId: 'v1', season: 'winter', ski: true, countries: ['NL', 'AT'],
  people: { adults: 2, children: 0 }, depart: '2026-12-18T07:00', returnHome: '2026-12-28T18:00', timezone: 'Europe/Amsterdam',
  stops: [{ id: 's1', type: 'bestemming', name: 'Camping Voorbeeld', arrive: '2026-12-18T16:00', depart: '2026-12-28T09:00' }],
  phase: { kind: 'thuis' }, assignments: { 'vignet-at': { type: 'member', uid: 'u1' } }, created: 1, createdBy: 'u1',
};
const custom: CustomItem[] = [{ id: 'c1', moment: 'inpakken', text: 'Knuffel', profile: 'iedereen', created: 1, createdBy: 'u1' }];
vi.mock('./data', () => ({
  useTrip: () => ({ data: trip, loading: false, error: null }),
  useCustom: () => ({ data: custom, loading: false, error: null }),
  useMembers: () => [{ uid: 'u1', name: 'Papa', profiles: [] }],
  useProfiles: () => [{ id: 'iedereen', name: 'Iedereen', color: '#888' }],
}));
vi.mock('./shoppingData', () => ({ useShopping: () => ({ data: [{ id: 'x', text: 'melk', done: true, createdBy: 'u1', created: 1 }], loading: false, error: null }) }));
const api = vi.hoisted(() => ({ copyTrip: vi.fn(() => ({ id: 'nieuw1', written: new Promise<void>(() => {}) })) }));
vi.mock('./copyData', () => api);

const { CopyTripScreen } = await import('./CopyTripScreen');
function Landed() { return <p>Trip {useParams().id}</p>; }
const renderAt = (path: string) => render(<RouterProvider router={createMemoryRouter([
  { path: '/trips/:id/kopieren', element: <CopyTripScreen /> },
  { path: '/trips/:id', element: <Landed /> },
], { initialEntries: [path] })} />);

afterEach(() => { cleanup(); vi.clearAllMocks(); role.value = 'lid'; });

describe('CopyTripScreen', () => {
  it('copies with a new departure date and opens the new trip without waiting for the server', async () => {
    renderAt('/trips/t1/kopieren');
    const date = await screen.findByLabelText(/^Nieuwe vertrekdatum/);
    fireEvent.change(date, { target: { value: '2027-12-17' } });
    expect((screen.getByLabelText('Naam') as HTMLInputElement).value).toBe('Skireis 2027');
    expect(screen.getByText(/17 dec.* – 27 dec.* · 1 stop/)).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: /Boodschappenlijst meenemen/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Trip kopiëren' }));
    expect(api.copyTrip).toHaveBeenCalledWith('g1',
      expect.objectContaining({ trip, custom, memberUids: ['u1'], profileIds: ['iedereen'] }),
      { departDate: '2027-12-17', name: 'Skireis 2027', shopping: true, assignments: true }, 'u1');
    expect(await screen.findByText('Trip nieuw1')).toBeTruthy();
  });

  it('kids cannot copy', async () => {
    role.value = 'kind';
    renderAt('/trips/t1/kopieren');
    expect(await screen.findByText('Alleen volwassenen kunnen dit wijzigen.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Trip kopiëren' })).toBeNull();
  });

  it('suggests the same day in the coming year', () => {
    expect(suggestDepart(trip, '2026-12-07')).toBe('2026-12-18');
    expect(suggestDepart(trip, '2026-12-20')).toBe('2027-12-18');
    expect(suggestDepart({ ...trip, depart: '2024-02-29T07:00' }, '2025-01-01')).toBe('2025-02-28');
  });
});
