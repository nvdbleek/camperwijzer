/**
 * Offline copies of travel documents on this device ("Offline beschikbaar").
 *
 * - Bytes: Cache Storage, cache `cw-docs-v1`, key /__cw/docs/{group}/{docId}/{fileName}. Works in the browser,
 *   the installed PWA and the Android WebView (secure context). The service worker does not route these keys.
 * - Choice per document: localStorage `cw-docs-offline` ({ docId: true|false }); absent = the default
 *   (model/documents.ts offlineByDefault).
 * - wipeOfflineDocuments() removes both; called on logout and whenever nobody is signed in (app/session.tsx).
 *
 * Never logs contents. No Firebase import (the bytes are fetched by the caller).
 */

export const DOC_CACHE = 'cw-docs-v1';
const PINS_KEY = 'cw-docs-offline';
const PREFIX = '/__cw/docs/';

const enc = encodeURIComponent;
export const offlineKey = (g: string, id: string, name: string) => `${PREFIX}${enc(g)}/${enc(id)}/${enc(name)}`;

export function offlineSupported(): boolean {
  return typeof caches !== 'undefined';
}

/** Path part of a cache key (keys come back as absolute URLs from Cache Storage). */
function keyPath(url: string): string {
  const i = url.indexOf(PREFIX);
  return i < 0 ? url : url.slice(i);
}

export async function storeOffline(g: string, id: string, name: string, blob: Blob): Promise<void> {
  if (!offlineSupported()) return;
  const c = await caches.open(DOC_CACHE);
  await c.put(offlineKey(g, id, name), new Response(blob, {
    headers: { 'Content-Type': blob.type || 'application/octet-stream', 'Content-Length': String(blob.size) },
  }));
}

export async function readOffline(g: string, id: string, name: string): Promise<Blob | null> {
  if (!offlineSupported()) return null;
  try {
    const c = await caches.open(DOC_CACHE);
    const r = await c.match(offlineKey(g, id, name));
    if (!r) return null;
    const b = await r.blob();
    const type = r.headers.get('Content-Type') ?? b.type;
    return b.type === type ? b : new Blob([b], { type });
  } catch { return null; }
}

/** Keys (offlineKey format) of every stored copy. */
export async function listOffline(): Promise<string[]> {
  if (!offlineSupported()) return [];
  try {
    const c = await caches.open(DOC_CACHE);
    return (await c.keys()).map(r => keyPath(typeof r === 'string' ? r : r.url));
  } catch { return []; }
}

/** Removes every stored copy of one document. */
export async function removeOffline(g: string, id: string): Promise<void> {
  if (!offlineSupported()) return;
  const c = await caches.open(DOC_CACHE);
  const prefix = `${PREFIX}${enc(g)}/${enc(id)}/`;
  for (const r of await c.keys()) {
    const url = typeof r === 'string' ? r : r.url;
    if (keyPath(url).startsWith(prefix)) await c.delete(r);
  }
}

/** Removes every stored copy whose key is not in `keep` (other groups, deleted or unpinned documents). */
export async function pruneOffline(keep: Set<string>): Promise<void> {
  if (!offlineSupported()) return;
  const c = await caches.open(DOC_CACHE);
  for (const r of await c.keys()) {
    const url = typeof r === 'string' ? r : r.url;
    if (!keep.has(keyPath(url))) await c.delete(r);
  }
}

/* ---------------- choice per document ---------------- */

export function getPins(): Record<string, boolean> {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(PINS_KEY) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, boolean>) : {};
  } catch { return {}; }
}

export function setPin(id: string, on: boolean): void {
  try { globalThis.localStorage?.setItem(PINS_KEY, JSON.stringify({ ...getPins(), [id]: on })); } catch { /* private mode */ }
}

/** Removes every offline copy and choice from this device (logout). */
export async function wipeOfflineDocuments(): Promise<void> {
  try { globalThis.localStorage?.removeItem(PINS_KEY); } catch { /* private mode */ }
  if (offlineSupported()) {
    try { await caches.delete(DOC_CACHE); } catch { /* nothing stored */ }
  }
}
