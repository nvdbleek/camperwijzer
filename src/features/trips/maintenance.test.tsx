import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Trip, Vehicle } from '../../model/types';
import { MaintenanceNote, TripMaintenanceNote } from './maintenance';

const vehicle = {
  id: 'v1', name: 'Camper', maintenance: [
    { key: 'gaskeuring', label: 'Gaskeuring', due: '2026-12-20', intervalMonths: 24 },
    { key: 'apk', label: 'APK', due: '2026-11-30', intervalMonths: 12 },
    { key: 'banden', label: 'Banden', due: '2030-01-01', intervalMonths: 72 },
  ],
} as Vehicle;
const trip = { id: 't1', depart: '2026-12-18T07:00', returnHome: '2026-12-28T18:00', phase: { kind: 'voorbereiding' } } as Trip;

describe('maintenance notes', () => {
  it('one line on the trips list, linking to the vehicle', () => {
    const { container } = render(<MemoryRouter><MaintenanceNote vehicles={[vehicle]} today="2026-12-05" /></MemoryRouter>);
    const link = container.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/camper/v1');
    expect(link.textContent).toContain('APK te laat · Gaskeuring over 15 d');
    expect(link.textContent).not.toContain('Banden');
  });
  it('nothing when all is fine', () => {
    const { container } = render(<MemoryRouter><MaintenanceNote vehicles={[{ ...vehicle, maintenance: [vehicle.maintenance[2]!] }]} today="2026-12-05" /></MemoryRouter>);
    expect(container.textContent).toBe('');
  });
  it('before the trip: what expires before the return', () => {
    const { container } = render(<MemoryRouter><TripMaintenanceNote trip={trip} vehicle={vehicle} today="2026-12-05" /></MemoryRouter>);
    expect(container.textContent).toContain('APK is verlopen. Gaskeuring verloopt tijdens de reis.');
  });
  it('not once the trip is under way', () => {
    const { container } = render(<MemoryRouter><TripMaintenanceNote trip={{ ...trip, phase: { kind: 'onderweg', nextStopId: null } }} vehicle={vehicle} today="2026-12-05" /></MemoryRouter>);
    expect(container.textContent).toBe('');
  });
});
