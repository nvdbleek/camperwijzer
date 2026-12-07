/**
 * Display texts of the vehicle catalogue in the app language. The catalogue keeps the Dutch wording of the
 * manufacturer data (heating/fridge/battery labels, notes); this translates the few phrases they use.
 * Brand and model names, units and numbers stay as they are. Lives in the catalogue chunk.
 */
import type { Lang } from '../../i18n';

type Other = Exclude<Lang, 'nl'>;

/** Whole notes (exact Dutch text → translation). */
const NOTES: Record<string, Record<Other, string>> = {
  'In modeljaar 2027 is de T338 er alleen als Edition27 op Ford Transit; de T-modellen op Fiat Ducato zijn T135, T328, T447 en T448.': {
    en: 'In model year 2027 the T338 only comes as Edition27 on a Ford Transit; the T models on a Fiat Ducato are T135, T328, T447 and T448.',
    fr: 'En année-modèle 2027, le T338 n’existe qu’en Edition27 sur Ford Transit ; les modèles T sur Fiat Ducato sont les T135, T328, T447 et T448.',
    de: 'Im Modelljahr 2027 gibt es den T338 nur als Edition27 auf Ford Transit; die T-Modelle auf Fiat Ducato sind T135, T328, T447 und T448.',
    es: 'En el año modelo 2027 el T338 solo existe como Edition27 sobre Ford Transit; los modelos T sobre Fiat Ducato son T135, T328, T447 y T448.',
  },
  'Adria-seizoen 2026/27. Alleen basisgegevens: motorkeuze, tanks, verwarming en uitrusting staan niet eenduidig op de modelpagina.': {
    en: 'Adria season 2026/27. Basic data only: engine choice, tanks, heating and equipment are not stated clearly on the model page.',
    fr: 'Saison Adria 2026/27. Données de base uniquement : motorisation, réservoirs, chauffage et équipement ne figurent pas clairement sur la page du modèle.',
    de: 'Adria-Saison 2026/27. Nur Basisdaten: Motorwahl, Tanks, Heizung und Ausstattung stehen nicht eindeutig auf der Modellseite.',
    es: 'Temporada Adria 2026/27. Solo datos básicos: motor, depósitos, calefacción y equipamiento no figuran con claridad en la página del modelo.',
  },
};

/** Phrases inside the labels, longest first. */
const PHRASES: [string, Record<Other, string>][] = [
  ['plus elektrische bijverwarming', { en: 'plus electric auxiliary heating', fr: 'plus chauffage d’appoint électrique', de: 'plus elektrische Zusatzheizung', es: 'más calefacción eléctrica auxiliar' }],
  ['Diesel-warmeluchtverwarming', { en: 'Diesel warm-air heating', fr: 'Chauffage à air pulsé diesel', de: 'Diesel-Warmluftheizung', es: 'Calefacción de aire caliente diésel' }],
  ['Gas-warmeluchtverwarming', { en: 'Gas warm-air heating', fr: 'Chauffage à air pulsé au gaz', de: 'Gas-Warmluftheizung', es: 'Calefacción de aire caliente de gas' }],
  ['met boiler', { en: 'with boiler', fr: 'avec chauffe-eau', de: 'mit Boiler', es: 'con calentador' }],
  ['Absorptie', { en: 'Absorption', fr: 'Absorption', de: 'Absorber', es: 'Absorción' }],
  ['Compressor', { en: 'Compressor', fr: 'Compresseur', de: 'Kompressor', es: 'Compresor' }],
  ['vriesvak', { en: 'freezer', fr: 'freezer', de: 'Gefrierfach', es: 'congelador' }],
  ['(gas)', { en: '(gas)', fr: '(gaz)', de: '(Gas)', es: '(gas)' }],
];

export function catalogueText(s: string, lang: Lang): string {
  if (lang === 'nl') return s;
  const note = NOTES[s]?.[lang];
  if (note) return note;
  let out = s;
  for (const [nl, tr] of PHRASES) out = out.split(nl).join(tr[lang]);
  return out;
}
