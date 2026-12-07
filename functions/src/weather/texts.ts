/**
 * Texts of the weather doc (warnings, leg and point labels) in all languages. Pure.
 * Dutch goes into the main fields (title/detail/label), the others into `tr` (src/model/weather.ts).
 */
import { num, TR_LANGS, type Lang, type TrLang } from '../i18n';

export interface WeatherTexts {
  /** Leg ends: `null` = home, '' = unnamed stop. */
  legLabel(from: string | null, to: string | null): string;
  /** Intermediate point on a leg towards `to` (`null` = home, '' = unnamed stop). */
  enRoute(to: string | null, k: number, n: number): string;
  stop: string;
  /** Fallback place name for a point on the road. */
  underway: string;
  /** " (o.a. Skidorp, ± 800 m)" after a snow amount. */
  where(label: string, elevation: number | null): string;
  snowHeavy: { title: string; detail(cm: string, where: string): string };
  snow: { title: string; amount(cm: string | null): string; detail(amount: string, where: string): string };
  ice: { title: string; detail: string };
  slippery: { title: string; detail(temp: string | null): string };
  windHeavy: { title: string; detail(kmh: number): string };
  wind: { title: string; detail(kmh: number): string };
  atWintry: string;
  atInfo: string;
  atDetail: string;
  staySnow: { title(p: string): string; detail(cm: string): string };
  stayFrost: { title(p: string): string; detail(c: string): string };
  stayWind: { title(p: string): string; detail(kmh: number): string };
  /** Autobahn framing; the German title and description stay as they come. */
  road: { plannedClosure: string; closure: string; notice: string; sep: string };
}

const m = (elevation: number | null) => (elevation != null ? `, ± ${Math.round(elevation)} m` : '');

const nl: WeatherTexts = {
  legLabel: (from, to) => `${from || 'Thuis'} → ${to === null ? 'thuis' : to || 'stop'}`,
  enRoute: (to, k, n) => `Onderweg naar ${to === null ? 'huis' : to || 'volgende stop'} (${k}/${n})`,
  stop: 'Stop',
  underway: 'onderweg',
  where: (label, e) => ` (o.a. ${label}${m(e)})`,
  snowHeavy: { title: 'Veel sneeuw op de route', detail: (cm, w) => `Tot ${cm} cm verse sneeuw${w}. Kettingen klaarleggen, ruim extra reistijd, overweeg later te vertrekken.` },
  snow: { title: 'Sneeuw op de route', amount: cm => (cm ? `Tot ${cm} cm sneeuw` : 'Sneeuwval'), detail: (a, w) => `${a}${w}. Winterbanden, kettingen bij de hand, extra reistijd.` },
  ice: { title: 'IJzel op de route', detail: 'Onderkoelde regen voorspeld: spiegelglad. Stel de rit uit als het kan.' },
  slippery: { title: 'Kans op gladheid', detail: c => `Neerslag bij ${c ?? 'temperaturen rond het vriespunt'}: bevriezende natte wegen mogelijk.` },
  windHeavy: { title: 'Zware windstoten', detail: k => `Windstoten tot ${k} km/u: gevaarlijk voor een camper. Rijden afraden op open stukken en bruggen.` },
  wind: { title: 'Harde windstoten', detail: k => `Windstoten tot ${k} km/u: rustig rijden, let op bruggen en open stukken.` },
  atWintry: 'Oostenrijk: winterbanden verplicht, kettingen mogelijk',
  atInfo: 'Oostenrijk: situatieve winteruitrustingsplicht',
  atDetail: 'Van 1 november tot 15 april zijn bij sneeuw, sneeuwmodder of ijs winterbanden verplicht (min. 4 mm profiel). '
    + 'Bij het bord "Schneeketten" moeten kettingen op de aandrijfwielen. Live: ÖAMTC en ASFINAG.',
  staySnow: { title: p => `Veel sneeuw in ${p}`, detail: cm => `Tot ${cm} cm: sneeuw op tijd van het dak, schoorsteen en ventilatie vrijhouden.` },
  stayFrost: { title: p => `Strenge vorst in ${p}`, detail: c => `Tot ${c} °C: verwarming aan houden, waterleidingen en accu in de gaten.` },
  stayWind: { title: p => `Harde wind in ${p}`, detail: k => `Windstoten tot ${k} km/u: luifel in, losse spullen binnen.` },
  road: { plannedClosure: 'Geplande afsluiting', closure: 'Afsluiting', notice: 'Melding', sep: ': ' },
};

