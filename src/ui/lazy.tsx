import { Component, lazy, Suspense, useState, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import { Empty, Page } from './index';
import { Icon } from './Icon';
import { useT } from '../i18n';
import { isOnline, useOnline } from '../lib/sync';

/** Placeholder while a lazily loaded screen (its JS chunk) is fetched. */
export function Loading() {
  const t = useT();
  return <Page><Empty>{t('common.loading')}</Empty></Page>;
}

const RELOAD_KEY = 'cw.chunk.reload';

/**
 * Loads a chunk. When that fails online (typically: a new version was deployed while this tab was open, so
 * the old chunk file is gone), reload the page once to pick up the new version instead of a blank screen.
 * Offline a reload cannot help (and would lose the screen): the error goes to the ChunkBoundary instead.
 */
async function loadChunk<M>(load: () => Promise<M>): Promise<M> {
  try {
    const m = await load();
    try { sessionStorage.removeItem(RELOAD_KEY); } catch { /* private mode */ }
    return m;
  } catch (e) {
    if (!isOnline()) throw e;
    let reloaded = true;
    try { reloaded = sessionStorage.getItem(RELOAD_KEY) === '1'; sessionStorage.setItem(RELOAD_KEY, '1'); } catch { /* private mode */ }
    if (!reloaded && typeof window !== 'undefined') {
      window.location.reload();
      return new Promise<M>(() => {}); // keep showing "Laden…" until the reload happens
    }
    throw e;
  }
}

/** What a failed chunk shows: offline-aware text and "Opnieuw proberen". */
function ChunkFailed({ onRetry, inline }: { onRetry(): void; inline?: boolean }) {
  const t = useT();
  const online = useOnline();
  const box = (
    <div className={inline ? 'chunk-failed inline' : 'chunk-failed'} role="alert">
      <Icon name="alert" />
      <p>{online ? t('offline.chunkFailed') : t('offline.chunkFailedOffline')}</p>
      <button type="button" className={inline ? 'btn' : 'btn filled'} onClick={onRetry}>{t('common.retry')}</button>
    </div>
  );
  return inline ? box : <Page>{box}</Page>;
}

/**
 * Catches a render error below it (in practice: a lazy chunk that could not be loaded, e.g. offline) and
 * shows a retry instead of a white screen. `onRetry` lets the owner recreate what failed before re-rendering.
 */
export class ChunkBoundary extends Component<{ children: ReactNode; onRetry?: () => void; inline?: boolean }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown, info: ErrorInfo) { console.warn('Scherm laden mislukt', error, info.componentStack); }
  retry = () => { this.props.onRetry?.(); this.setState({ failed: false }); };
  render() { return this.state.failed ? <ChunkFailed onRetry={this.retry} inline={this.props.inline} /> : this.props.children; }
}

/**
 * Code-split screen: `lazyScreen(() => import('./Foo'), 'Foo')` gives a component that loads the
 * module on first render and shows "Laden…" meanwhile. Keeps the initial bundle small.
 * A chunk that fails to load (offline, not cached) shows an error with "Opnieuw proberen"; a retry makes a
 * fresh lazy component, because React.lazy remembers a rejected load.
 * `inline`: a part of a screen instead of a whole screen (no "Laden…" page, a compact error).
 */
export function lazyScreen<M, K extends keyof M>(load: () => Promise<M>, name: K, { inline = false }: { inline?: boolean } = {}): M[K] {
  const make = () => lazy(async () => ({ default: (await loadChunk(load))[name] as ComponentType<object> }));
  let shared = make();
  const Screen = (props: object) => {
    const [Lazy, setLazy] = useState(() => shared);
    const retry = () => { shared = make(); setLazy(() => shared); };
    return <ChunkBoundary onRetry={retry} inline={inline}><Suspense fallback={inline ? null : <Loading />}><Lazy {...props} /></Suspense></ChunkBoundary>;
  };
  Screen.displayName = `Lazy(${String(name)})`;
  return Screen as M[K];
}
