/**
 * Push texts in the recipient's language (members/{uid}.lang; missing or unknown → Dutch). Pure.
 * The app has its own catalogs; these are only the texts the functions send. Tone: EN natural,
 * DE "du", FR "vous", ES "tú".
 */
import type { Member, MomentKind } from '../../src/model/types';

export type Lang = NonNullable<Member['lang']>;
export const LANGS: readonly Lang[] = ['nl', 'en', 'fr', 'de', 'es'];
/** The languages stored next to the Dutch text (WeatherWarning.tr, WeatherLeg.tr). */
export type TrLang = Exclude<Lang, 'nl'>;
export const TR_LANGS: readonly TrLang[] = ['en', 'fr', 'de', 'es'];

export const isLang = (x: unknown): x is Lang => typeof x === 'string' && (LANGS as readonly string[]).includes(x);
/** The member's language, Dutch when missing or unknown. */
export const langOf = (m: Pick<Member, 'lang'> | null | undefined): Lang => (isLang(m?.lang) ? m.lang : 'nl');

/** Memoizes a per-language builder: one message per language, shared by all recipients of that language. */
export function perLang<T>(f: (lang: Lang) => T): (lang: Lang) => T {
  const cache = new Map<Lang, T>();
  return lang => {
    if (!cache.has(lang)) cache.set(lang, f(lang));
    return cache.get(lang)!;
  };
}

/** Locale for Intl formatting. */
export const LOCALE: Record<Lang, string> = { nl: 'nl-NL', en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };

/** One decimal at most, with the language's decimal separator. */
export const num = (n: number, lang: Lang) => {
  const s = (Math.round(n * 10) / 10).toString();
  return lang === 'en' ? s : s.replace('.', ',');
};

export type WeatherCodeKey =
  | 'unknown' | 'sunny' | 'partly' | 'cloudy' | 'rimeFog' | 'fog' | 'freezingRain' | 'drizzle' | 'rain' | 'snow' | 'showers' | 'thunder' | 'mixed';

export interface PushTexts {
  /** Heading of the first push of a moment. */
  due: Record<MomentKind, string>;
  arrivedIn(stop: string): string;
  /** Neutral moment name (reminders, summaries). */
  name: Record<MomentKind, string>;
  /** Moment name with a stop (not for 'dagelijks'). */
  nameAt(kind: MomentKind, name: string, stop: string): string;
  tasks(n: number): string;
  /** Tail of a cut list: " en nog 2". */
  andMore(n: number): string;
  firstTitle(due: string, tasks: string): string;
  reminderTitle(tasks: string): string;
  summaryTitle(tasks: string): string;
  forgotOne(text: string): string;
  forgotMany(n: number): string;
  forgotOneBody: string;
  /** Default profile names (summary "who"). */
  profiles: Record<string, string>;

  gasTitle: string;
  gasEmptyNow: string;
  gasEmptyAt(when: string): string;
  gasSpares(n: number): string;
  gasNoSpares: string;
  gasSwapSteel(sizes: string): string;
  gasNoSwap: string;
  gasSwapAlu(sizes: string): string;
  gasSteelOnly(sizes: string): string;
  gasAluRare: string;

  maintOverdue(days: number): string;
  maintToday: string;
  maintIn(days: number): string;
  maintBody: string;
  maintMany(n: number): string;
  /** Labels of the default maintenance items (MAINTENANCE_DEFAULTS), by key. */
  maintLabels: Record<string, string>;

  accessTitle: string;
  accessBody(who: string): string;
  testTitle: string;
  testBody: string;

