/** Route restrictions in the user's language (name and detail from the overlay; ids, rules and sources unchanged). */
import type { Restriction } from '../../engine/restrictions';
import type { Lang } from '../../i18n/lang';
import { localizedList } from '../overlay';
import { RESTRICTIONS } from '../restrictions';

export function restrictionsFor(lang: Lang): Restriction[] {
  return localizedList(RESTRICTIONS, lang, 'restrictions', r => r.id);
}
