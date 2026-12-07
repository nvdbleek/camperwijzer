/**
 * Checklist content in the recipient's language. The Dutch items (src/data/items.json) stay the source;
 * the content translations are overlays src/data/i18n/<lang>/items.json = { [itemKey]: { text?, detail?, pairText? } }.
 * esbuild bundles the JSON files. Missing items or fields fall back to Dutch. The overlay is applied to the
 * raw content, so vehicle placeholders ("{bikeRackMaxKg}") are filled in afterwards by the engine (listFor).
 */
import type { ContentItem } from '../../src/model/types';
import { CONTENT_ITEMS } from '../../src/data/index';
import en from '../../src/data/i18n/en/items.json';
import fr from '../../src/data/i18n/fr/items.json';
import de from '../../src/data/i18n/de/items.json';
import es from '../../src/data/i18n/es/items.json';
import type { Lang } from './i18n';

export interface ItemOverlay { text?: string; detail?: string; pairText?: string }
export type ContentOverlay = Record<string, ItemOverlay | undefined>;

export const OVERLAYS: Record<Exclude<Lang, 'nl'>, ContentOverlay> = {
  en: en as ContentOverlay, fr: fr as ContentOverlay, de: de as ContentOverlay, es: es as ContentOverlay,
};

const nonEmpty = (s: unknown): s is string => typeof s === 'string' && s.trim() !== '';

/** The items with the overlay's text/detail where present (per item and field), else the Dutch. Pure. */
export function applyOverlay(items: ContentItem[], overlay: ContentOverlay | undefined): ContentItem[] {
  if (!overlay || Object.keys(overlay).length === 0) return items;
  return items.map(item => {
    const o = overlay[item.key];
    if (!o) return item;
    const text = nonEmpty(o.text) ? o.text : item.text;
    const detail = item.detail !== undefined && nonEmpty(o.detail) ? o.detail : item.detail;
    if (text === item.text && detail === item.detail) return item;
    return { ...item, text, ...(detail !== undefined ? { detail } : {}) };
  });
}

const cache = new Map<Lang, ContentItem[]>();

/** CONTENT_ITEMS in `lang` (Dutch for 'nl'). Memoized per language. */
export function contentFor(lang: Lang, base: ContentItem[] = CONTENT_ITEMS, overlays: Partial<Record<Lang, ContentOverlay>> = OVERLAYS): ContentItem[] {
  if (lang === 'nl') return base;
  if (base !== CONTENT_ITEMS || overlays !== OVERLAYS) return applyOverlay(base, overlays[lang]);
  let c = cache.get(lang);
  if (!c) cache.set(lang, (c = applyOverlay(base, overlays[lang])));
  return c;
}
