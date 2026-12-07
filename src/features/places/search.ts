/**
 * Search-as-you-type against Photon, kind to the public server: debounce (≥ 400 ms), minimum 3 characters,
 * a stale request is aborted, answers are cached per query in memory (also across screens).
 */
import { useEffect, useState } from 'react';
import { cacheKey, parsePlaces, photonUrl, type PhotonParams, type PhotonResponse, type Place } from './photon';

export const DEBOUNCE_MS = 450;
export const MIN_CHARS = 3;
const CACHE_MAX = 100;

export type SearchStatus = 'idle' | 'loading' | 'done' | 'empty' | 'offline' | 'error';
export interface SearchState { query: string; status: SearchStatus; results: Place[] }

export interface SearchParams extends PhotonParams {
  /** Trip countries: those results come first (ranking happens here, nothing about them is sent). */
  countries?: string[];
}

/** Raw Photon answers per cache key; shared by all searchers (memory only, small). */
const sharedCache = new Map<string, PhotonResponse>();
export function clearPlaceCache() { sharedCache.clear(); }

function remember(cache: Map<string, PhotonResponse>, key: string, value: PhotonResponse) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, value);
}

export interface SearcherOptions {
  onState(s: SearchState): void;
  fetchFn?: typeof fetch;
  debounceMs?: number;
  minChars?: number;
  cache?: Map<string, PhotonResponse>;
  isOnline?: () => boolean;
}

/** Framework-free core, so debounce / abort / cache are testable with fake timers and a mocked fetch. */
export class PlaceSearcher {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private ctrl: AbortController | null = null;
  private readonly o: Required<Omit<SearcherOptions, 'onState'>> & Pick<SearcherOptions, 'onState'>;

  constructor(opts: SearcherOptions) {
    this.o = {
      fetchFn: (...a) => fetch(...a),
      debounceMs: DEBOUNCE_MS,
      minChars: MIN_CHARS,
      cache: sharedCache,
      isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
      ...opts,
    };
  }

  /** New text in the box. Cancels whatever was pending or in flight. */
  setQuery(text: string, params: SearchParams): void {
    this.cancel();
    const q = text.trim();
    if (q.length < this.o.minChars) { this.o.onState({ query: q, status: 'idle', results: [] }); return; }
    const key = cacheKey(q, params);
    const hit = this.o.cache.get(key);
    if (hit) { this.emit(q, hit, params); return; }
    this.o.onState({ query: q, status: 'loading', results: [] });
    this.timer = setTimeout(() => { this.timer = null; void this.run(q, key, params); }, this.o.debounceMs);
  }

  cancel(): void {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.ctrl?.abort();
    this.ctrl = null;
  }

  private emit(q: string, res: PhotonResponse, params: SearchParams) {
    const results = parsePlaces(res, params.countries);
    this.o.onState({ query: q, status: results.length ? 'done' : 'empty', results });
  }

  private async run(q: string, key: string, params: SearchParams) {
    if (!this.o.isOnline()) { this.o.onState({ query: q, status: 'offline', results: [] }); return; }
    const ctrl = new AbortController();
    this.ctrl = ctrl;
    try {
      // No cookies, no referrer, no custom headers: only the URL (text, language, optional rounded bias).
      const r = await this.o.fetchFn(photonUrl(q, params), { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const json = (await r.json()) as PhotonResponse;
      if (ctrl.signal.aborted) return;
      remember(this.o.cache, key, json);
      this.emit(q, json, params);
    } catch (e) {
      if (ctrl.signal.aborted) return;
      const offline = !this.o.isOnline() || (e instanceof TypeError);
      this.o.onState({ query: q, status: offline ? 'offline' : 'error', results: [] });
    } finally {
      if (this.ctrl === ctrl) this.ctrl = null;
    }
  }
}

/** React wrapper: [state, setQuery, reset]. Pending work is cancelled on unmount. */
export function usePlaceSearch(): [SearchState, (text: string, params: SearchParams) => void, () => void] {
  const [state, setState] = useState<SearchState>({ query: '', status: 'idle', results: [] });
  const [searcher] = useState(() => new PlaceSearcher({ onState: setState }));
  useEffect(() => () => searcher.cancel(), [searcher]);
  return [
    state,
    (text, params) => searcher.setQuery(text, params),
    () => { searcher.cancel(); setState({ query: '', status: 'idle', results: [] }); },
  ];
}
