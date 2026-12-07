import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Stop, Trip } from '../../model/types';
import { RESTRICTIONS } from '../../data/restrictions';
import { matchRestrictions } from '../../engine';
import { skiTrip, vehicle } from '../../engine/fixtures';
import { RestrictionsCard } from './RestrictionsCard';

afterEach(cleanup);

const stop = (id: string, lat: number, lng: number, arrive: string, depart: string, country: string): Stop => ({
  id, type: 'bestemming', name: `Stop ${id}`, country, arrive, depart, location: { lat, lng },
});

describe('RestrictionsCard', () => {
  it('lists matches with where, closure and official sources', () => {
    const trip: Trip = skiTrip({
      countries: ['BE', 'AT', 'IT'],
      stops: [
        stop('s1', 51.053, 3.722, '2030-01-03T16:00', '2030-01-04T09:00', 'BE'),
        stop('s2', 47.27, 11.39, '2030-01-04T18:00', '2030-01-05T09:00', 'AT'),
        stop('s3', 46.67, 11.16, '2030-01-05T15:00', '2030-01-12T10:00', 'IT'),
      ],
    });
    const matches = matchRestrictions(trip, vehicle, RESTRICTIONS);
    render(<RestrictionsCard trip={trip} matches={matches} />);
    const card = screen.getByRole('region', { name: 'Tunnels, bergpassen en milieuzones bij je route' });
    expect(within(card).getByText('Onderweg letten op')).toBeTruthy();

    const gent = within(card).getByText('Lage-emissiezone Gent').closest('li')!;
    expect(within(gent).getByText('Op je stop Stop s1')).toBeTruthy();
    expect(within(gent).getByRole('link', { name: 'vlaanderen.be' }).getAttribute('href')).toBe('https://www.vlaanderen.be/lage-emissiezones-lez');

    const pass = within(card).getByText('Timmelsjoch Hochalpenstraße').closest('li')!;
    expect(within(pass).getByText('Mogelijk op je route')).toBeTruthy();
    expect(within(pass).getByText('Dicht in deze periode')).toBeTruthy();
    expect(within(card).getByText(/rechte lijn tussen je stops/)).toBeTruthy();
  });

  it('renders nothing without matches', () => {
    const { container } = render(<RestrictionsCard trip={skiTrip()} matches={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
