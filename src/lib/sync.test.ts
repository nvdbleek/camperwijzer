import { afterEach, describe, expect, it, vi } from 'vitest';
import { background, isNetworkError, isOnline, needsNetwork, OfflineError, pendingWrites, settle, track } from './sync';

const setOnline = (v: boolean) => Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => v });
const never = () => new Promise<void>(() => {});
const flush = () => new Promise(r => setTimeout(r, 0));

afterEach(() => { setOnline(true); vi.useRealTimers(); });

describe('sync helpers', () => {
  it('track counts a write as pending until it settles', async () => {
    const before = pendingWrites();
    let done!: () => void;
    const p = track(new Promise<void>(r => { done = r; }));
    expect(pendingWrites()).toBe(before + 1);
    done();
    await p;
    await flush();
    expect(pendingWrites()).toBe(before);
  });

  it('settle: offline a never-confirmed write is "queued" right away', async () => {
    setOnline(false);
    await expect(settle(never(), () => {})).resolves.toBe('queued');
  });

  it('settle: online it waits briefly, then lets the form go on', async () => {
    vi.useFakeTimers();
    const r = settle(never(), () => {}, 1500);
    await vi.advanceTimersByTimeAsync(1499);
    let state = 'open';
    void r.then(v => { state = v; });
    await vi.advanceTimersByTimeAsync(1);
    expect(state).toBe('queued');
  });

  it('settle: a quick confirmation is "synced", a quick failure rejects, a late failure goes to onLateError', async () => {
    await expect(settle(Promise.resolve(), () => {})).resolves.toBe('synced');
    await expect(settle(Promise.reject(new Error('bad')), () => {})).rejects.toThrow('bad');

    setOnline(false);
    let fail!: (e: Error) => void;
    const late = vi.fn();
    await expect(settle(new Promise((_, r) => { fail = r; }), late)).resolves.toBe('queued');
    fail(new Error('permission-denied'));
    await flush();
    expect(late).toHaveBeenCalledWith(expect.objectContaining({ message: 'permission-denied' }));
  });

  it('background reports a failure and never throws', async () => {
    const onError = vi.fn();
    background(Promise.reject(new Error('nope')), onError);
    await flush();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'nope' }));
  });

  it('network state and errors', () => {
    expect(isOnline()).toBe(true);
    expect(() => needsNetwork('x')).not.toThrow();
    expect(isNetworkError({ code: 'unavailable' })).toBe(true);
    expect(isNetworkError({ code: 'auth/network-request-failed' })).toBe(true);
    expect(isNetworkError({ code: 'functions/deadline-exceeded' })).toBe(true);
    expect(isNetworkError({ code: 'permission-denied' })).toBe(false);
    setOnline(false);
    expect(isOnline()).toBe(false);
    expect(() => needsNetwork('Geen netwerk')).toThrow(OfflineError);
    expect(isNetworkError(new Error('anything'))).toBe(true);
  });
});