const en: WeatherTexts = {
  legLabel: (from, to) => `${from || 'Home'} → ${to === null ? 'home' : to || 'stop'}`,
  enRoute: (to, k, n) => `${to === null ? 'On the way home' : `On the way to ${to || 'the next stop'}`} (${k}/${n})`,
  stop: 'Stop',
  underway: 'en route',
  where: (label, e) => ` (including ${label}${m(e)})`,
  snowHeavy: { title: 'Heavy snow on the route', detail: (cm, w) => `Up to ${cm} cm of fresh snow${w}. Get the snow chains ready, allow plenty of extra time, consider leaving later.` },
  snow: { title: 'Snow on the route', amount: cm => (cm ? `Up to ${cm} cm of snow` : 'Snowfall'), detail: (a, w) => `${a}${w}. Winter tyres, chains at hand, extra travel time.` },
  ice: { title: 'Freezing rain on the route', detail: 'Freezing rain forecast: roads like glass. Postpone the drive if you can.' },
  slippery: { title: 'Risk of icy roads', detail: c => `Precipitation at ${c ?? 'temperatures around freezing'}: wet roads may freeze.` },
  windHeavy: { title: 'Severe gusts', detail: k => `Gusts up to ${k} km/h: dangerous for a motorhome. Avoid driving on exposed stretches and bridges.` },
  wind: { title: 'Strong gusts', detail: k => `Gusts up to ${k} km/h: drive calmly, take care on bridges and exposed stretches.` },
  atWintry: 'Austria: winter tyres required, chains possible',
  atInfo: 'Austria: winter equipment required depending on conditions',
  atDetail: 'From 1 November to 15 April, winter tyres (min. 4 mm tread) are required in snow, slush or ice. '
    + 'Where the "Schneeketten" sign is shown, chains must be fitted to the drive wheels. Live: ÖAMTC and ASFINAG.',
  staySnow: { title: p => `Heavy snow in ${p}`, detail: cm => `Up to ${cm} cm: clear the snow off the roof in time, keep the flue and vents clear.` },
  stayFrost: { title: p => `Severe frost in ${p}`, detail: c => `Down to ${c} °C: keep the heating on, keep an eye on the water pipes and battery.` },
  stayWind: { title: p => `Strong wind in ${p}`, detail: k => `Gusts up to ${k} km/h: retract the awning, bring loose items inside.` },
  road: { plannedClosure: 'Planned closure', closure: 'Closure', notice: 'Notice', sep: ': ' },
};

