// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DOC_CACHE, getPins, listOffline, offlineKey, offlineSupported, pruneOffline, readOffline, removeOffline, setPin, storeOffline,
  wipeOfflineDocuments,
} from './offline';

/** Minimal Cache Storage (same semantics as the browser for put/match/keys/delete). */
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const abs = (k: RequestInfo | URL) => new URL(typeof k === 'string' ? k : k instanceof URL ? k.href : k.url, 'https://app.test').href;
  return {
    stores,
    async open(name: string) {
      if (!stores.has(name)) stores.set(name, new Map());
      const m = stores.get(name)!;
      return {
        async put(k: RequestInfo, r: Response) { m.set(abs(k), r); },
        async match(k: RequestInfo) { return m.get(abs(k))?.clone(); },
        async keys() { return [...m.keys()].map(u => new Request(u)); },
        async delete(k: RequestInfo) { return m.delete(abs(k)); },
      };
    },
    async delete(name: string) { return stores.delete(name); },
  };
}

let caches: ReturnType<typeof fakeCaches>;
beforeEach(() => {
  caches = fakeCaches();
  vi.stubGlobal('caches', caches);
  const ls = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k),
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

const pdf = () => new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46, 1, 2, 3])], { type: 'application/pdf' });

describe('offline document copies', () => {
  it('stores, reads back (type kept) and lists under a namespaced key', async () => {
    expect(offlineSupported()).toBe(true);
    await storeOffline('g1', 'd1', 'document.pdf', pdf());
    const b = await readOffline('g1', 'd1', 'document.pdf');
    expect(b?.type).toBe('application/pdf');
    expect(new Uint8Array(await b!.arrayBuffer())).toEqual(new Uint8Array([0x25, 0x50, 0x44, 0x46, 1, 2, 3]));
    expect(await listOffline()).toEqual(['/__cw/docs/g1/d1/document.pdf']);
    expect([...caches.stores.keys()]).toEqual([DOC_CACHE]);
    expect(await readOffline('g1', 'other', 'document.pdf')).toBeNull();
  });

  it('removes one document and prunes what is not kept', async () => {
    await storeOffline('g1', 'd1', 'document.pdf', pdf());
    await storeOffline('g1', 'd2', 'document.jpg', new Blob([new Uint8Array([1])], { type: 'image/jpeg' }));
    await storeOffline('g2', 'd3', 'document.png', new Blob([new Uint8Array([2])], { type: 'image/png' }));
    await removeOffline('g1', 'd1');
    expect((await listOffline()).sort()).toEqual(['/__cw/docs/g1/d2/document.jpg', '/__cw/docs/g2/d3/document.png']);
    await pruneOffline(new Set([offlineKey('g1', 'd2', 'document.jpg')]));
    expect(await listOffline()).toEqual(['/__cw/docs/g1/d2/document.jpg']);
  });

  it('remembers the choice per document', () => {
    expect(getPins()).toEqual({});
    setPin('d1', true);
    setPin('d2', false);
    expect(getPins()).toEqual({ d1: true, d2: false });
  });

  it('wipe (logout) removes every copy and every choice', async () => {
    await storeOffline('g1', 'd1', 'document.pdf', pdf());
    setPin('d1', true);
    await wipeOfflineDocuments();
    expect(caches.stores.has(DOC_CACHE)).toBe(false);
    expect(await readOffline('g1', 'd1', 'document.pdf')).toBeNull();
    expect(getPins()).toEqual({});
  });

  it('without Cache Storage: nothing stored, nothing fails', async () => {
    vi.stubGlobal('caches', undefined);
    expect(offlineSupported()).toBe(false);
    await storeOffline('g1', 'd1', 'document.pdf', pdf());
    expect(await readOffline('g1', 'd1', 'document.pdf')).toBeNull();
    await wipeOfflineDocuments();
  });
});
