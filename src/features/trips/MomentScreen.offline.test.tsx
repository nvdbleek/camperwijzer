/**
 * Offline: ticking a task must show at once and never wait for the server. Firestore's setDoc only resolves
 * when the server confirms, which offline never happens: here setCheck/setClaim return a promise that never
 * settles, and the screen must still update, stay usable and count the write as pending.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import type { ListItem, Trip } from '../../model/types';
import { pendingWrites } from '../../lib/sync';

vi.mock('../../app/session', () => ({
  useSession: () => ({ groupId: 'g1', group: { timezone: 'Europe/Brussels' }, user: { uid: 'u1', displayName: 'Papa' }, me: { name: 'Papa', profiles: [] } }),
}));

const never = () => new Promise<void>(() => {});
const api = vi.hoisted(() => ({ setCheck: vi.fn(), setClaim: vi.fn(), setAssignment: vi.fn(), addCustom: vi.fn(), deleteCustom: vi.fn() }));
vi.mock('./data', () => ({
  ...api,
  useMembers: () => [],
  useProfiles: () => [{ id: 'iedereen', name: 'Iedereen', color: '#888' }],
}));

const trip = { id: 't1', name: 'Sölden', stops: [], assignments: {}, countries: [], phase: { kind: 'thuis' } } as unknown as Trip;
const item = (key: string, text: string): ListItem => ({
  checkId: `thuis:${key}`, own: false, mandatoryPair: false, assignee: { type: 'profile', id: 'iedereen' },
  item: { key, text, moment: 'thuis', profile: 'iedereen' } as unknown as ListItem['item'],
});
const list = [item('water', 'Water aftappen'), item('gas', 'Gaskraan dicht')];
vi.mock('./useTripModel', () => ({
  useTripModel: () => ({
    trip, loading: false, error: null, input: { trip }, sched: [], checkMap: {}, weather: null, listFor: () => list,
  }),
}));

const { tripRoutes } = await import('./routes');
const renderAt = (path: string) =>
  render(<RouterProvider router={createMemoryRouter(tripRoutes.filter(r => r.path).map(r => ({ ...r, path: '/' + r.path })), { initialEntries: [path] })} />);

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('MomentScreen offline', () => {
  it('ticks and unticks at once while the server never confirms', async () => {
    api.setCheck.mockImplementation(never);
    api.setClaim.mockImplementation(never);
    const before = pendingWrites();
    renderAt('/trips/t1/thuis');
    const box = await screen.findByRole('checkbox', { name: 'Water aftappen' });
    expect(box.getAttribute('aria-checked')).toBe('false');

    fireEvent.click(box);
    expect(box.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('1/2 klaar')).toBeTruthy();
    expect(api.setCheck).toHaveBeenCalledWith('g1', 't1', 'thuis:water', true, { uid: 'u1', name: 'Papa' });
    expect(pendingWrites()).toBe(before + 1);

    // Still usable: untick and tick the other one, each again without waiting.
    fireEvent.click(box);
    expect(box.getAttribute('aria-checked')).toBe('false');
    const gas = screen.getByRole('checkbox', { name: 'Gaskraan dicht' });
    fireEvent.click(gas);
    expect(gas.getAttribute('aria-checked')).toBe('true');
    expect(api.setCheck).toHaveBeenCalledTimes(3);

    fireEvent.click(screen.getAllByRole('button', { name: /Ik doe het/ })[0]!);
    expect(api.setClaim).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Jij doet het/ })).toBeTruthy();
  });

  it('a rejected write rolls the tick back', async () => {
    let fail!: (e: Error) => void;
    api.setCheck.mockImplementation(() => new Promise<void>((_, r) => { fail = r; }));
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    renderAt('/trips/t1/thuis');
    const box = await screen.findByRole('checkbox', { name: 'Water aftappen' });
    fireEvent.click(box);
    expect(box.getAttribute('aria-checked')).toBe('true');
    await act(async () => { fail(new Error('permission-denied')); });
    expect(box.getAttribute('aria-checked')).toBe('false');
    expect(alert).toHaveBeenCalled();
  });
});
