import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom';
import type { TripLoadDoc, Vehicle } from '../../model/types';
import { ownerLikeVehicle, skiTrip } from '../../engine/fixtures';

const role = vi.hoisted(() => ({ value: 'lid' }));
vi.mock('../../app/session', () => ({
  useSession: () => ({ groupId: 'g1', user: { uid: 'u1', displayName: 'Papa' }, me: { name: 'Papa', role: role.value } }),
}));
const state = vi.hoisted(() => ({ plan: null as TripLoadDoc | null }));
const api = vi.hoisted(() => ({ saveLoad: vi.fn(async () => {}), deleteLoad: vi.fn(async () => {}) }));
const veh: Vehicle = { ...ownerLikeVehicle, emptyKg: 2900, seats: 4, freshWaterL: 100 };
vi.mock('./data', () => ({
  ...api,
  useTrip: () => ({ data: skiTrip(), loading: false, error: null }),
  useVehicle: () => ({ data: veh, loading: false, error: null }),
  useLoadPlan: () => ({ data: state.plan, loading: false, error: null }),
}));

const { tripRoutes } = await import('./routes');
const { LoadCard, LoadNote } = await import('./LoadCard');
const renderAt = (path: string) =>
  render(<RouterProvider router={createMemoryRouter(tripRoutes.filter(r => r.path).map(r => ({ ...r, path: '/' + r.path })), { initialEntries: [path] })} />);
const open = async () => { renderAt('/trips/t1/gewicht'); return screen.findByRole('heading', { name: 'Gewicht en laadvermogen' }, { timeout: 5000 }); };

afterEach(() => { cleanup(); vi.clearAllMocks(); role.value = 'lid'; state.plan = null; });

describe('LoadScreen', () => {
  it('starts from defaults: total vs max mass, status, breakdown and what the running order includes', async () => {
    await open();
    // 2900 + 2×75 + 2×35 − 75 + fuel 6.3 + gas (2×16.5 − 16) + 4×25 + 50 = 3218
    expect(screen.getByText('3.218 / 3.500 kg · 282 kg over')).toBeTruthy();
    expect(screen.getAllByText('Ok').length).toBeGreaterThan(0);
    expect(screen.getByText(/Standaardwaarden: pas aan/)).toBeTruthy();
    expect(screen.getByText(/Zit er al in: bestuurder 75 kg, 90 % brandstof/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Gids: gewicht/ }).getAttribute('href')).toBe('/gids/gewicht');
    expect(screen.queryByRole('region', { name: 'Wijzigingen opslaan' })).toBeNull();
  });

  it('over the max mass: status, advice incl. weighbridge, and save writes the clamped plan', async () => {
    await open();
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Opties en accessoires' }), { target: { value: '300' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Vers water bij vertrek' }), { target: { value: '500' } });
    expect(screen.getByText(/kg te zwaar/)).toBeTruthy();
    expect(screen.getAllByText('Te zwaar').length).toBeGreaterThan(0);
    expect(screen.getByText(/Rij met ± 20 L water/)).toBeTruthy();
    expect(screen.getAllByText(/Weegbrug:/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Oostenrijk: geen tolerantie/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Opslaan' }));
    await waitFor(() => expect(api.saveLoad).toHaveBeenCalled());
    expect(api.saveLoad).toHaveBeenCalledWith('g1', 't1', expect.objectContaining({ fittedKg: 300, waterL: 100, bottles: 2, extras: [] }), 'u1');
  });

  it('bikes over the rear-wall limit and preset lines', async () => {
    await open();
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Fietsen op de drager' }), { target: { value: '2' } });
    expect(screen.getByText(/Fietsendrager te zwaar: 62 kg/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Sneeuwkettingen \(10 kg\)/ }));
    expect((screen.getByRole('textbox', { name: 'Omschrijving' }) as HTMLInputElement).value).toBe('Sneeuwkettingen');
    fireEvent.click(screen.getByRole('button', { name: 'Sneeuwkettingen verwijderen' }));
    expect(screen.queryByRole('textbox', { name: 'Omschrijving' })).toBeNull();
  });

  it('a saved plan is shown; kids can read but not change it', async () => {
    role.value = 'kind';
    state.plan = { waterL: 60, by: 'u2', at: 1 };
    await open();
    expect((screen.getByRole('spinbutton', { name: 'Vers water bij vertrek' }) as HTMLInputElement).value).toBe('60');
    expect((screen.getByRole('spinbutton', { name: 'Vers water bij vertrek' }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByText(/Standaardwaarden: pas aan/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Eigen regel/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Terug naar standaard' })).toBeNull();
  });
});

describe('LoadCard and LoadNote', () => {
  it('card: one-line summary linking to the calculator', () => {
    render(<MemoryRouter><LoadCard g="g1" trip={skiTrip()} vehicle={veh} /></MemoryRouter>);
    expect(screen.getByText('3.218 / 3.500 kg · 282 kg over')).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/trips/t1/gewicht');
  });

  it('note before departure only when tight or over', () => {
    const { container } = render(<MemoryRouter><LoadNote g="g1" trip={skiTrip()} vehicle={veh} /></MemoryRouter>);
    expect(container.textContent).toBe('');
    cleanup();
    state.plan = { fittedKg: 400, by: 'u1', at: 1 };
    render(<MemoryRouter><LoadNote g="g1" trip={skiTrip()} vehicle={veh} /></MemoryRouter>);
    expect(screen.getByText(/118 kg te zwaar/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Gewicht nakijken' })).toBeTruthy();
  });
});