  /** Evening push title from the top warning (`openMeteo`: own rule text, may be lower-cased in Dutch). */
  eveningTitle(title: string, openMeteo: boolean): string;
  also: string;
  forecastTitle(legs: string): string;
  range(min: string, max: string): string;
  snowCm(n: number): string;
  noWarnings: string;
  warning(title: string): string;
  today: string;
  tomorrow: string;
  /** Stop alarms (wind/frost/snow at tonight's stop): the period they cover. */
  tonight: string;
  onDay(dd: string, mm: string): string;
  codes: Record<WeatherCodeKey, string>;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const lcFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const nl: PushTexts = {
  due: {
    'vooraf-14': 'Nog 2 weken tot vertrek',
    'vooraf-7': 'Nog 1 week tot vertrek',
    'vooraf-2': 'Over 2 dagen vertrek',
    inpakken: 'Morgen vertrek: inpakken',
    vertrek: 'Vertrek over 2 uur',
    'aankomst-tussenstop': 'Aangekomen',
    'vertrek-tussenstop': 'Vertrek over 30 minuten',
    'aankomst-bestemming': 'Aangekomen',
    dagelijks: 'Avondcontrole',
    'vertrek-bestemming': 'Vertrek over 2 uur',
    thuis: 'Weer thuis',
  },
  arrivedIn: s => `Aangekomen in ${s}`,
  name: {
    'vooraf-14': 'Vooraf (14 dagen)',
    'vooraf-7': 'Vooraf (7 dagen)',
    'vooraf-2': 'Vooraf (2 dagen)',
    inpakken: 'Inpakken',
    vertrek: 'Vertrek',
    'aankomst-tussenstop': 'Aankomst',
    'vertrek-tussenstop': 'Vertrek',
    'aankomst-bestemming': 'Aankomst',
    dagelijks: 'Avondcontrole',
    'vertrek-bestemming': 'Vertrek',
    thuis: 'Thuis',
  },
  nameAt: (_k, name, stop) => `${name} ${stop}`,
  tasks: n => plural(n, 'taak', 'taken'),
  andMore: n => ` en nog ${n}`,
  firstTitle: (due, tasks) => `${due}: ${tasks} voor jou`,
  reminderTitle: tasks => `Nog open: ${tasks} voor jou`,
  summaryTitle: tasks => `Nog open: ${tasks}`,
  forgotOne: t => `Vergeten? ${t}`,
  forgotMany: n => `Vergeten? ${n} dingen nog niet mee`,
  forgotOneBody: 'Je rijdt net weg. Tik om af te vinken.',
  profiles: { iedereen: 'Iedereen', ouders: 'Ouders', chauffeur: 'Chauffeur', kinderen: 'Kinderen', keuken: 'Keuken' },

  gasTitle: 'Gasfles bijna leeg — wissel of ruil om',
  gasEmptyNow: 'De fles in gebruik is naar schatting leeg.',
  gasEmptyAt: w => `De fles in gebruik is naar schatting rond ${w} leeg.`,
  gasSpares: n => `Nog ${n} volle fles${n === 1 ? '' : 'sen'}; tik na het wisselen op "Fles gewisseld".`,
  gasNoSpares: 'Geen volle reservefles meer.',
  gasSwapSteel: s => `De camping ruilt stalen flessen${s}.`,
  gasNoSwap: 'De camping ruilt geen flessen: laat vullen of koop een fles ter plaatse.',
  gasSwapAlu: s => `De camping ruilt aluminium flessen${s}.`,
  gasSteelOnly: s => `De camping ruilt alleen stalen flessen${s}: aluminium wordt niet geruild, overweeg een stalen fles of gas via de plek.`,
  gasAluRare: 'Aluminium flessen worden zelden geruild: vraag de camping naar vullen, een stalen ruilfles of gas via de plek.',

  maintOverdue: d => `${plural(d, 'dag', 'dagen')} verlopen`,
  maintToday: 'verloopt vandaag',
  maintIn: d => `verloopt over ${plural(d, 'dag', 'dagen')}`,
  maintBody: 'Plan het op tijd in. Tik op "Gedaan" in de app als het gebeurd is.',
  maintMany: n => `Onderhoud: ${n} punten`,
  maintLabels: {},

  accessTitle: 'Nieuwe aanvraag',
  accessBody: who => `${who} vraagt toegang tot Camperwijzer.`,
  testTitle: 'Testmelding',
  testBody: 'Meldingen werken op dit toestel.',

  eveningTitle: (t, om) => (om ? `Morgen ${lcFirst(t)}` : `Morgen: ${t}`),
  also: 'Ook: ',
  forecastTitle: legs => `Morgen reisdag: ${legs}`,
  range: (a, b) => `${a} tot ${b}`,
  snowCm: n => `${n} cm sneeuw`,
  noWarnings: 'Geen weerswaarschuwingen.',
  warning: t => `Waarschuwing: ${t}`,
  today: 'Vandaag',
  tomorrow: 'Morgen',
  tonight: 'Vanavond en vannacht',
  onDay: (d, m) => `Op ${d}-${m}`,
  codes: {
    unknown: 'Onbekend', sunny: 'Zonnig', partly: 'Licht bewolkt', cloudy: 'Bewolkt', rimeFog: 'Mist met rijp', fog: 'Mist',
    freezingRain: 'IJzel', drizzle: 'Motregen', rain: 'Regen', snow: 'Sneeuw', showers: 'Buien', thunder: 'Onweer', mixed: 'Wisselend',
  },
};

const en: PushTexts = {
  due: {
    'vooraf-14': '2 weeks until departure',
    'vooraf-7': '1 week until departure',
    'vooraf-2': 'Departure in 2 days',
    inpakken: 'Leaving tomorrow: time to pack',
    vertrek: 'Departure in 2 hours',
    'aankomst-tussenstop': 'Arrived',
    'vertrek-tussenstop': 'Departure in 30 minutes',
    'aankomst-bestemming': 'Arrived',
    dagelijks: 'Evening check',
    'vertrek-bestemming': 'Departure in 2 hours',
    thuis: 'Back home',
  },
  arrivedIn: s => `Arrived in ${s}`,
  name: {
    'vooraf-14': 'Before the trip (14 days)',
    'vooraf-7': 'Before the trip (7 days)',
    'vooraf-2': 'Before the trip (2 days)',
    inpakken: 'Packing',
    vertrek: 'Departure',
    'aankomst-tussenstop': 'Arrival',
    'vertrek-tussenstop': 'Departure',
    'aankomst-bestemming': 'Arrival',
    dagelijks: 'Evening check',
    'vertrek-bestemming': 'Departure',
    thuis: 'Home',
  },
  nameAt: (k, name, stop) => (k.startsWith('aankomst') ? `Arrival at ${stop}` : k.startsWith('vertrek') ? `Departure from ${stop}` : `${name} · ${stop}`),
  tasks: n => plural(n, 'task', 'tasks'),
  andMore: n => ` and ${n} more`,
  firstTitle: (due, tasks) => `${due}: ${tasks} for you`,
  reminderTitle: tasks => `Still open: ${tasks} for you`,
  summaryTitle: tasks => `Still open: ${tasks}`,
  forgotOne: t => `Forgot something? ${t}`,
  forgotMany: n => `Forgot something? ${n} things not packed yet`,
  forgotOneBody: 'You just drove off. Tap to tick it off.',
  profiles: { iedereen: 'Everyone', ouders: 'Parents', chauffeur: 'Driver', kinderen: 'Children', keuken: 'Kitchen' },

  gasTitle: 'Gas bottle almost empty — swap or exchange it',
  gasEmptyNow: 'The bottle in use is probably empty.',
  gasEmptyAt: w => `The bottle in use will probably be empty around ${w}.`,
  gasSpares: n => `${n} full ${n === 1 ? 'bottle' : 'bottles'} left; after swapping, tap "Bottle swapped".`,
  gasNoSpares: 'No full spare bottle left.',
  gasSwapSteel: s => `The campsite exchanges steel bottles${s}.`,
  gasNoSwap: 'The campsite does not exchange bottles: get it refilled or buy a bottle locally.',
  gasSwapAlu: s => `The campsite exchanges aluminium bottles${s}.`,
  gasSteelOnly: s => `The campsite only exchanges steel bottles${s}: aluminium is not exchanged, consider a steel bottle or gas from the pitch.`,
  gasAluRare: 'Aluminium bottles are rarely exchanged: ask the campsite about refilling, a steel exchange bottle or gas from the pitch.',

  maintOverdue: d => `${plural(d, 'day', 'days')} overdue`,
  maintToday: 'due today',
  maintIn: d => `due in ${plural(d, 'day', 'days')}`,
  maintBody: 'Plan it in good time. Tap "Done" in the app once it has been done.',
  maintMany: n => `Maintenance: ${n} items`,
  maintLabels: {
    apk: 'MOT / roadworthiness test', gaskeuring: 'Gas safety check', dichtheid: 'Damp check (moisture test)',
    onderhoud: 'Chassis service', truma: 'Truma service', gasdrukregelaar: 'Replace gas regulator and hoses',
    banden: 'Replace tyres (age)', accu: 'Check battery', brandblusser: 'Fire extinguisher',
    verbanddoos: 'First-aid kit (expiry)', hesjes: 'Safety vests and warning triangle',
  },

  accessTitle: 'New request',
  accessBody: who => `${who} is asking for access to Camperwijzer.`,
  testTitle: 'Test notification',
  testBody: 'Notifications work on this device.',

  eveningTitle: t => `Tomorrow: ${t}`,
  also: 'Also: ',
  forecastTitle: legs => `Travel day tomorrow: ${legs}`,
  range: (a, b) => `${a} to ${b}`,
  snowCm: n => `${n} cm of snow`,
  noWarnings: 'No weather warnings.',
  warning: t => `Warning: ${t}`,
  today: 'Today',
  tomorrow: 'Tomorrow',
  tonight: 'This evening and tonight',
  onDay: (d, m) => `On ${d}/${m}`,
  codes: {
    unknown: 'Unknown', sunny: 'Sunny', partly: 'Partly cloudy', cloudy: 'Cloudy', rimeFog: 'Freezing fog', fog: 'Fog',
    freezingRain: 'Freezing rain', drizzle: 'Drizzle', rain: 'Rain', snow: 'Snow', showers: 'Showers', thunder: 'Thunderstorms', mixed: 'Changeable',
  },
};

const fr: PushTexts = {
  due: {
    'vooraf-14': 'Départ dans 2 semaines',
    'vooraf-7': 'Départ dans 1 semaine',
    'vooraf-2': 'Départ dans 2 jours',
    inpakken: 'Départ demain : faites les bagages',
    vertrek: 'Départ dans 2 heures',
    'aankomst-tussenstop': 'Arrivés',
    'vertrek-tussenstop': 'Départ dans 30 minutes',
    'aankomst-bestemming': 'Arrivés',
    dagelijks: 'Contrôle du soir',
    'vertrek-bestemming': 'Départ dans 2 heures',
    thuis: 'De retour à la maison',
  },
  arrivedIn: s => `Arrivés à ${s}`,
  name: {
    'vooraf-14': 'Avant le départ (14 jours)',
    'vooraf-7': 'Avant le départ (7 jours)',
    'vooraf-2': 'Avant le départ (2 jours)',
    inpakken: 'Bagages',
    vertrek: 'Départ',
    'aankomst-tussenstop': 'Arrivée',
    'vertrek-tussenstop': 'Départ',
    'aankomst-bestemming': 'Arrivée',
    dagelijks: 'Contrôle du soir',
    'vertrek-bestemming': 'Départ',
    thuis: 'Retour',
  },
  nameAt: (k, name, stop) => (k.startsWith('aankomst') ? `Arrivée à ${stop}` : k.startsWith('vertrek') ? `Départ de ${stop}` : `${name} · ${stop}`),
  tasks: n => plural(n, 'tâche', 'tâches'),
  andMore: n => ` et encore ${n}`,
  firstTitle: (due, tasks) => `${due} : ${tasks} pour vous`,
  reminderTitle: tasks => `Reste à faire : ${tasks} pour vous`,
  summaryTitle: tasks => `Reste à faire : ${tasks}`,
  forgotOne: t => `Oubli ? ${t}`,
  forgotMany: n => `Oubli ? ${n} choses pas encore rangées`,
  forgotOneBody: 'Vous venez de partir. Touchez pour cocher.',
  profiles: { iedereen: 'Tout le monde', ouders: 'Parents', chauffeur: 'Conducteur', kinderen: 'Enfants', keuken: 'Cuisine' },

  gasTitle: 'Bouteille de gaz presque vide — changez-la ou échangez-la',
  gasEmptyNow: 'La bouteille en service est probablement vide.',
  gasEmptyAt: w => `La bouteille en service sera probablement vide vers ${w}.`,
  gasSpares: n => `Encore ${n} ${n === 1 ? 'bouteille pleine' : 'bouteilles pleines'} ; après le changement, touchez « Bouteille changée ».`,
  gasNoSpares: 'Plus de bouteille de réserve pleine.',
  gasSwapSteel: s => `Le camping échange les bouteilles en acier${s}.`,
  gasNoSwap: 'Le camping n’échange pas les bouteilles : faites-la remplir ou achetez une bouteille sur place.',
  gasSwapAlu: s => `Le camping échange les bouteilles en aluminium${s}.`,
  gasSteelOnly: s => `Le camping n’échange que les bouteilles en acier${s} : l’aluminium n’est pas échangé, envisagez une bouteille en acier ou le gaz sur l’emplacement.`,
  gasAluRare: 'Les bouteilles en aluminium sont rarement échangées : demandez au camping un remplissage, une bouteille d’échange en acier ou le gaz sur l’emplacement.',

  maintOverdue: d => `en retard de ${plural(d, 'jour', 'jours')}`,
  maintToday: 'à faire aujourd’hui',
  maintIn: d => `à faire dans ${plural(d, 'jour', 'jours')}`,
  maintBody: 'Planifiez-le à temps. Touchez « Fait » dans l’app une fois que c’est fait.',
  maintMany: n => `Entretien : ${n} points`,
  maintLabels: {
    apk: 'Contrôle technique', gaskeuring: 'Contrôle gaz', dichtheid: 'Contrôle d’étanchéité (mesure d’humidité)',
    onderhoud: 'Entretien du châssis', truma: 'Entretien Truma', gasdrukregelaar: 'Remplacer le détendeur et les flexibles de gaz',
    banden: 'Remplacer les pneus (âge)', accu: 'Contrôler la batterie', brandblusser: 'Extincteur',
    verbanddoos: 'Trousse de secours (péremption)', hesjes: 'Gilets de sécurité et triangle',
  },

  accessTitle: 'Nouvelle demande',
  accessBody: who => `${who} demande l’accès à Camperwijzer.`,
  testTitle: 'Notification de test',
  testBody: 'Les notifications fonctionnent sur cet appareil.',

  eveningTitle: t => `Demain : ${t}`,
  also: 'Aussi : ',
  forecastTitle: legs => `Demain, jour de route : ${legs}`,
  range: (a, b) => `${a} à ${b}`,
  snowCm: n => `${n} cm de neige`,
  noWarnings: 'Aucune alerte météo.',
  warning: t => `Alerte : ${t}`,
  today: 'Aujourd’hui',
  tomorrow: 'Demain',
  tonight: 'Ce soir et cette nuit',
  onDay: (d, m) => `Le ${d}/${m}`,
  codes: {
    unknown: 'Inconnu', sunny: 'Ensoleillé', partly: 'Peu nuageux', cloudy: 'Nuageux', rimeFog: 'Brouillard givrant', fog: 'Brouillard',
    freezingRain: 'Pluie verglaçante', drizzle: 'Bruine', rain: 'Pluie', snow: 'Neige', showers: 'Averses', thunder: 'Orages', mixed: 'Variable',
  },
};

const de: PushTexts = {
  due: {
    'vooraf-14': 'Noch 2 Wochen bis zur Abfahrt',
    'vooraf-7': 'Noch 1 Woche bis zur Abfahrt',
    'vooraf-2': 'Abfahrt in 2 Tagen',
    inpakken: 'Morgen geht’s los: packen',
    vertrek: 'Abfahrt in 2 Stunden',
    'aankomst-tussenstop': 'Angekommen',
    'vertrek-tussenstop': 'Abfahrt in 30 Minuten',
    'aankomst-bestemming': 'Angekommen',
    dagelijks: 'Abendkontrolle',
    'vertrek-bestemming': 'Abfahrt in 2 Stunden',
    thuis: 'Wieder zu Hause',
  },
  arrivedIn: s => `Angekommen in ${s}`,
  name: {
    'vooraf-14': 'Vorab (14 Tage)',
    'vooraf-7': 'Vorab (7 Tage)',
    'vooraf-2': 'Vorab (2 Tage)',
    inpakken: 'Packen',
    vertrek: 'Abfahrt',
    'aankomst-tussenstop': 'Ankunft',
    'vertrek-tussenstop': 'Abfahrt',
    'aankomst-bestemming': 'Ankunft',
    dagelijks: 'Abendkontrolle',
    'vertrek-bestemming': 'Abfahrt',
    thuis: 'Zu Hause',
  },
  nameAt: (k, name, stop) => (k.startsWith('aankomst') ? `Ankunft in ${stop}` : k.startsWith('vertrek') ? `Abfahrt von ${stop}` : `${name} · ${stop}`),
  tasks: n => plural(n, 'Aufgabe', 'Aufgaben'),
  andMore: n => ` und ${n} weitere`,
  firstTitle: (due, tasks) => `${due}: ${tasks} für dich`,
  reminderTitle: tasks => `Noch offen: ${tasks} für dich`,
  summaryTitle: tasks => `Noch offen: ${tasks}`,
  forgotOne: t => `Vergessen? ${t}`,
  forgotMany: n => `Vergessen? ${n} Dinge noch nicht eingepackt`,
  forgotOneBody: 'Du bist gerade losgefahren. Tippe zum Abhaken.',
  profiles: { iedereen: 'Alle', ouders: 'Eltern', chauffeur: 'Fahrer', kinderen: 'Kinder', keuken: 'Küche' },

  gasTitle: 'Gasflasche fast leer — wechseln oder tauschen',
  gasEmptyNow: 'Die Flasche in Gebrauch ist vermutlich leer.',
  gasEmptyAt: w => `Die Flasche in Gebrauch ist voraussichtlich gegen ${w} leer.`,
  gasSpares: n => `Noch ${n} volle ${n === 1 ? 'Flasche' : 'Flaschen'}; tippe nach dem Wechsel auf „Flasche gewechselt“.`,
  gasNoSpares: 'Keine volle Reserveflasche mehr.',
  gasSwapSteel: s => `Der Campingplatz tauscht Stahlflaschen${s}.`,
  gasNoSwap: 'Der Campingplatz tauscht keine Flaschen: lass sie füllen oder kauf vor Ort eine Flasche.',
  gasSwapAlu: s => `Der Campingplatz tauscht Aluminiumflaschen${s}.`,
  gasSteelOnly: s => `Der Campingplatz tauscht nur Stahlflaschen${s}: Aluminium wird nicht getauscht, überleg dir eine Stahlflasche oder Gas über den Stellplatz.`,
  gasAluRare: 'Aluminiumflaschen werden selten getauscht: frag den Campingplatz nach Befüllen, einer Stahl-Tauschflasche oder Gas über den Stellplatz.',

  maintOverdue: d => `seit ${plural(d, 'Tag', 'Tagen')} überfällig`,
  maintToday: 'heute fällig',
  maintIn: d => `fällig in ${plural(d, 'Tag', 'Tagen')}`,
  maintBody: 'Plane es rechtzeitig ein. Tippe in der App auf „Erledigt“, wenn es gemacht ist.',
  maintMany: n => `Wartung: ${n} Punkte`,
  maintLabels: {
    apk: 'Hauptuntersuchung (TÜV)', gaskeuring: 'Gasprüfung', dichtheid: 'Dichtigkeitsprüfung (Feuchtemessung)',
    onderhoud: 'Inspektion Fahrgestell', truma: 'Truma-Wartung', gasdrukregelaar: 'Gasdruckregler und Gasschläuche tauschen',
    banden: 'Reifen tauschen (Alter)', accu: 'Batterie prüfen', brandblusser: 'Feuerlöscher',
    verbanddoos: 'Verbandkasten (Haltbarkeit)', hesjes: 'Warnwesten und Warndreieck',
  },

  accessTitle: 'Neue Anfrage',
  accessBody: who => `${who} bittet um Zugang zu Camperwijzer.`,
  testTitle: 'Testbenachrichtigung',
  testBody: 'Benachrichtigungen funktionieren auf diesem Gerät.',

  eveningTitle: t => `Morgen: ${t}`,
  also: 'Außerdem: ',
  forecastTitle: legs => `Morgen Reisetag: ${legs}`,
  range: (a, b) => `${a} bis ${b}`,
  snowCm: n => `${n} cm Schnee`,
  noWarnings: 'Keine Wetterwarnungen.',
  warning: t => `Warnung: ${t}`,
  today: 'Heute',
  tomorrow: 'Morgen',
  tonight: 'Heute Abend und in der Nacht',
  onDay: (d, m) => `Am ${d}.${m}.`,
  codes: {
    unknown: 'Unbekannt', sunny: 'Sonnig', partly: 'Leicht bewölkt', cloudy: 'Bewölkt', rimeFog: 'Gefrierender Nebel', fog: 'Nebel',
    freezingRain: 'Glatteis', drizzle: 'Nieselregen', rain: 'Regen', snow: 'Schnee', showers: 'Schauer', thunder: 'Gewitter', mixed: 'Wechselhaft',
  },
};

const es: PushTexts = {
  due: {
    'vooraf-14': 'Faltan 2 semanas para la salida',
    'vooraf-7': 'Falta 1 semana para la salida',
    'vooraf-2': 'Salida en 2 días',
    inpakken: 'Salida mañana: a hacer el equipaje',
    vertrek: 'Salida en 2 horas',
    'aankomst-tussenstop': 'Llegada',
    'vertrek-tussenstop': 'Salida en 30 minutos',
    'aankomst-bestemming': 'Llegada',
    dagelijks: 'Revisión de la noche',
    'vertrek-bestemming': 'Salida en 2 horas',
    thuis: 'De vuelta en casa',
  },
  arrivedIn: s => `Llegada a ${s}`,
  name: {
    'vooraf-14': 'Antes del viaje (14 días)',
    'vooraf-7': 'Antes del viaje (7 días)',
    'vooraf-2': 'Antes del viaje (2 días)',
    inpakken: 'Equipaje',
    vertrek: 'Salida',
    'aankomst-tussenstop': 'Llegada',
    'vertrek-tussenstop': 'Salida',
    'aankomst-bestemming': 'Llegada',
    dagelijks: 'Revisión de la noche',
    'vertrek-bestemming': 'Salida',
    thuis: 'En casa',
  },
  nameAt: (k, name, stop) => (k.startsWith('aankomst') ? `Llegada a ${stop}` : k.startsWith('vertrek') ? `Salida de ${stop}` : `${name} · ${stop}`),
  tasks: n => plural(n, 'tarea', 'tareas'),
  andMore: n => ` y ${n} más`,
  firstTitle: (due, tasks) => `${due}: ${tasks} para ti`,
  reminderTitle: tasks => `Pendiente: ${tasks} para ti`,
  summaryTitle: tasks => `Pendiente: ${tasks}`,
  forgotOne: t => `¿Se te olvida algo? ${t}`,
  forgotMany: n => `¿Se te olvida algo? ${n} cosas aún sin recoger`,
  forgotOneBody: 'Acabas de salir. Toca para marcarlo.',
  profiles: { iedereen: 'Todos', ouders: 'Padres', chauffeur: 'Conductor', kinderen: 'Niños', keuken: 'Cocina' },

  gasTitle: 'Bombona de gas casi vacía — cámbiala o canjéala',
  gasEmptyNow: 'La bombona en uso probablemente esté vacía.',
  gasEmptyAt: w => `La bombona en uso probablemente se vacíe hacia ${w}.`,
  gasSpares: n => `${n === 1 ? 'Queda 1 bombona llena' : `Quedan ${n} bombonas llenas`}; después del cambio, toca «Bombona cambiada».`,
  gasNoSpares: 'No queda ninguna bombona de reserva llena.',
  gasSwapSteel: s => `El camping canjea bombonas de acero${s}.`,
  gasNoSwap: 'El camping no canjea bombonas: rellénala o compra una allí.',
  gasSwapAlu: s => `El camping canjea bombonas de aluminio${s}.`,
  gasSteelOnly: s => `El camping solo canjea bombonas de acero${s}: las de aluminio no se canjean; plantéate una de acero o gas en la parcela.`,
  gasAluRare: 'Las bombonas de aluminio rara vez se canjean: pregunta en el camping por rellenarla, una bombona de acero de canje o gas en la parcela.',

  maintOverdue: d => `vencido hace ${plural(d, 'día', 'días')}`,
  maintToday: 'vence hoy',
  maintIn: d => `vence en ${plural(d, 'día', 'días')}`,
  maintBody: 'Planifícalo con tiempo. Toca «Hecho» en la app cuando esté hecho.',
  maintMany: n => `Mantenimiento: ${n} puntos`,
  maintLabels: {
    apk: 'ITV', gaskeuring: 'Revisión del gas', dichtheid: 'Control de estanqueidad (medición de humedad)',
    onderhoud: 'Revisión del chasis', truma: 'Mantenimiento Truma', gasdrukregelaar: 'Cambiar regulador y mangueras de gas',
    banden: 'Cambiar neumáticos (antigüedad)', accu: 'Revisar la batería', brandblusser: 'Extintor',
    verbanddoos: 'Botiquín (caducidad)', hesjes: 'Chalecos reflectantes y triángulo',
  },

  accessTitle: 'Nueva solicitud',
  accessBody: who => `${who} solicita acceso a Camperwijzer.`,
  testTitle: 'Notificación de prueba',
  testBody: 'Las notificaciones funcionan en este dispositivo.',

  eveningTitle: t => `Mañana: ${t}`,
  also: 'También: ',
  forecastTitle: legs => `Mañana, día de viaje: ${legs}`,
  range: (a, b) => `${a} a ${b}`,
  snowCm: n => `${n} cm de nieve`,
  noWarnings: 'Sin avisos meteorológicos.',
  warning: t => `Aviso: ${t}`,
  today: 'Hoy',
  tomorrow: 'Mañana',
  tonight: 'Esta tarde y esta noche',
  onDay: (d, m) => `El ${d}/${m}`,
  codes: {
    unknown: 'Desconocido', sunny: 'Soleado', partly: 'Poco nuboso', cloudy: 'Nuboso', rimeFog: 'Niebla helada', fog: 'Niebla',
    freezingRain: 'Lluvia helada', drizzle: 'Llovizna', rain: 'Lluvia', snow: 'Nieve', showers: 'Chubascos', thunder: 'Tormenta', mixed: 'Variable',
  },
};

export const TEXTS: Record<Lang, PushTexts> = { nl, en, fr, de, es };
export const t = (lang: Lang): PushTexts => TEXTS[lang] ?? nl;

/** Same buckets as weatherCodeInfo (src/model/weather.ts). */
export function weatherCodeKey(code: number | null | undefined): WeatherCodeKey {
  if (code == null) return 'unknown';
  if (code === 0) return 'sunny';
  if (code <= 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return code === 48 ? 'rimeFog' : 'fog';
  if (code === 56 || code === 57 || code === 66 || code === 67) return 'freezingRain';
  if (code >= 51 && code <= 55) return 'drizzle';
  if (code >= 61 && code <= 65) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 80 && code <= 82) return 'showers';
  if (code >= 95) return 'thunder';
  return 'mixed';
}

export const weatherCodeText = (code: number | null | undefined, lang: Lang) => t(lang).codes[weatherCodeKey(code)];