const fr: WeatherTexts = {
  legLabel: (from, to) => `${from || 'Maison'} → ${to === null ? 'maison' : to || 'étape'}`,
  enRoute: (to, k, n) => `${to === null ? 'En route vers la maison' : `En route vers ${to || 'l’étape suivante'}`} (${k}/${n})`,
  stop: 'Étape',
  underway: 'en route',
  where: (label, e) => ` (notamment ${label}${m(e)})`,
  snowHeavy: { title: 'Fortes chutes de neige sur le trajet', detail: (cm, w) => `Jusqu’à ${cm} cm de neige fraîche${w}. Préparez les chaînes, prévoyez beaucoup de temps en plus, envisagez de partir plus tard.` },
  snow: { title: 'Neige sur le trajet', amount: cm => (cm ? `Jusqu’à ${cm} cm de neige` : 'Chutes de neige'), detail: (a, w) => `${a}${w}. Pneus hiver, chaînes à portée de main, temps de trajet supplémentaire.` },
  ice: { title: 'Pluie verglaçante sur le trajet', detail: 'Pluie verglaçante prévue : routes très glissantes. Reportez le trajet si possible.' },
  slippery: { title: 'Risque de verglas', detail: c => `Précipitations ${c ? `à ${c}` : 'avec des températures proches de zéro'} : les routes mouillées peuvent geler.` },
  windHeavy: { title: 'Très fortes rafales', detail: k => `Rafales jusqu’à ${k} km/h : dangereux pour un camping-car. Évitez de rouler sur les tronçons exposés et les ponts.` },
  wind: { title: 'Fortes rafales', detail: k => `Rafales jusqu’à ${k} km/h : roulez calmement, attention aux ponts et aux tronçons exposés.` },
  atWintry: 'Autriche : pneus hiver obligatoires, chaînes possibles',
  atInfo: 'Autriche : équipement hiver obligatoire selon les conditions',
  atDetail: 'Du 1er novembre au 15 avril, les pneus hiver (profil min. 4 mm) sont obligatoires en cas de neige, de neige fondue ou de verglas. '
    + 'Au panneau « Schneeketten », les chaînes doivent être montées sur les roues motrices. En direct : ÖAMTC et ASFINAG.',
  staySnow: { title: p => `Fortes chutes de neige à ${p}`, detail: cm => `Jusqu’à ${cm} cm : déneigez le toit à temps, gardez la cheminée et les aérations dégagées.` },
  stayFrost: { title: p => `Gel intense à ${p}`, detail: c => `Jusqu’à ${c} °C : laissez le chauffage allumé, surveillez les conduites d’eau et la batterie.` },
  stayWind: { title: p => `Vent fort à ${p}`, detail: k => `Rafales jusqu’à ${k} km/h : rentrez l’auvent et les objets non fixés.` },
  road: { plannedClosure: 'Fermeture prévue', closure: 'Fermeture', notice: 'Info trafic', sep: ' : ' },
};

const de: WeatherTexts = {
  legLabel: (from, to) => `${from || 'Zuhause'} → ${to === null ? 'Zuhause' : to || 'Halt'}`,
  enRoute: (to, k, n) => `${to === null ? 'Unterwegs nach Hause' : to ? `Unterwegs nach ${to}` : 'Unterwegs zum nächsten Halt'} (${k}/${n})`,
  stop: 'Halt',
  underway: 'unterwegs',
  where: (label, e) => ` (u. a. ${label}${m(e)})`,
  snowHeavy: { title: 'Viel Schnee auf der Strecke', detail: (cm, w) => `Bis zu ${cm} cm Neuschnee${w}. Schneeketten bereitlegen, viel zusätzliche Fahrzeit einplanen, überleg dir, später loszufahren.` },
  snow: { title: 'Schnee auf der Strecke', amount: cm => (cm ? `Bis zu ${cm} cm Schnee` : 'Schneefall'), detail: (a, w) => `${a}${w}. Winterreifen, Ketten griffbereit, zusätzliche Fahrzeit.` },
  ice: { title: 'Glatteis auf der Strecke', detail: 'Gefrierender Regen vorhergesagt: spiegelglatt. Verschieb die Fahrt, wenn es geht.' },
  slippery: { title: 'Glättegefahr', detail: c => `Niederschlag bei ${c ?? 'Temperaturen um den Gefrierpunkt'}: nasse Straßen können überfrieren.` },
  windHeavy: { title: 'Schwere Sturmböen', detail: k => `Böen bis ${k} km/h: gefährlich für ein Wohnmobil. Auf offenen Strecken und Brücken besser nicht fahren.` },
  wind: { title: 'Starke Böen', detail: k => `Böen bis ${k} km/h: ruhig fahren, Vorsicht auf Brücken und offenen Strecken.` },
  atWintry: 'Österreich: Winterreifen Pflicht, Ketten möglich',
  atInfo: 'Österreich: situative Winterausrüstungspflicht',
  atDetail: 'Vom 1. November bis 15. April sind bei Schnee, Schneematsch oder Eis Winterreifen Pflicht (mind. 4 mm Profil). '
    + 'Beim Schild „Schneeketten“ müssen Ketten auf die Antriebsräder. Live: ÖAMTC und ASFINAG.',
  staySnow: { title: p => `Viel Schnee in ${p}`, detail: cm => `Bis zu ${cm} cm: Schnee rechtzeitig vom Dach räumen, Kamin und Lüftung freihalten.` },
  stayFrost: { title: p => `Strenger Frost in ${p}`, detail: c => `Bis ${c} °C: Heizung anlassen, Wasserleitungen und Batterie im Auge behalten.` },
  stayWind: { title: p => `Starker Wind in ${p}`, detail: k => `Böen bis ${k} km/h: Markise einfahren, lose Sachen reinholen.` },
  road: { plannedClosure: 'Geplante Sperrung', closure: 'Sperrung', notice: 'Meldung', sep: ': ' },
};

