import { lazy, Suspense, type ComponentType } from 'react';
import { Empty, Page } from './index';
import { useT } from '../i18n';

/** Placeholder while a lazily loaded screen (its JS chunk) is fetched. */
export function Loading() {
  const t = useT();
  return <Page><Empty>{t('common.loading')}</Empty></Page>;
}

const RELOAD_KEY = 'cw.chunk.reload';

/**
 * Loads a chunk. When that fails (typically: a new version was deployed while this tab was open, so the
 * old chunk file is gone), reload the page once to pick up the new version instead of a blank screen.
 */
async function loadChunk<M>(load: () => Promise<M>): Promise<M> {
  try {
    const m = await load();
    try { sessionStorage.removeItem(RELOAD_KEY); } catch { /* private mode */ }
    return m;
  } catch (e) {
    let reloaded = true;
    try { reloaded = sessionStorage.getItem(RELOAD_KEY) === '1'; sessionStorage.setItem(RELOAD_KEY, '1'); } catch { /* private mode */ }
    if (!reloaded && typeof window !== 'undefined') {
      window.location.reload();
      return new Promise<M>(() => {}); // keep showing "Laden…" until the reload happens
    }
    throw e;
  }
}

/**
 * Code-split screen: `lazyScreen(() => import('./Foo'), 'Foo')` gives a component that loads the
 * module on first render and shows "Laden…" meanwhile. Keeps the initial bundle small.
 */
export function lazyScreen<M, K extends keyof M>(load: () => Promise<M>, name: K): M[K] {
  const Lazy = lazy(async () => ({ default: (await loadChunk(load))[name] as ComponentType<object> }));
  const Screen = (props: object) => <Suspense fallback={<Loading />}><Lazy {...props} /></Suspense>;
  Screen.displayName = `Lazy(${String(name)})`;
  return Screen as M[K];
}
