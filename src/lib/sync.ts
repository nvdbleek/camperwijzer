/**
 * Offline support for the UI (DESIGN §8): network state, writes waiting for the server, and helpers so a
 * screen never waits on a server acknowledgement that cannot come.
 *
 * Firestore applies a write to its local cache at once (listeners update immediately) and queues it until
 * the server confirms; `await setDoc(…)` only resolves on that confirmation, so offline it hangs. Screens
 * therefore use:
 * - background(write, onError): fire and forget; the error (e.g. rules rejection after reconnect) is reported.
 * - settle(write, onLateError): for forms with a "Saving…" state: waits for the server for a moment, then
 *   lets the form go on ('queued') while the write keeps waiting in the background.
 * Both count the write as pending (usePendingWrites) until the server answers, for the offline indicator.
 * No Firebase import here: the helpers take the promise the Firestore call returned.
 */
import { useSyncExternalStore } from 'react';

/* ---------------- network ---------------- */

/** Best guess whether the device has a network: navigator.onLine (false = surely offline; true can still be a dead network). */
export function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function subscribeOnline(l: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('online', l);
  window.addEventListener('offline', l);
  return () => { window.removeEventListener('online', l); window.removeEventListener('offline', l); };
}

/** navigator.onLine as React state (re-renders on the online/offline events). */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, isOnline, () => true);
}

/** Thrown by needsNetwork(); its message is meant for the user. */
export class OfflineError extends Error {
  readonly code = 'offline';
  constructor(message: string) { super(message); this.name = 'OfflineError'; }
}

/** True for errors that mean "no connection" (our OfflineError, Firestore/Functions 'unavailable', Auth network errors, fetch). */
export function isNetworkError(e: unknown): boolean {
  if (e instanceof OfflineError) return true;
  const code = String((e as { code?: unknown })?.code ?? '');
  if (/(^|\/)(unavailable|deadline-exceeded|network-request-failed)$/.test(code)) return true;
  if (e instanceof TypeError && /fetch|network|load failed/i.test(e.message)) return true;
  return !isOnline();
}

/* ---------------- pending writes ---------------- */

const asError = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));

let pending = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

/** Counts `p` as a pending write until it settles; returns `p` unchanged. */
export function track<T>(p: Promise<T>): Promise<T> {
  pending++;
  emit();
  const done = () => { pending--; emit(); };
  p.then(done, done);
  return p;
}

export const pendingWrites = () => pending;
function subscribePending(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

/** Number of tracked writes the server has not confirmed yet. */
export function usePendingWrites(): number {
  return useSyncExternalStore(subscribePending, pendingWrites, () => 0);
}

/** Fire and forget: the UI does not wait for the server; a failure (now or after reconnecting) goes to `onError`. */
export function background(write: Promise<unknown>, onError: (e: Error) => void): void {
  track(write).catch((e: unknown) => onError(asError(e)));
}

/** How long a form waits for the server before it treats the write as queued. */
export const SETTLE_MS = 1500;

/**
 * For forms with a busy state: resolves 'synced' when the server confirmed within `ms`, 'queued' right away
 * when offline or when the server is slow (the write stays queued in Firestore's cache and syncs later).
 * Rejects when the write fails within that time (e.g. invalid data, rules); a later failure goes to `onLateError`.
 */
export function settle(write: Promise<unknown>, onLateError: (e: Error) => void, ms = SETTLE_MS): Promise<'synced' | 'queued'> {
  track(write);
  return new Promise((resolve, reject) => {
    let open = true;
    const timer = setTimeout(() => { open = false; resolve('queued'); }, isOnline() ? ms : 0);
    write.then(
      () => { if (open) { open = false; clearTimeout(timer); resolve('synced'); } },
      e => { if (open) { open = false; clearTimeout(timer); reject(e); } else onLateError(asError(e)); },
    );
  });
}

/**
 * Guard for actions that only work online (sign-in, test push, place search…): throws an OfflineError with
 * `message` when the device is offline.
 */
export function needsNetwork(message: string): void {
  if (!isOnline()) throw new OfflineError(message);
}
