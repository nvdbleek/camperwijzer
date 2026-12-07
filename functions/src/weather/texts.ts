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
  /** Staying at a stop, one warning per night: titles and advice sentences (rules.ts joins them). */
  stay: StayTexts;
  /** Autobahn framing; the German title and description stay as they come. */
  road: { plannedClosure: string; closure: string; notice: string; sep: string };
}

export interface StayTexts {
  windTitle(p: string, severe: boolean): string;
  frostTitle(p: string, severe: boolean): string;
  snowTitle(p: string, severe: boolean): string;
  gusts(kmh: number): string;
  /** Only with an awning on the vehicle. */
  awning: string;
  awningStorm: string;
  wind: string;
  storm: string;
  frost(c: string): string;
  heating: string;
  heatingSevere: string;
  /** Truma Combi heaters (combi-gas/-e/-diesel). */
  frostControl: string;
  waste: string;
  wasteInsulated: string;
  freshWater: string;
  gas: string;
  batteryLead: string;
  batteryLithium: string;
  snow(cm: string): string;
  snowRoof: string;
  snowSevere: string;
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
  stay: {
    windTitle: (p, x) => (x ? `Storm in ${p}` : `Harde wind in ${p}`),
    frostTitle: (p, x) => (x ? `Strenge vorst in ${p}` : `Vorst in ${p}`),
    snowTitle: (p, x) => (x ? `Zeer veel sneeuw in ${p}` : `Veel sneeuw in ${p}`),
    gusts: k => `Windstoten tot ${k} km/u.`,
    awning: 'Luifel inrollen of stevig vastzetten.',
    awningStorm: 'Luifel inrollen en ingerold laten.',
    wind: 'Losse spullen binnen, dakluiken dicht bij harde stoten.',
    storm: 'Dakluiken en ramen dicht, losse spullen binnen, niet onder bomen; zet de neus van de camper in de wind als het kan.',
    frost: c => `Tot ${c} °C.`,
    heating: 'Verwarming aan, ook als jullie weg zijn.',
    heatingSevere: 'Verwarming dag en nacht aan, ook als jullie weg zijn.',
    frostControl: 'Truma Combi: gaat de verwarming uit, dan laat de vorstbeveiligingsklep (FrostControl) de boiler leeglopen.',
    waste: 'Afvalwaterkraan open met een emmer eronder, zodat tank en kraan niet bevriezen.',
    wasteInsulated: 'Geïsoleerde afvalwatertank: verwarming aan houden en de tank op tijd legen.',
    freshWater: 'Houd het verse water in de verwarmde ruimte.',
    gas: 'Het gasverbruik ligt veel hoger: controleer het gaspeil en houd een volle reservefles klaar.',
    batteryLead: 'AGM-/gelaccu levert in de kou minder: laad op tijd bij en voorkom diep ontladen.',
    batteryLithium: 'Lithiumaccu: niet laden onder 0 °C tenzij hij verwarmd is; hij hoort in de warme ruimte.',
    snow: cm => `Tot ${cm} cm verse sneeuw.`,
    snowRoof: 'Sneeuw op tijd van het dak (gewicht), uitlaat en schoorsteen van de verwarming vrijhouden, ventilatie open.',
    snowSevere: 'Ook ’s nachts controleren: een dichte schoorsteen of uitlaat geeft kans op koolmonoxide.',
  },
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
  stay: {
    windTitle: (p, x) => (x ? `Gale in ${p}` : `Strong wind in ${p}`),
    frostTitle: (p, x) => (x ? `Severe frost in ${p}` : `Frost in ${p}`),
    snowTitle: (p, x) => (x ? `Very heavy snow in ${p}` : `Heavy snow in ${p}`),
    gusts: k => `Gusts up to ${k} km/h.`,
    awning: 'Retract the awning or tie it down firmly.',
    awningStorm: 'Retract the awning and keep it in.',
    wind: 'Bring loose items inside, close the roof vents in strong gusts.',
    storm: 'Close roof vents and windows, bring loose items inside, do not park under trees; turn the nose of the motorhome into the wind if you can.',
    frost: c => `Down to ${c} °C.`,
    heating: 'Keep the heating on, also when you are out.',
    heatingSevere: 'Keep the heating on day and night, also when you are out.',
    frostControl: 'Truma Combi: if the heating goes off, the frost protection valve (FrostControl) drains the boiler.',
    waste: 'Open the waste water valve with a bucket underneath so the tank and valve do not freeze.',
    wasteInsulated: 'Insulated waste water tank: keep the heating on and empty the tank in time.',
    freshWater: 'Keep the fresh water in the heated area.',
    gas: 'Gas consumption is much higher: check the gas level and keep a full spare bottle ready.',
    batteryLead: 'An AGM/gel battery delivers less in the cold: recharge in time and avoid deep discharge.',
    batteryLithium: 'Lithium battery: do not charge below 0 °C unless it is heated; it belongs in the warm area.',
    snow: cm => `Up to ${cm} cm of fresh snow.`,
    snowRoof: 'Clear the snow off the roof in time (weight), keep the heater exhaust and flue clear, keep the vents open.',
    snowSevere: 'Check at night too: a blocked flue or exhaust risks carbon monoxide.',
  },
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
  stay: {
    windTitle: (p, x) => (x ? `Tempête à ${p}` : `Vent fort à ${p}`),
    frostTitle: (p, x) => (x ? `Gel intense à ${p}` : `Gel à ${p}`),
    snowTitle: (p, x) => (x ? `Très fortes chutes de neige à ${p}` : `Fortes chutes de neige à ${p}`),
    gusts: k => `Rafales jusqu’à ${k} km/h.`,
    awning: 'Rentrez l’auvent ou fixez-le solidement.',
    awningStorm: 'Rentrez l’auvent et laissez-le rentré.',
    wind: 'Rentrez les objets non fixés, fermez les lanterneaux en cas de fortes rafales.',
    storm: 'Fermez lanterneaux et fenêtres, rentrez les objets non fixés, pas sous les arbres ; orientez l’avant du camping-car face au vent si possible.',
    frost: c => `Jusqu’à ${c} °C.`,
    heating: 'Laissez le chauffage allumé, même en votre absence.',
    heatingSevere: 'Laissez le chauffage allumé jour et nuit, même en votre absence.',
    frostControl: 'Truma Combi : si le chauffage s’arrête, la soupape antigel (FrostControl) vide le chauffe-eau.',
    waste: 'Ouvrez la vanne des eaux usées avec un seau dessous pour que le réservoir et la vanne ne gèlent pas.',
    wasteInsulated: 'Réservoir d’eaux usées isolé : laissez le chauffage allumé et videz-le à temps.',
    freshWater: 'Gardez l’eau propre dans l’espace chauffé.',
    gas: 'La consommation de gaz est bien plus élevée : contrôlez le niveau et gardez une bouteille de réserve pleine.',
    batteryLead: 'Une batterie AGM/gel fournit moins par temps froid : rechargez à temps et évitez la décharge profonde.',
    batteryLithium: 'Batterie lithium : ne pas charger sous 0 °C sauf si elle est chauffée ; elle doit être dans l’espace chauffé.',
    snow: cm => `Jusqu’à ${cm} cm de neige fraîche.`,
    snowRoof: 'Déneigez le toit à temps (poids), gardez la sortie et la cheminée du chauffage dégagées, aérations ouvertes.',
    snowSevere: 'Vérifiez aussi la nuit : une cheminée ou une sortie bouchée expose au monoxyde de carbone.',
  },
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
  stay: {
    windTitle: (p, x) => (x ? `Sturm in ${p}` : `Starker Wind in ${p}`),
    frostTitle: (p, x) => (x ? `Strenger Frost in ${p}` : `Frost in ${p}`),
    snowTitle: (p, x) => (x ? `Sehr viel Schnee in ${p}` : `Viel Schnee in ${p}`),
    gusts: k => `Böen bis ${k} km/h.`,
    awning: 'Markise einfahren oder fest abspannen.',
    awningStorm: 'Markise einfahren und eingefahren lassen.',
    wind: 'Lose Sachen reinholen, Dachluken bei starken Böen schließen.',
    storm: 'Dachluken und Fenster schließen, lose Sachen reinholen, nicht unter Bäumen stehen; stell das Wohnmobil wenn möglich mit der Nase in den Wind.',
    frost: c => `Bis ${c} °C.`,
    heating: 'Heizung anlassen, auch wenn ihr unterwegs seid.',
    heatingSevere: 'Heizung Tag und Nacht anlassen, auch wenn ihr unterwegs seid.',
    frostControl: 'Truma Combi: Geht die Heizung aus, entleert das Frostschutzventil (FrostControl) den Boiler.',
    waste: 'Abwasserhahn offen lassen und einen Eimer darunter stellen, damit Tank und Hahn nicht einfrieren.',
    wasteInsulated: 'Isolierter Abwassertank: Heizung anlassen und den Tank rechtzeitig leeren.',
    freshWater: 'Das Frischwasser im beheizten Bereich lassen.',
    gas: 'Der Gasverbrauch ist viel höher: prüf den Füllstand und halte eine volle Reserveflasche bereit.',
    batteryLead: 'Eine AGM-/Gelbatterie liefert bei Kälte weniger: rechtzeitig nachladen und Tiefentladung vermeiden.',
    batteryLithium: 'Lithiumbatterie: unter 0 °C nicht laden, außer sie ist beheizt; sie gehört in den warmen Bereich.',
    snow: cm => `Bis zu ${cm} cm Neuschnee.`,
    snowRoof: 'Schnee rechtzeitig vom Dach räumen (Gewicht), Abgasrohr und Kamin der Heizung freihalten, Lüftung offen.',
    snowSevere: 'Auch nachts kontrollieren: ein zugeschneiter Kamin oder Auspuff bedeutet Kohlenmonoxidgefahr.',
  },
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
  stay: {
    windTitle: (p, x) => (x ? `Temporal en ${p}` : `Viento fuerte en ${p}`),
    frostTitle: (p, x) => (x ? `Helada fuerte en ${p}` : `Helada en ${p}`),
    snowTitle: (p, x) => (x ? `Muchísima nieve en ${p}` : `Mucha nieve en ${p}`),
    gusts: k => `Rachas de hasta ${k} km/h.`,
    awning: 'Recoge el toldo o fíjalo bien.',
    awningStorm: 'Recoge el toldo y déjalo recogido.',
    wind: 'Guarda los objetos sueltos y cierra las claraboyas si hay rachas fuertes.',
    storm: 'Cierra claraboyas y ventanas, guarda los objetos sueltos, no aparques bajo árboles; si puedes, pon el morro de la autocaravana de cara al viento.',
    frost: c => `Hasta ${c} °C.`,
    heating: 'Deja la calefacción encendida, también cuando salgáis.',
    heatingSevere: 'Deja la calefacción encendida día y noche, también cuando salgáis.',
    frostControl: 'Truma Combi: si la calefacción se apaga, la válvula antihielo (FrostControl) vacía el calentador.',
    waste: 'Abre la llave de aguas grises con un cubo debajo para que el depósito y la llave no se congelen.',
    wasteInsulated: 'Depósito de aguas grises aislado: deja la calefacción encendida y vacíalo a tiempo.',
    freshWater: 'Mantén el agua limpia en la zona con calefacción.',
    gas: 'El consumo de gas es mucho mayor: revisa el nivel y ten lista una bombona de reserva llena.',
    batteryLead: 'Una batería AGM/gel rinde menos con frío: recárgala a tiempo y evita descargarla a fondo.',
    batteryLithium: 'Batería de litio: no la cargues por debajo de 0 °C salvo que esté calefactada; debe ir en la zona cálida.',
    snow: cm => `Hasta ${cm} cm de nieve nueva.`,
    snowRoof: 'Quita a tiempo la nieve del techo (peso), mantén libres la salida de gases y la chimenea de la calefacción, ventilación abierta.',
    snowSevere: 'Revísalo también de noche: una chimenea o salida tapada supone riesgo de monóxido de carbono.',
  },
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
