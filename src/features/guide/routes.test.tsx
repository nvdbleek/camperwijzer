import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { guideRoutes } from './routes';
import { countryRoutes } from '../countries/routes';

const renderAt = (path: string) =>
  render(<RouterProvider router={createMemoryRouter([...guideRoutes, ...countryRoutes].map(r => ({ ...r, path: '/' + r.path })), { initialEntries: [path] })} />);

describe('guide and country screens', () => {
  afterEach(cleanup);

  it('lists topics by category and filters with search', async () => {
    renderAt('/gids');
    expect(await screen.findByRole('heading', { name: /Basis/ })).toBeTruthy();
    expect(screen.getByText('Elektrisch stoken (Combi E)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Zoeken in de gids'), { target: { value: 'EisEx' } });
    expect(screen.getByText('Gas, DuoControl CS & EisEx')).toBeTruthy();
    expect(screen.queryByText('DuoControl CS en EisEx')).toBeNull();
    expect(screen.queryByText('Hefbed')).toBeNull();
  });

  it('shows a topic with steps and videos, without sources', async () => {
    renderAt('/gids/koelkast-winter');
    expect(await screen.findByRole('heading', { name: 'Koelkast in de winter' })).toBeTruthy();
    expect(screen.queryByText('correctie')).toBeNull();
    expect(screen.queryByText('gecontroleerd')).toBeNull();
    expect(screen.queryByText('Bronnen')).toBeNull();
    const video = screen.getByText('Thetford Fridge Operation and Winter Vent Covers').closest('a');
    expect(video?.getAttribute('href')).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=/);
  });

  it('lists countries and shows Austria with police 133', async () => {
    renderAt('/landen');
    expect(await screen.findByText('Oostenrijk')).toBeTruthy();
    cleanup();
    renderAt('/landen/AT');
    expect(await screen.findByText(/politie 133/)).toBeTruthy();
  });
});
