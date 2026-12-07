/**
 * Translated content overlays (src/data/i18n/<lang>/{items,topics,countries,restrictions}.json).
 *
 * An overlay only holds the human-readable strings of the Dutch source, keyed the same way:
 * - items.json     { [itemKey]: { text?, detail?, … } }
 * - topics.json    { [topicId]: { title?, sum?, intro?, steps?: [...same length], … } }
 * - countries.json { [countryCode]: { name?, toll?, …, extra?: [...] } }
 * - restrictions.json { [restrictionId]: { name?, detail? } }
 * Anything missing (file, key, field, array element) stays Dutch. Ids, keys, URLs and other non-text
 * fields are never taken from an overlay. Each file is its own chunk, loaded when the language is chosen.
 * Pure apart from the dynamic imports: no React, no Firebase, no import of the Dutch JSON.
 */
import type { Lang } from '../i18n/lang';

export type OverlayKind = 'items' | 'topics' | 'countries' | 'restrictions';
export type Overlay = Record<string, unknown>;

const files = import.meta.glob<Overlay>('./i18n/*/*.json', { import: 'default' });

const loaded: Partial<Record<Lang, Partial<Record<OverlayKind, Overlay>>>> = {};

/** Loads all overlays of a language (missing files are fine). */
export async function loadOverlays(lang: Lang): Promise<void> {
  if (lang === 'nl') return;
  const kinds: OverlayKind[] = ['items', 'topics', 'countries', 'restrictions'];
  await Promise.all(kinds.map(async kind => {
    const load = files[`./i18n/${lang}/${kind}.json`];
    if (!load || loaded[lang]?.[kind]) return;
    const data = await load();
    (loaded[lang] ??= {})[kind] = data && typeof data === 'object' ? data : {};
  }));
}

/** The loaded overlay of a language, or undefined (not loaded / Dutch). */
export function overlayOf(lang: Lang, kind: OverlayKind): Overlay | undefined {
  return loaded[lang]?.[kind];
}

/** Fields that are identifiers or links, never text: an overlay cannot change them. */
const FIXED = new Set(['key', 'id', 'code', 'url', 'ref', 'lang', 'cat', 'icon', 'moment', 'profile', 'pair', 'topic', 'kind', 'updated', 'when', 'source', 'sources', 'rules', 'location', 'countries']);

/**
 * The source with the overlay's strings applied: a string replaces a string, arrays are merged by index,
 * objects recursively. Everything else (types that don't match, empty strings) keeps the source value.
 */
export function applyOverlay<T>(source: T, overlay: unknown): T {
  if (overlay === undefined || overlay === null) return source;
  if (typeof source === 'string') return (typeof overlay === 'string' && overlay.trim() ? overlay : source) as T;
  if (Array.isArray(source)) {
    if (!Array.isArray(overlay)) return source;
    return source.map((x, i) => applyOverlay(x, overlay[i])) as T;
  }
  if (source && typeof source === 'object') {
    if (typeof overlay !== 'object' || Array.isArray(overlay)) return source;
    const ov = overlay as Record<string, unknown>;
    let out: Record<string, unknown> | null = null;
    for (const [k, v] of Object.entries(source as Record<string, unknown>)) {
      if (FIXED.has(k) || !(k in ov)) continue;
      const next = applyOverlay(v, ov[k]);
      if (next !== v) (out ??= { ...(source as Record<string, unknown>) })[k] = next;
    }
    return (out ?? source) as T;
  }
  return source;
}

/**
 * Localized copy of a keyed list (memoized per language and overlay). `idOf` gives the overlay key of an entry.
 */
export function localizedList<T>(list: T[], lang: Lang, kind: OverlayKind, idOf: (x: T) => string): T[] {
  const ov = overlayOf(lang, kind);
  if (!ov || !Object.keys(ov).length) return list;
  const cacheKey = `${lang}:${kind}`;
  const hit = memo.get(cacheKey);
  if (hit && hit.ov === ov && hit.list === list) return hit.out as T[];
  const out = list.map(x => applyOverlay(x, ov[idOf(x)]));
  memo.set(cacheKey, { ov, list, out });
  return out;
}

const memo = new Map<string, { ov: Overlay; list: unknown[]; out: unknown[] }>();

/** For tests: put an overlay in place without a file. */
export function setOverlayForTest(lang: Lang, kind: OverlayKind, overlay: Overlay | undefined): void {
  (loaded[lang] ??= {})[kind] = overlay;
}
