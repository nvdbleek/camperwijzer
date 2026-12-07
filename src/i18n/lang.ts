/**
 * Languages of the app. Dutch is the default and the source of truth; the other catalogs and content
 * overlays are loaded on demand. Pure (no React/Firebase).
 */
export type Lang = 'nl' | 'en' | 'fr' | 'de' | 'es';
/** Languages other than the Dutch source (translations, server-side `tr` fields). */
export type OtherLang = Exclude<Lang, 'nl'>;

export const LANGS: Lang[] = ['nl', 'en', 'fr', 'de', 'es'];
export const DEFAULT_LANG: Lang = 'nl';

/** Intl locale per language (dates, numbers, sorting). */
export const LOCALES: Record<Lang, string> = { nl: 'nl-NL', en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };

/** Name of each language in that language (the picker shows these). */
export const LANG_NAMES: Record<Lang, string> = { nl: 'Nederlands', en: 'English', fr: 'Français', de: 'Deutsch', es: 'Español' };

/** localStorage key of an explicit choice. */
export const LANG_KEY = 'cw.lang';

export function isLang(x: unknown): x is Lang {
  return typeof x === 'string' && (LANGS as string[]).includes(x);
}

/** First supported language in a list of BCP 47 tags ("de-AT" → "de"), or null. */
export function matchLang(tags: readonly (string | null | undefined)[]): Lang | null {
  for (const tag of tags) {
    const base = (tag ?? '').toLowerCase().split(/[-_]/)[0];
    if (isLang(base)) return base;
  }
  return null;
}

/** The language explicitly chosen on this device, or null. */
export function savedLang(): Lang | null {
  try {
    const v = globalThis.localStorage?.getItem(LANG_KEY);
    return isLang(v) ? v : null;
  } catch { return null; }
}

export function saveLang(lang: Lang): void {
  try { globalThis.localStorage?.setItem(LANG_KEY, lang); } catch { /* private mode */ }
}

/**
 * Start language: the saved choice, else the device/browser language (navigator.languages; the Capacitor
 * WebView reports the phone's language), else Dutch.
 */
export function detectLang(nav: Pick<Navigator, 'languages' | 'language'> | undefined = globalThis.navigator): Lang {
  return savedLang() ?? matchLang([...(nav?.languages ?? []), nav?.language]) ?? DEFAULT_LANG;
}
