import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useSyncExternalStore } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import type { ShoppingItem } from '../../model/shopping';

const role = vi.hoisted(() => ({ value: 'lid' }));
vi.mock('../../app/session', () => ({
  useSession: () => ({ groupId: 'g1', user: { uid: 'u1', displayName: 'Papa' }, me: { name: 'Papa', role: role.value } }),
}));
vi.mock('./data', () => ({ useTrip: () => ({ data: null, loading: false, error: null }) }));

/* In-memory stand-in for the Firestore collection, so writes show up live like the local cache does. */
const store = vi.hoisted(() => {
  let items: ShoppingItem[] = [];
  const subs = new Set<() => void>();
  return {
    get: () => items,
    set(next: ShoppingItem[]) { items = next; subs.forEach(f => f()); },
    sub(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
  };
});
const api = vi.hoisted(() => ({
  addShopping: vi.fn(),
  setShoppingDone: vi.fn(),
  setShoppingClaim: vi.fn(),
  editShopping: vi.fn(async () => {}),
  deleteShopping: vi.fn(async () => {}),
  clearShopping: vi.fn(async () => {}),
}));
vi.mock('./shoppingData', () => ({
  ...api,
  useShopping: () => ({ data: useSyncExternalStore(store.sub, store.get), loading: false, error: null }),
}));

const { tripRoutes } = await import('./routes');

const renderAt = (path: string) =>
  render(<RouterProvider router={createMemoryRouter(tripRoutes.filter(r => r.path).map(r => ({ ...r, path: '/' + r.path })), { initialEntries: [path] })} />);

let n = 0;
beforeEach(() => {
  store.set([]);
  api.addShopping.mockImplementation((_g: string, _t: string, v: Partial<ShoppingItem>, by: { uid: string }) => {
    const id = `i${++n}`;
    store.set([...store.get(), { id, done: false, createdBy: by.uid, created: n, ...v } as ShoppingItem]);
    return { id, written: Promise.resolve() };
  });
  api.setShoppingDone.mockImplementation(async (_g: string, _t: string, id: string, done: boolean, by: { uid: string; name: string }) => {
    store.set(store.get().map(i => (i.id === id ? { ...i, done, by: done ? by.uid : null, byName: done ? by.name : null, at: done ? 1 : null } : i)));
  });
  api.setShoppingClaim.mockImplementation(async (_g: string, _t: string, id: string, by: { uid: string; name: string } | null) => {
    store.set(store.get().map(i => (i.id === id ? { ...i, claimedBy: by?.uid ?? null, claimedName: by?.name ?? null } : i)));
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); role.value = 'lid'; });

describe('ShoppingScreen', () => {
  it('adds with enter (parsing "2x melk"), keeps focus and groups by category', async () => {
    renderAt('/trips/t1/boodschappen');
    const input = await screen.findByLabelText('Wat moet er nog gekocht worden?');
    expect(screen.getByText(/Nog niets op de lijst/)).toBeTruthy();

    fireEvent.change(input, { target: { value: '2x melk' } });
    fireEvent.submit(input.closest('form')!);
    expect(api.addShopping).toHaveBeenCalledWith('g1', 't1', { text: 'melk', qty: '2', category: 'boodschappen' }, { uid: 'u1', name: 'Papa' });
    expect((input as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(input);

    fireEvent.click(screen.getByRole('button', { name: 'Drogist' }));
    fireEvent.change(input, { target: { value: 'zonnebrand' } });
    fireEvent.submit(input.closest('form')!);

    const boodschappen = screen.getByRole('list', { name: 'Boodschappen' });
    expect(within(boodschappen).getByText('2×')).toBeTruthy();
    expect(within(boodschappen).getByText(/melk/)).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Drogist' })).getByText('zonnebrand')).toBeTruthy();
  });

  it('ticks an item (moves to "Afgevinkt") and claims with "Ik koop het"', async () => {
    store.set([{ id: 'a', text: 'brood', done: false, createdBy: 'u2', created: 1 }]);
    renderAt('/trips/t1/boodschappen');
    fireEvent.click(await screen.findByRole('button', { name: 'Ik koop het' }));
    expect(api.setShoppingClaim).toHaveBeenCalledWith('g1', 't1', 'a', { uid: 'u1', name: 'Papa' });
    expect(screen.getByRole('button', { name: 'Jij koopt het' })).toBeTruthy();

    fireEvent.click(screen.getByRole('checkbox', { name: 'brood' }));
    expect(api.setShoppingDone).toHaveBeenCalledWith('g1', 't1', 'a', true, { uid: 'u1', name: 'Papa' });
    expect(screen.getByText('Afgevinkt (1)')).toBeTruthy();
    expect(screen.getByText('Gekocht door Papa')).toBeTruthy();
    expect(screen.getByText('Alles is gekocht.')).toBeTruthy();
  });

  it('shows who claimed it; kids get no menu on others\' items and cannot clear', async () => {
    role.value = 'kind';
    store.set([
      { id: 'a', text: 'brood', done: false, createdBy: 'u2', created: 1, claimedBy: 'u2', claimedName: 'Mama' },
      { id: 'b', text: 'chips', done: false, createdBy: 'u1', created: 2 },
      { id: 'c', text: 'kaas', done: true, createdBy: 'u2', created: 3, by: 'u2', byName: 'Mama', at: 5 },
    ]);
    renderAt('/trips/t1/boodschappen');
    expect(await screen.findByText(/Mama koopt het/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Opties voor brood' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Opties voor chips' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Afgevinkte wissen/ })).toBeNull();
  });

  it('adults clear ticked items after confirming', async () => {
    store.set([{ id: 'c', text: 'kaas', done: true, createdBy: 'u2', created: 3, by: 'u2', byName: 'Mama', at: 5 }]);
    renderAt('/trips/t1/boodschappen');
    fireEvent.click(await screen.findByRole('button', { name: /Afgevinkte wissen/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Wissen' }));
    expect(api.clearShopping).toHaveBeenCalledWith('g1', 't1', ['c']);
  });
});
