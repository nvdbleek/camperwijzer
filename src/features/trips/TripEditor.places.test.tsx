import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import type { PhotonResponse } from '../places/photon';
import { clearPlaceCache } from '../places/search';

vi.mock('../../app/session', () => ({
  useSession: () => ({ groupId: 'g1', group: { timezone: 'Europe/Amsterdam' }, user: { uid: 'u1' } }),
}));
vi.mock('./data', () => ({
  useTrip: () => ({ data: null, loading: false, error: null }),
  useVehicles: () => ({ data: [], loading: false, error: null }),
  useTrips: () => ({ data: [], loading: false, error: null }),
  saveTrip: vi.fn(async () => {}),
  deleteTrip: vi.fn(async () => {}),
  newId: () => 't1',
}));

const { tripRoutes } = await import('./routes');

const PHOTON: PhotonResponse = {
  features: [
    {
      geometry: { type: 'Point', coordinates: [10.9629594, 47.072801] },
      properties: { osm_type: 'W', osm_id: 1, osm_key: 'tourism', osm_value: 'camp_site', name: 'Camping Testdal', city: 'Testdorf', country: 'Österreich', countrycode: 'AT' },
    },
    {
      geometry: { type: 'Point', coordinates: [9.9, 49.8] },
      properties: { osm_type: 'N', osm_id: 2, osm_key: 'tourism', osm_value: 'caravan_site', name: 'Stellplatz Test', city: 'Teststadt', country: 'Deutschland', countrycode: 'DE' },
    },
  ],
};

const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({ ok: true, status: 200, json: async () => PHOTON }) as Response);

beforeEach(() => { clearPlaceCache(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); fetchMock.mockClear(); });

const renderEditor = () =>
  render(<RouterProvider router={createMemoryRouter(tripRoutes.filter(r => r.path).map(r => ({ ...r, path: '/' + r.path })), { initialEntries: ['/trips/nieuw'] })} />);

describe('TripEditor place search', { timeout: 20000 }, () => {
  it('typing a name shows suggestions; picking one fills the stop', async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole('button', { name: /Bestemming/ }, { timeout: 5000 }));
    const search = screen.getByLabelText('Zoek camping of plaats');
    fireEvent.change(search, { target: { value: 'Ca' } });
    fireEvent.change(search, { target: { value: 'Camping Testdal' } });

    const pick = await screen.findByRole('button', { name: /Camping Testdal/ }, { timeout: 5000 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('q')).toBe('Camping Testdal');
    // First stop: no bias at all (never home).
    expect(url.searchParams.has('lat')).toBe(false);
    expect(within(pick).getByText('Camping · Testdorf, Österreich')).toBeTruthy();
    expect(screen.getByText('© OpenStreetMap-bijdragers')).toBeTruthy();

    fireEvent.click(pick);
    expect((screen.getByPlaceholderText('Naam van de camping of camperplaats') as HTMLInputElement).value).toBe('Camping Testdal');
    expect(screen.getByText('47.072801, 10.962959')).toBeTruthy();
    const map = screen.getByRole('link', { name: 'Bekijk op kaart' });
    expect(map.getAttribute('href')).toContain('openstreetmap.org/?mlat=47.072801&mlon=10.962959');
    const selects = screen.getAllByRole('combobox') as HTMLSelectElement[];
    expect(selects.some(s => s.value === 'AT')).toBe(true);
    expect(selects.some(s => s.value === 'camping')).toBe(true);
    // Suggestions are gone, the search box is empty again.
    expect(screen.queryByRole('button', { name: /Stellplatz Test/ })).toBeNull();
    expect((search as HTMLInputElement).value).toBe('');
  });

  it('the second stop is biased to the rounded location of the first one', async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole('button', { name: /Bestemming/ }, { timeout: 5000 }));
    fireEvent.change(screen.getByLabelText('Zoek camping of plaats'), { target: { value: 'Camping Testdal' } });
    fireEvent.click(await screen.findByRole('button', { name: /Camping Testdal/ }, { timeout: 5000 }));

    fireEvent.click(screen.getAllByRole('button', { name: /Tussenstop/ }).at(-1)!);
    fireEvent.change(screen.getByLabelText('Zoek camping of plaats'), { target: { value: 'Stellplatz Test' } });
    fireEvent.click(await screen.findByRole('button', { name: /Stellplatz Test/ }, { timeout: 5000 }));
    const url = new URL(fetchMock.mock.calls.at(-1)![0]);
    expect(url.searchParams.get('lat')).toBe('47.07');
    expect(url.searchParams.get('lon')).toBe('10.96');
    expect(screen.getAllByRole('combobox').some(s => (s as HTMLSelectElement).value === 'camperplaats')).toBe(true);
  });

  it('offline: friendly message and manual coordinates still work', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderEditor();
    fireEvent.click(await screen.findByRole('button', { name: /Bestemming/ }, { timeout: 5000 }));
    fireEvent.change(screen.getByLabelText('Zoek camping of plaats'), { target: { value: 'Camping Testdal' } });
    expect(await screen.findByText(/Geen verbinding/, undefined, { timeout: 5000 })).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Plak Google Maps-link of coördinaten'), { target: { value: '47.1, 11.2' } });
    expect(screen.getByText('47.1, 11.2')).toBeTruthy();
  });
});
