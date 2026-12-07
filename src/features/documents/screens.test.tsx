import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useSyncExternalStore } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import type { TravelDoc } from '../../model/documents';
import { isoDate } from '../../model/maintenance';

const role = vi.hoisted(() => ({ value: 'lid' }));
vi.mock('../../app/session', () => ({
  useSession: () => ({ groupId: 'g1', user: { uid: 'u1', displayName: 'Papa' }, me: { name: 'Papa', role: role.value } }),
}));
vi.mock('../trips/data', () => ({
  useTrips: () => ({ data: [{ id: 't1', name: 'Wintertrip', returnHome: '2099-01-02T18:00', vehicleId: 'v1' }], loading: false, error: null }),
  useVehicles: () => ({ data: [{ id: 'v1', name: 'Onze camper' }], loading: false, error: null }),
}));

/* In-memory stand-in for the documents collection. */
const store = vi.hoisted(() => {
  let items: TravelDoc[] = [];
  const subs = new Set<() => void>();
  return {
    get: () => items,
    set(next: TravelDoc[]) { items = next; subs.forEach(f => f()); },
    sub(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
  };
});
const hooks = vi.hoisted(() => ({ adult: [] as boolean[] }));
vi.mock('./hooks', () => ({
  useDocuments: (_g: string, adult: boolean) => {
    hooks.adult.push(adult);
    return { data: useSyncExternalStore(store.sub, store.get), loading: false, error: null };
  },
  useOfflineDocs: () => ({ supported: true, wanted: () => true, stored: (d: TravelDoc) => d.id === 'd1', setWanted: vi.fn(), refresh: vi.fn() }),
}));
const api = vi.hoisted(() => ({
  newDocId: vi.fn(() => 'new1'),
  createNoteDocument: vi.fn(),
  createFileDocument: vi.fn(async () => {}),
  updateDocument: vi.fn(async () => {}),
  deleteDocument: vi.fn(async () => {}),
  fetchDocumentBytes: vi.fn(),
}));
vi.mock('./data', () => api);

const { documentRoutes } = await import('./routes');

const renderAt = (path: string) => {
  const router = createMemoryRouter(documentRoutes.map(r => ({ ...r, path: '/' + r.path })), { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
};

const day = (offset: number) => isoDate(new Date(Date.now() + offset * 86_400_000));
const doc = (x: Partial<TravelDoc>): TravelDoc => ({ id: 'x', title: 'T', type: 'overig', createdBy: 'u1', created: 1, by: 'u1', at: 1, ...x });

beforeEach(() => {
  store.set([]);
  hooks.adult = [];
  api.createNoteDocument.mockImplementation(async (_g: string, id: string, draft: Partial<TravelDoc>, uid: string) => {
    store.set([...store.get(), doc({ id, ...draft, createdBy: uid })]);
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); role.value = 'lid'; });

describe('Documenten', () => {
  it('lists the documents with expiry and offline badges, and warns against passports', async () => {
    store.set([
      doc({ id: 'd1', title: 'Groene kaart', type: 'verzekering', expires: day(-1), file: { name: 'document.pdf', type: 'application/pdf', size: 100 } }),
      doc({ id: 'd2', title: 'Vignet Oostenrijk', type: 'vignet', expires: day(10) }),
      doc({ id: 'd3', title: 'Campingbevestiging', type: 'camping', tripId: 't1', expires: day(200) }),
    ]);
    renderAt('/documenten');
    const list = await screen.findByRole('list', { name: 'Documenten' });
    const row = (title: string) => within(list).getByText(title).closest('a')!;
    expect(within(row('Groene kaart')).getByText('Verlopen')).toBeTruthy();
    expect(within(row('Groene kaart')).getByText('Offline')).toBeTruthy();
    expect(within(row('Vignet Oostenrijk')).getByText('Verloopt binnenkort')).toBeTruthy();
    expect(within(row('Campingbevestiging')).queryByText(/Verl/)).toBeNull();
    expect(within(row('Campingbevestiging')).getByText(/Wintertrip/)).toBeTruthy();
    expect(screen.getByRole('note').textContent).toMatch(/paspoort/);
    expect(hooks.adult.every(Boolean)).toBe(true);
  });

  it('adds a note-only document linked to the trip, without logging its contents', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map(k => vi.spyOn(console, k));
    const router = renderAt('/documenten/nieuw?trip=t1');
    const title = await screen.findByLabelText('Titel');
    expect((screen.getByLabelText('Trip') as HTMLSelectElement).value).toBe('t1');
    // No title: not saved.
    fireEvent.submit(title.closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe('Geef het document een titel.');
    expect(api.createNoteDocument).not.toHaveBeenCalled();

    fireEvent.change(title, { target: { value: 'Campingbevestiging' } });
    fireEvent.change(screen.getByLabelText('Soort'), { target: { value: 'camping' } });
    fireEvent.change(screen.getByLabelText('Notitie'), { target: { value: 'Reserveringsnummer GEHEIM-123' } });
    fireEvent.change(screen.getByLabelText('Geldig tot'), { target: { value: '2099-01-02' } });
    fireEvent.submit(title.closest('form')!);

    await waitFor(() => expect(router.state.location.pathname).toBe('/documenten/new1'));
    expect(api.createNoteDocument).toHaveBeenCalledWith('g1', 'new1', expect.objectContaining({
      title: 'Campingbevestiging', type: 'camping', tripId: 't1', note: 'Reserveringsnummer GEHEIM-123', expires: '2099-01-02',
    }), 'u1');
    expect(api.createFileDocument).not.toHaveBeenCalled();
    expect(await screen.findByText('Reserveringsnummer GEHEIM-123')).toBeTruthy();
    expect(screen.getByText('Alleen een notitie, geen bestand.')).toBeTruthy();

    const logged = logs.flatMap(s => s.mock.calls).map(c => JSON.stringify(c)).join('\n');
    expect(logged).not.toMatch(/GEHEIM|Campingbevestiging/);
    logs.forEach(s => s.mockRestore());
  });

  it('refuses a file over 10 MB or of another type', async () => {
    renderAt('/documenten/nieuw');
    await screen.findByLabelText('Titel');
    const input = screen.getByTestId('doc-file');
    const big = new File(['x'], 'scan.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });
    fireEvent.change(input, { target: { files: [big] } });
    expect(screen.getByRole('alert').textContent).toBe('Het bestand is groter dan 10 MB.');
    fireEvent.change(input, { target: { files: [new File(['<p>'], 'x.html', { type: 'text/html' })] } });
    expect(screen.getByRole('alert').textContent).toBe('Alleen PDF, JPG of PNG.');
    fireEvent.change(input, { target: { files: [new File(['%PDF'], 'polis.pdf', { type: 'application/pdf' })] } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(/polis\.pdf/)).toBeTruthy();
  });

  it('kids see no documents (no listener either)', async () => {
    role.value = 'kind';
    store.set([doc({ id: 'd1', title: 'Groene kaart' })]);
    renderAt('/documenten');
    expect(await screen.findByText('Documenten zijn alleen zichtbaar voor de volwassenen van het gezin.')).toBeTruthy();
    expect(screen.queryByText('Groene kaart')).toBeNull();
    expect(hooks.adult.some(Boolean)).toBe(false);
  });
});
