/**
 * UI translations (small typed t() with interpolation and plurals, no library).
 *
 * - Catalogs are flat objects key → message (src/i18n/messages/*.ts). Dutch is bundled and is the source of
 *   truth: its keys are the `Key` type. The other languages are loaded with a dynamic import (own chunk).
 * - A message is a string with `{name}` placeholders, or plural forms ({ one, other, … }) picked with
 *   Intl.PluralRules on the `count` parameter.
 * - Missing key or language → Dutch.
 * - setLang() loads the catalog and the content overlays (src/data/overlay.ts) first, then switches at once:
 *   every component that uses useI18n()/useT() re-renders, no reload. <html lang> follows.
 */
import { useSyncExternalStore } from 'react';
import { nl } from './messages/nl';
import { DEFAULT_LANG, LOCALES, saveLang, type Lang, type OtherLang } from './lang';
import { loadOverlays } from '../data/overlay';

export * from './lang';

export type Plural = { zero?: string; one?: string; two?: string; few?: string; many?: string; other: string };
export type Msg = string | Plural;
export type Key = keyof typeof nl;
/** A translated catalog: any subset of the Dutch keys (missing ones fall back to Dutch). */
export type Catalog = Partial<Record<Key, Msg>>;
export type Params = Record<string, string | number>;
export type TFunction = (key: Key, params?: Params) => string;

const catalogs: Partial<Record<Lang, Catalog>> = { nl };
const loaders: Record<OtherLang, () => Promise<{ default: Catalog }>> = {
  en: () => import('./messages/en'),
  fr: () => import('./messages/fr'),
  de: () => import('./messages/de'),
  es: () => import('./messages/es'),
};

const rulesCache = new Map<Lang, Intl.PluralRules>();
function pluralRules(lang: Lang): Intl.PluralRules {
  let r = rulesCache.get(lang);
  if (!r) { r = new Intl.PluralRules(LOCALES[lang]); rulesCache.set(lang, r); }
  return r;
}

/** The message for a key in `lang` (Dutch when missing), with the plural form already chosen. */
export function template(lang: Lang, key: Key, count?: unknown): string {
  const own = catalogs[lang]?.[key];
  const msg: Msg | undefined = own ?? (nl as Catalog)[key];
  if (msg === undefined) return key;
  if (typeof msg === 'string') return msg;
  const n = typeof count === 'number' ? count : Number(count) || 0;
  if (n === 0 && msg.zero !== undefined) return msg.zero;
  const form = pluralRules(own !== undefined ? lang : DEFAULT_LANG).select(n) as keyof Plural;
  return msg[form] ?? msg.other;
}

/** Fills `{name}` placeholders; unknown ones stay as they are. */
export function interpolate(s: string, params?: Params): string {
  if (!params || !s.includes('{')) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** Translate in a given language. */
export function translate(lang: Lang, key: Key, params?: Params): string {
  return interpolate(template(lang, key, params?.count), params);
}

/* ---------------- store ---------------- */

export interface I18n {
  lang: Lang;
  /** Intl locale, e.g. "nl-NL". */
  locale: string;
  t: TFunction;
}

function snapshotFor(lang: Lang): I18n {
  return { lang, locale: LOCALES[lang], t: (key, params) => translate(lang, key, params) };
}

let state: I18n = snapshotFor(DEFAULT_LANG);
const listeners = new Set<() => void>();

/** Active language. */
export const getLang = (): Lang => state.lang;
/** Active Intl locale. */
export const getLocale = (): string => state.locale;
/** Translate in the active language (for helpers called during render; components use useT()). */
export const t: TFunction = (key, params) => state.t(key, params);

export function subscribeLang(l: () => void): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

/** Loads the catalog and content overlays of a language (no-op for Dutch or when already loaded). */
export async function loadLang(lang: Lang): Promise<void> {
  if (lang === DEFAULT_LANG) return;
  const jobs: Promise<unknown>[] = [loadOverlays(lang)];
  const other = lang as OtherLang;
  if (!catalogs[other]) jobs.push(loaders[other]().then(m => { catalogs[other] = m.default; }));
  await Promise.all(jobs);
}

/** Tests only: replace a loaded catalog (e.g. one with a missing key). */
export function setCatalogForTest(lang: OtherLang, catalog: Catalog | undefined): void {
  catalogs[lang] = catalog;
}

function apply(lang: Lang) {
  state = snapshotFor(lang);
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  rememberForServiceWorker(lang);
  listeners.forEach(l => l());
}

let request = 0;

/**
 * Switches the language. Loads what is needed first, then all screens update at once. `save: false` for the
 * detected start language (only an explicit choice is remembered on this device).
 */
export async function setLang(lang: Lang, { save = true }: { save?: boolean } = {}): Promise<void> {
  const mine = ++request;
  if (save) saveLang(lang);
  try { await loadLang(lang); } catch (e) { console.warn('Taal laden mislukt', e); retryWhenOnline(lang); }
  if (mine !== request) return;
  apply(lang);
}

/**
 * The catalog/overlays of a language could not be loaded (offline and not cached yet): the app shows Dutch
 * for the missing texts meanwhile; load them once the connection is back and switch again (if still chosen).
 */
function retryWhenOnline(lang: Lang) {
  if (typeof window === 'undefined') return;
  window.addEventListener('online', () => {
    if (state.lang !== lang) return;
    loadLang(lang).then(() => { if (state.lang === lang) apply(lang); }, () => undefined);
  }, { once: true });
}

/** The service worker builds notification buttons itself; it reads the language from here (Cache Storage). */
export const SW_LANG_CACHE = 'cw-meta';
export const SW_LANG_URL = '/__cw/lang';
function rememberForServiceWorker(lang: Lang) {
  try {
    if (typeof caches === 'undefined') return;
    void caches.open(SW_LANG_CACHE).then(c => c.put(SW_LANG_URL, new Response(lang))).catch(() => undefined);
  } catch { /* no Cache Storage */ }
}

/** Language, locale and t() of the active language; re-renders the component when the language changes. */
export function useI18n(): I18n {
  return useSyncExternalStore(subscribeLang, () => state, () => state);
}

/** Shorthand: the t() of the active language (re-renders on a language change). */
export function useT(): TFunction {
  return useI18n().t;
}

export function useLang(): Lang {
  return useI18n().lang;
}
