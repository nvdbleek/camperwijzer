/** Offline UI: a lazy screen that cannot load shows a retry instead of a white screen; the offline bar. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { lazyScreen } from './lazy';
import { OfflineIndicator, SLOW_SYNC_MS } from './OfflineIndicator';
import { track } from '../lib/sync';

const setOnline = (v: boolean) => {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => v });
  window.dispatchEvent(new Event(v ? 'online' : 'offline'));
};

afterEach(() => { cleanup(); setOnline(true); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('lazyScreen offline', () => {
  it('a chunk that fails offline shows an error with retry; retry loads it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reload = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload } as Location);
    setOnline(false);
    let ok = false;
    const load = vi.fn(async () => {
      if (!ok) throw new TypeError('Failed to fetch dynamically imported module');
      return { Foo: () => <p>Foo geladen</p> };
    });
    const Foo = lazyScreen(load, 'Foo');
    render(<Foo />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText(/staat nog niet op dit toestel en je bent offline/)).toBeTruthy();
    expect(reload).not.toHaveBeenCalled(); // offline a reload cannot help

    // Back online: the text changes, and "Opnieuw proberen" loads the chunk with a fresh lazy component.
    act(() => setOnline(true));
    expect(screen.getByText('Dit scherm kon niet geladen worden.')).toBeTruthy();
    ok = true;
    fireEvent.click(screen.getByRole('button', { name: 'Opnieuw proberen' }));
    expect(await screen.findByText('Foo geladen')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('inline parts show a compact error without the loading page', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    setOnline(false);
    const Part = lazyScreen(async (): Promise<{ Part: () => null }> => { throw new Error('offline'); }, 'Part', { inline: true });
    const { container } = render(<Part />);
    expect(container.textContent).toBe('');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(container.querySelector('.chunk-failed.inline')).toBeTruthy();
    expect(container.querySelector('.page')).toBeNull();
  });
});

describe('OfflineIndicator', () => {
  it('shows while offline and hides when back online', () => {
    render(<OfflineIndicator />);
    expect(screen.queryByRole('status')).toBeNull();
    act(() => setOnline(false));
    expect(screen.getByRole('status').textContent).toContain('Offline — wijzigingen worden later gesynchroniseerd');
    act(() => setOnline(true));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('online: says "synchroniseren" only when writes wait long for the server', async () => {
    vi.useFakeTimers();
    render(<OfflineIndicator />);
    let done!: () => void;
    act(() => { void track(new Promise<void>(r => { done = r; })); });
    expect(screen.queryByRole('status')).toBeNull();
    act(() => { vi.advanceTimersByTime(SLOW_SYNC_MS); });
    expect(screen.getByRole('status').textContent).toContain('Wijzigingen synchroniseren');
    await act(async () => { done(); await Promise.resolve(); await Promise.resolve(); });
    expect(screen.queryByRole('status')).toBeNull();
  });
});
