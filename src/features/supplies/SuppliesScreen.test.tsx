import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import type { Trip } from '../../model/types';
import { skiTrip } from '../../engine/fixtures';
import { resetSuppliesCache } from './overpass';

vi.mock('../../app/session', () => ({ useSession: () => ({ groupId: 'g1', user: { uid: 'u1' } }) }));
const trips = vi.hoisted(() => ({ value: [] as Trip[] }));
vi.mock('../trips/data', () => ({ useTrips: () => ({ data: trips.value, loading: false, error: null }) }));
vi.mock('../../native', () => ({ isNative: () => false, openAppSettings: vi.fn() }));

const { suppliesRoutes } = await import('./routes');

const trip = (): Trip => {
  const t = skiTrip({ phase: { kind: 'op-stop', stopId: 's2' } });
  return {
    ...t,
    stops: t.stops.map((s, i) => (i === 0 ? { ...s, name: 'Tussenstop A', location: { lat: 48.12345, lng: 9.87654 } } : { ...s, name: 'Camping B', location: { lat: 46.96789, lng: 11.00712 } })),
  };
};

const OSM = {
  elements: [
    { type: 'node', id: 1, lat: 46.99, lon: 11.0, tags: { amenity: 'fuel', 'fuel:lpg': 'yes', name: 'Ver weg' } },
    { type: 'node', id: 2, lat: 46.968, lon: 11.008, tags: { amenity: 'sanitary_dump_station', fee: 'no' } },
    { type: 'node', id: 3, lat: 46.975, lon: 11.0, tags: { shop: 'supermarket', name: 'Spar', opening_hours: 'Mo-Sa 08:00-19:00' } },
  ],
};

const fetchMock = vi.fn();
const renderAt = (path: string) =>
  render(<RouterProvider router={createMemoryRouter(suppliesRoutes.map(r => ({ ...r, path: '/' + r.path })), { initialEntries: [path] })} />);

beforeEach(() => {
  resetSuppliesCache();
  trips.value = [trip()];
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response(JSON.stringify(OSM), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('SuppliesScreen', () => {
  it('does nothing until a place is picked; picking a stop lists results by distance', async () => {
    renderAt('/voorzieningen?trip=t1');
    expect(await screen.findByText('Kies je locatie of een stop om te zoeken.', {}, { timeout: 8000 })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText('© OpenStreetMap-bijdragers')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Camping B' }));
    expect(await screen.findByText('3 resultaten rond Camping B', {}, { timeout: 8000 })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = (fetchMock.mock.calls[0][1] as RequestInit).body as URLSearchParams;
    expect(body.get('data')).toContain('around:15000,46.97,11.01');

    const items = screen.getAllByRole('listitem');
    expect(items.map(li => li.querySelector('.sup-name')?.textContent)).toEqual(['Lozingspunt', 'Spar', 'Ver weg']);
    expect(within(items[0]).getByText('Gratis')).toBeTruthy();
    expect(within(items[1]).getByText('Open: Mo-Sa 08:00-19:00')).toBeTruthy();
    expect(within(items[2]).getByText('LPG')).toBeTruthy();
    expect(within(items[0]).getByRole('link', { name: /Navigeren/ }).getAttribute('href')).toBe('https://www.google.com/maps/dir/?api=1&destination=46.968,11.008');
    expect(within(items[0]).getByRole('link', { name: 'Bekijk op kaart' }).getAttribute('href')).toBe('https://www.openstreetmap.org/node/2');
    // LPG found: the adapter hint links to the guide.
    expect(screen.getByRole('link', { name: 'Gas in het buitenland' })).toBeTruthy();
  });

  it('a stop + category in the link searches right away; changing the radius searches again', async () => {
    renderAt('/voorzieningen?trip=t1&stop=s2&cat=lpg');
    expect(await screen.findByText('1 resultaat rond Camping B', {}, { timeout: 8000 })).toBeTruthy();
    const q = ((fetchMock.mock.calls[0][1] as RequestInit).body as URLSearchParams).get('data')!;
    expect(q).toContain('fuel:lpg');
    expect(q).not.toContain('supermarket');
    fireEvent.click(screen.getByRole('button', { name: '30 km' }));
    await screen.findByText('1 resultaat rond Camping B', {}, { timeout: 8000 });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(((fetchMock.mock.calls[1][1] as RequestInit).body as URLSearchParams).get('data')).toContain('around:30000,');
  });

  it('"Mijn locatie" asks the device only on tap and sends the rounded point', async () => {
    const getCurrentPosition = vi.fn((ok: PositionCallback) => ok({ coords: { latitude: 47.26543, longitude: 11.39321 } } as GeolocationPosition));
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    renderAt('/voorzieningen');
    await screen.findByText('Kies je locatie of een stop om te zoeken.', {}, { timeout: 8000 });
    expect(getCurrentPosition).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Mijn locatie/ }));
    expect(await screen.findByText(/resultaten? rond je locatie|Niets gevonden/, {}, { timeout: 8000 })).toBeTruthy();
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(((fetchMock.mock.calls[0][1] as RequestInit).body as URLSearchParams).get('data')).toContain('47.27,11.39');
  });

  it('location refused: friendly note, no request', async () => {
    const getCurrentPosition = vi.fn((_ok: PositionCallback, err: PositionErrorCallback) => err({ code: 1 } as GeolocationPositionError));
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    renderAt('/voorzieningen');
    fireEvent.click(await screen.findByRole('button', { name: /Mijn locatie/ }, { timeout: 8000 }));
    expect(await screen.findByText(/Geen toestemming voor je locatie/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('server busy (429): friendly message with the wait time', async () => {
    fetchMock.mockImplementation(async () => new Response('', { status: 429 }));
    renderAt('/voorzieningen?trip=t1&stop=s1');
    expect(await screen.findByText(/De kaartserver is even druk. Probeer het over 1 minuut opnieuw./, {}, { timeout: 8000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Opnieuw proberen' })).toHaveProperty('disabled', true);
  });
});
