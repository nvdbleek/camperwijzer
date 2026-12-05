import { CONTENT_ITEMS } from '../../data/items';

/**
 * Content items. Country todos are already in items.json (keys land-*), same as the Cloud Functions use.
 * Separate from ./data so items.json is not in the start bundle (the trips list does not need it).
 */
export function useContent() {
  return CONTENT_ITEMS;
}
