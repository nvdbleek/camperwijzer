/** Countries in the user's language (overlay applied, codes unchanged). */
import type { Country } from '../../model/types';
import type { Lang } from '../../i18n/lang';
import { localizedList } from '../overlay';
import { COUNTRIES } from '../countries';

export function countriesFor(lang: Lang): Country[] {
  return localizedList(COUNTRIES, lang, 'countries', c => c.code);
}
export const countryByCodeFor = (code: string, lang: Lang) => countriesFor(lang).find(c => c.code === code);
