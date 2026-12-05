import { COUNTRIES } from '../../data/countries';

/** Fallback when src/data/countries.json is still empty: codes + names from the legacy app. */
const LEGACY: [string, string][] = [
  ['NL', 'Nederland'], ['BE', 'België'], ['LU', 'Luxemburg'], ['DE', 'Duitsland'], ['FR', 'Frankrijk'],
  ['CH', 'Zwitserland'], ['AT', 'Oostenrijk'], ['IT', 'Italië'], ['ES', 'Spanje'], ['PT', 'Portugal'],
  ['GB', 'Verenigd Koninkrijk'], ['DK', 'Denemarken'], ['SE', 'Zweden'], ['NO', 'Noorwegen'], ['PL', 'Polen'],
  ['CZ', 'Tsjechië'], ['SK', 'Slowakije'], ['HU', 'Hongarije'], ['SI', 'Slovenië'], ['HR', 'Kroatië'],
  ['BA', 'Bosnië en Herzegovina'], ['ME', 'Montenegro'], ['AL', 'Albanië'], ['XK', 'Kosovo'], ['RS', 'Servië'],
  ['MK', 'Noord-Macedonië'], ['GR', 'Griekenland'],
];

export function countryOptions(): { code: string; name: string }[] {
  return COUNTRIES.length ? COUNTRIES.map(c => ({ code: c.code, name: c.name })) : LEGACY.map(([code, name]) => ({ code, name }));
}

export const countryName = (code: string) => countryOptions().find(c => c.code === code)?.name ?? code;
