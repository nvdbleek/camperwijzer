/** Content items in the user's language (kept apart from ../items so the Cloud Functions never load overlays). */
import type { ContentItem } from '../../model/types';
import type { Lang } from '../../i18n/lang';
import { localizedList } from '../overlay';
import { CONTENT_ITEMS } from '../items';

/**
 * Content items in a language: the overlay's text/detail/… applied, keys unchanged. Vehicle placeholders
 * like "{bikeRackMaxKg}" stay in the text; the engine fills them (fillVehicleText) after this.
 */
export function itemsFor(lang: Lang): ContentItem[] {
  return localizedList(CONTENT_ITEMS, lang, 'items', i => i.key);
}
