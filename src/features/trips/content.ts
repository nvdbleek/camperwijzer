import { itemsFor } from '../../data/localized/items';
import { useLang } from '../../i18n';

/**
 * Content items in the app language (overlay applied before the engine fills vehicle placeholders).
 * Country todos are already in items.json (keys land-*), same as the Cloud Functions use.
 * Separate from ./data so items.json is not in the start bundle (the trips list does not need it).
 */
export function useContent() {
  return itemsFor(useLang());
}
