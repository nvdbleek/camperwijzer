import { countriesFor } from '../../data/localized/countries';
import { getLang, getLocale } from '../../i18n';

/** Fallback when src/data/countries.json is still empty: codes + names from the legacy app. */
const LEGACY: [string, string][] = [
  ['NL', 'Nederland'], ['BE', 'België'], ['LU', 'Luxemburg'], ['DE', 'Duitsland'], ['FR', 'Frankrijk'],
  ['CH', 'Zwitserland'], ['AT', 'Oostenrijk'], ['IT', 'Italië'], ['ES', 'Spanje'], ['PT', 'Portugal'],
  ['GB', 'Verenigd Koninkrijk'], ['DK', 'Denemarken'], ['SE', 'Zweden'], ['NO', 'Noorwegen'], ['PL', 'Polen'],
  ['CZ', 'Tsjechië'], ['SK', 'Slowakije'], ['HU', 'Hongarije'], ['SI', 'Slovenië'], ['HR', 'Kroatië'],
  ['BA', 'Bosnië en Herzegovina'], ['ME', 'Montenegro'], ['AL', 'Albanië'], ['XK', 'Kosovo'], ['RS', 'Servië'],
  ['MK', 'Noord-Macedonië'], ['GR', 'Griekenland'],
];

/** Country name from Intl (other languages, legacy fallback only). */
function intlName(code: string, fallback: string): string {
  try { return new Intl.DisplayNames([getLocale()], { type: 'region' }).of(code) ?? fallback; } catch { return fallback; }
}

/** Countries in the app language (overlay names), in the order of the content. */
export function countryOptions(): { code: string; name: string }[] {
  const lang = getLang();
  const list = countriesFor(lang);
  if (list.length) return list.map(c => ({ code: c.code, name: c.name }));
  return LEGACY.map(([code, name]) => ({ code, name: lang === 'nl' ? name : intlName(code, name) }));
}

export const countryName = (code: string) => countryOptions().find(c => c.code === code)?.name ?? code;