const es: WeatherTexts = {
  legLabel: (from, to) => `${from || 'Casa'} → ${to === null ? 'casa' : to || 'parada'}`,
  enRoute: (to, k, n) => `${to === null ? 'De camino a casa' : `De camino a ${to || 'la siguiente parada'}`} (${k}/${n})`,
  stop: 'Parada',
  underway: 'en ruta',
  where: (label, e) => ` (entre otros, ${label}${m(e)})`,
  snowHeavy: { title: 'Mucha nieve en la ruta', detail: (cm, w) => `Hasta ${cm} cm de nieve nueva${w}. Ten las cadenas preparadas, calcula mucho tiempo extra y plantéate salir más tarde.` },
  snow: { title: 'Nieve en la ruta', amount: cm => (cm ? `Hasta ${cm} cm de nieve` : 'Nevadas'), detail: (a, w) => `${a}${w}. Neumáticos de invierno, cadenas a mano, tiempo de viaje extra.` },
  ice: { title: 'Lluvia helada en la ruta', detail: 'Se prevé lluvia engelante: carreteras como una pista de hielo. Aplaza el viaje si puedes.' },
  slippery: { title: 'Riesgo de hielo en la calzada', detail: c => `Precipitación con ${c ?? 'temperaturas cercanas a cero'}: las carreteras mojadas pueden helarse.` },
  windHeavy: { title: 'Rachas de viento muy fuertes', detail: k => `Rachas de hasta ${k} km/h: peligroso para una autocaravana. Mejor no circular por tramos expuestos ni puentes.` },
  wind: { title: 'Rachas de viento fuertes', detail: k => `Rachas de hasta ${k} km/h: conduce con calma y ten cuidado en puentes y tramos expuestos.` },
  atWintry: 'Austria: neumáticos de invierno obligatorios, posibles cadenas',
  atInfo: 'Austria: equipamiento de invierno obligatorio según las condiciones',
  atDetail: 'Del 1 de noviembre al 15 de abril, con nieve, aguanieve o hielo son obligatorios los neumáticos de invierno (mín. 4 mm de dibujo). '
    + 'Con la señal «Schneeketten» hay que poner cadenas en las ruedas motrices. En directo: ÖAMTC y ASFINAG.',
  staySnow: { title: p => `Mucha nieve en ${p}`, detail: cm => `Hasta ${cm} cm: quita a tiempo la nieve del techo y mantén libres la chimenea y la ventilación.` },
  stayFrost: { title: p => `Helada fuerte en ${p}`, detail: c => `Hasta ${c} °C: deja la calefacción encendida y vigila las tuberías de agua y la batería.` },
  stayWind: { title: p => `Viento fuerte en ${p}`, detail: k => `Rachas de hasta ${k} km/h: recoge el toldo y guarda los objetos sueltos.` },
  road: { plannedClosure: 'Cierre previsto', closure: 'Cierre', notice: 'Aviso', sep: ': ' },
};

export const WEATHER_TEXTS: Record<Lang, WeatherTexts> = { nl, en, fr, de, es };

/** Dutch result + `tr` for the other languages. */
export function inAllLangs<T>(make: (T: WeatherTexts, lang: Lang) => T): { nl: T; tr: Record<TrLang, T> } {
  return {
    nl: make(nl, 'nl'),
    tr: Object.fromEntries(TR_LANGS.map(l => [l, make(WEATHER_TEXTS[l], l)])) as Record<TrLang, T>,
  };
}

export { num };
