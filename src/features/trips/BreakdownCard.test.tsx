import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactElement } from 'react';
import type { Trip, Vehicle } from '../../model/types';
import { skiTrip, vehicle } from '../../engine/fixtures';
import { localToUtc } from '../../engine';
import { isUnderway } from './tripUtils';

const data = vi.hoisted(() => ({ trips: [] as Trip[], vehicles: [] as Vehicle[] }));
vi.mock('../../app/session', () => ({ useSession: () => ({ groupId: 'g1' }) }));
vi.mock('./data', () => ({
  useTrips: () => ({ data: data.trips, loading: false, error: null }),
  useVehicles: () => ({ data: data.vehicles, loading: false, error: null }),
}));
vi.mock('../group/onboarding/FamilyNudge', () => ({ TripsFamilyNudge: () => null }));

const { BreakdownCard } = await import('./BreakdownCard');
const { TripsList } = await import('./TripsList');

const withPech: Vehicle = {
  ...vehicle, maintenance: [],
  breakdown: { provider: 'anwb', name: 'ANWB Alarmcentrale', phone: '+31 70 314 14 14', phoneHome: '088 269 28 88', membership: 'TEST-0000' },
};
const ui = (el: ReactElement) => render(<MemoryRouter>{el}</MemoryRouter>);

afterEach(() => { cleanup(); data.trips = []; data.vehicles = []; });

describe('isUnderway', () => {
  const t = skiTrip();
  const at = (ldt: string) => localToUtc(ldt, 'Europe/Amsterdam');
  it('by phase first', () => {
    expect(isUnderway(skiTrip({ phase: { kind: 'onderweg', nextStopId: 's1' } }), 0)).toBe(true);
    expect(isUnderway(skiTrip({ phase: { kind: 'op-stop', stopId: 's2' } }), 0)).toBe(true);
    expect(isUnderway(skiTrip({ phase: { kind: 'thuis' } }), at('2030-01-05T12:00'))).toBe(false);
  });
  it('during preparation: between departure and return', () => {
    expect(isUnderway(t, at('2030-01-05T12:00'))).toBe(true);
    expect(isUnderway(t, at('2030-01-04T06:00'))).toBe(false);
    expect(isUnderway(t, at('2030-01-14T12:00'))).toBe(false);
  });
});

describe('BreakdownCard', () => {
  it('tap to call the breakdown service, home number, membership and 112', () => {
    ui(<BreakdownCard vehicle={withPech} />);
    expect(screen.getByText('Pech onderweg?')).toBeTruthy();
    const call = screen.getByRole('link', { name: /Bel ANWB Alarmcentrale/ });
    expect(call.getAttribute('href')).toBe('tel:+31703141414');
    expect(screen.getByRole('link', { name: '088 269 28 88' }).getAttribute('href')).toBe('tel:0882692888');
    expect(screen.getByText(/In Nederland/)).toBeTruthy();
    expect(screen.getByText('TEST-0000')).toBeTruthy();
    expect(screen.getByRole('link', { name: '112' }).getAttribute('href')).toBe('tel:112');
  });

  it('copies the membership number', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    ui(<BreakdownCard vehicle={withPech} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lidnummer kopiëren' }));
    expect(writeText).toHaveBeenCalledWith('TEST-0000');
    expect(await screen.findByText('Gekopieerd')).toBeTruthy();
  });

  it('without breakdown data: a prompt to the vehicle editor, and still 112', () => {
    ui(<BreakdownCard vehicle={vehicle} />);
    expect(screen.queryByRole('link', { name: /^Bel / })).toBeNull();
    expect(screen.getByRole('link', { name: 'Vul je pechhulpdienst in' }).getAttribute('href')).toBe('/camper/v1');
    expect(screen.getByRole('link', { name: '112' })).toBeTruthy();
    cleanup();
    ui(<BreakdownCard vehicle={null} />);
    expect(screen.getByRole('link', { name: 'Vul je pechhulpdienst in' }).getAttribute('href')).toBe('/camper');
  });
});

describe('Trips start screen', () => {
  it('shows the card for the trip under way, with its vehicle', () => {
    data.trips = [skiTrip({ phase: { kind: 'onderweg', nextStopId: 's1' } })];
    data.vehicles = [withPech];
    ui(<TripsList />);
    expect(screen.getByRole('link', { name: /Bel ANWB Alarmcentrale/ }).getAttribute('href')).toBe('tel:+31703141414');
  });

  it('no card when no trip is under way', () => {
    data.trips = [skiTrip()];
    data.vehicles = [withPech];
    ui(<TripsList />);
    expect(screen.queryByText('Pech onderweg?')).toBeNull();
  });
});
