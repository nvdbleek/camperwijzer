/** "Gedaan" on the vehicle screen saves last done = today and moves the due date. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const saveVehicle = vi.fn(async () => {});
const vehicle = {
  id: 'v1', name: 'Testcamper', make: 'Merk', model: 'Model', year: 2025, massKg: 3500, fuel: 'diesel', gearbox: 'automaat',
  equipment: {},
  maintenance: [
    { key: 'gaskeuring', label: 'Gaskeuring', due: '2026-12-01', intervalMonths: 24 },
    { key: 'apk', label: 'APK', due: '2028-06-01', intervalMonths: 12 },
  ],
};
vi.mock('../../app/session', () => ({ useSession: () => ({ groupId: 'g1', user: { uid: 'u1' } }) }));
vi.mock('../../lib/groupOps', () => ({
  useVehicle: () => ({ data: vehicle, loading: false, error: null }),
  useIsAdmin: () => true,
  useIsChild: () => false,
  newVehicleId: () => 'v-new',
  saveVehicle: (...a: unknown[]) => saveVehicle(...(a as [])),
  deleteVehicle: vi.fn(),
}));

const { vehicleRoutes } = await import('./routes');

beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-05T10:00:00')); });
afterAll(() => { vi.useRealTimers(); });

describe('Onderhoud on the vehicle screen', () => {
  it('shows the status chip and "Gedaan" saves the next due date', async () => {
    render(
      <MemoryRouter initialEntries={['/camper/v1']}>
        <Routes>{vehicleRoutes.map(r => <Route key={r.path} path={r.path!} element={r.element} />)}</Routes>
      </MemoryRouter>,
    );
    const row = await screen.findByRole('group', { name: 'Gaskeuring' });
    expect(within(row).getByText('Te laat')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'APK' })).getByText('Ok')).toBeTruthy();

    fireEvent.click(within(row).getByText('Gedaan'));
    expect(saveVehicle).toHaveBeenCalledTimes(1);
    const saved = (saveVehicle.mock.calls[0] as unknown[])[1] as typeof vehicle;
    expect(saved.maintenance[0]).toMatchObject({ key: 'gaskeuring', lastDone: '2026-12-05', due: '2028-12-05' });
    expect(saved.maintenance[1]).toMatchObject({ key: 'apk', due: '2028-06-01' });
    expect(within(row).getByText('Ok')).toBeTruthy();
    expect(await screen.findByText(/Gaskeuring gedaan/)).toBeTruthy();
  });
});
