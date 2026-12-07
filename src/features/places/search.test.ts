import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaceSearcher, type SearchState } from './search';
import type { PhotonResponse } from './photon';

const answer = (name: string): PhotonResponse => ({
  features: [{ geometry: { coordinates: [11, 47] }, properties: { osm_type: 'N', osm_id: 1, name, countrycode: 'AT' } }],
});
const ok = (body: PhotonResponse) => ({ ok: true, status: 200, json: async () => body }) as Response;

function setup(opts: { online?: boolean } = {}) {
  const states: SearchState[] = [];
  const fetchFn = vi.fn<typeof fetch>();
  const cache = new Map<string, PhotonResponse>();
  const s = new PlaceSearcher({ onState: st => states.push(st), fetchFn, cache, debounceMs: 400, isOnline: () => opts.online ?? true });
  const last = () => states[states.length - 1];
  return { s, fetchFn, cache, states, last };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('PlaceSearcher', () => {
  it('waits for 3 characters and debounces typing into one request', async () => {
    const { s, fetchFn, last } = setup();
    fetchFn.mockResolvedValue(ok(answer('Testcamping')));
    s.setQuery('Te', { lang: 'nl' });
    expect(last().status).toBe('idle');
    s.setQuery('Tes', { lang: 'nl' });
    s.setQuery('Test', { lang: 'nl' });
    s.setQuery('Testc', { lang: 'nl' });
    expect(last().status).toBe('loading');
    await vi.advanceTimersByTimeAsync(399);
    expect(fetchFn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0];
    expect(new URL(String(url)).searchParams.get('q')).toBe('Testc');
    expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(init?.headers).toBeUndefined();
    expect(last()).toMatchObject({ status: 'done', query: 'Testc' });
    expect(last().results[0].name).toBe('Testcamping');
  });

  it('aborts a request that is still running when the text changes, and ignores its answer', async () => {
    const { s, fetchFn, last } = setup();
    let firstSignal: AbortSignal | undefined;
    let resolveFirst: (r: Response) => void = () => {};
    fetchFn.mockImplementationOnce((_u, init) => { firstSignal = init?.signal ?? undefined; return new Promise<Response>(r => { resolveFirst = r; }); });
    fetchFn.mockResolvedValueOnce(ok(answer('Nieuw')));
    s.setQuery('Oude zoekterm', { lang: 'nl' });
    await vi.advanceTimersByTimeAsync(400);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    s.setQuery('Nieuwe zoekterm', { lang: 'nl' });
    expect(firstSignal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(400);
    resolveFirst(ok(answer('Oud')));
    await vi.advanceTimersByTimeAsync(0);
    expect(last().results.map(r => r.name)).toEqual(['Nieuw']);
  });

  it('answers a repeated query from the cache without a request', async () => {
    const { s, fetchFn, cache, last } = setup();
    fetchFn.mockResolvedValue(ok(answer('Testcamping')));
    s.setQuery('Testcamping', { lang: 'nl' });
    await vi.advanceTimersByTimeAsync(400);
    expect(cache.size).toBe(1);
    s.setQuery('Tes', { lang: 'nl' });
    s.setQuery(' testcamping ', { lang: 'nl' });
    expect(last().status).toBe('done');
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('reports offline, server errors and empty answers', async () => {
    const off = setup({ online: false });
    off.s.setQuery('Testdorf', { lang: 'nl' });
    await vi.advanceTimersByTimeAsync(400);
    expect(off.fetchFn).not.toHaveBeenCalled();
    expect(off.last().status).toBe('offline');

    const net = setup();
    net.fetchFn.mockRejectedValue(new TypeError('Failed to fetch'));
    net.s.setQuery('Testdorf', { lang: 'nl' });
    await vi.advanceTimersByTimeAsync(400);
    expect(net.last().status).toBe('offline');

    const http = setup();
    http.fetchFn.mockResolvedValue({ ok: false, status: 429, json: async () => ({}) } as Response);
    http.s.setQuery('Testdorf', { lang: 'nl' });
    await vi.advanceTimersByTimeAsync(400);
    expect(http.last().status).toBe('error');
    expect(http.cache.size).toBe(0);

    const none = setup();
    none.fetchFn.mockResolvedValue(ok({ features: [] }));
    none.s.setQuery('Xyzxyz', { lang: 'nl' });
    await vi.advanceTimersByTimeAsync(400);
    expect(none.last().status).toBe('empty');
  });

  it('cancel() stops a pending search', async () => {
    const { s, fetchFn } = setup();
    s.setQuery('Testdorf', { lang: 'nl' });
    s.cancel();
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
