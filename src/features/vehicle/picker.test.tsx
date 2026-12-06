/** "Kies je camper": a new vehicle starts with the searchable model picker or an empty form. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const saveVehicle = vi.fn(async () => {});
vi.mock('../../app/session', () => ({ useSession: () => ({ groupId: 'g1', user: { uid: 'u1' } }) }));
vi.mock('../../lib/groupOps', () => ({
  useVehicle: () => ({ data: null, loading: false, error: null }),
  useIsAdmin: () => true,
  useIsChild: () => false,
  newVehicleId: () => 'v-new',
  saveVehicle: (...a: unknown[]) => saveVehicle(...(a as [])),
  deleteVehicle: vi.fn(),
}));

const { vehicleRoutes } = await import('./routes');

function renderNew() {
  render(
    <MemoryRouter initialEntries={['/camper/nieuw']}>
      <Routes>{vehicleRoutes.map(r => <Route key={r.path} path={r.path!} element={r.element} />)}</Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => { saveVehicle.mockClear(); });

describe('vehicle model picker', () => {
  it('searches by make and model and prefills the form', async () => {
    renderNew();
    const search = await screen.findByRole('searchbox', { name: 'Zoek merk of model' });
    expect(screen.getByRole('heading', { name: /Carado/ })).toBeTruthy();
    fireEvent.change(search, { target: { value: 'carado t338' } });
    expect(screen.queryByText('I338')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /T338 Edition27/ }));

    expect((await screen.findByRole('textbox', { name: 'Merk' }) as HTMLInputElement).value).toBe('Carado');
    expect((screen.getByRole('textbox', { name: 'Model' }) as HTMLInputElement).value).toBe('T338 Edition27');
    expect((screen.getByRole('textbox', { name: 'Basisvoertuig' }) as HTMLInputElement).value).toBe('Ford Transit');
    expect(await screen.findByText(/modeljaar 2027 volgens fabrikant — controleer je eigen camper/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'carado.com' }).getAttribute('href')).toMatch(/^https:\/\/carado\.com\//);

    fireEvent.click(screen.getByRole('button', { name: /Opslaan/ }));
    await vi.waitFor(() => expect(saveVehicle).toHaveBeenCalled());
    const saved = (saveVehicle.mock.calls[0] as unknown[])[1] as Record<string, unknown>;
    expect(saved).toMatchObject({ id: 'v-new', make: 'Carado', templateId: 'carado-t338-ed27', lengthM: 6.99, freshWaterL: 122, year: 2027 });
  });

  it('"Leeg beginnen" opens an empty form without template', async () => {
    renderNew();
    fireEvent.click(await screen.findByRole('button', { name: /Leeg beginnen/ }));
    expect((await screen.findByRole('textbox', { name: 'Merk' }) as HTMLInputElement).value).toBe('');
    expect(screen.queryByText(/volgens fabrikant/)).toBeNull();
    expect(screen.getByRole('button', { name: /Kies model uit de lijst/ })).toBeTruthy();
  });

  it('shows a hint when nothing matches', async () => {
    renderNew();
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'xyzzy' } });
    expect(screen.getByText(/Geen model gevonden/)).toBeTruthy();
  });
});
