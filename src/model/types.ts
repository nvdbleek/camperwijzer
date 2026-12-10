/**
 * Camperwijzer data model (see DESIGN.md §3–§10).
 * This file is shared by the web app, the checklist engine and the Cloud Functions,
 * so it must stay free of browser- and Firebase-specific imports.
 */

/** Milliseconds since epoch (UTC). Firestore stores these as numbers. */
export type Millis = number;
/** Calendar date + local time as ISO string without zone, e.g. "2026-12-18T07:00". Interpreted in the trip's timezone. */
export type LocalDateTime = string;

import type { DocType } from './documents';

/* ---------------- Group, members, profiles ---------------- */

export interface Group {
  id: string;
  name: string;
  createdBy: string; // uid
  created: Millis;
  /** IANA timezone for home, e.g. "Europe/Amsterdam". */
  timezone: string;
}

export type MemberRole = 'beheerder' | 'lid' | 'kind';

/** App languages; Dutch is the default (src/i18n). */
export type AppLang = 'nl' | 'en' | 'fr' | 'de' | 'es';

export interface Member {
  uid: string;
  name: string;
  email: string;
  role: MemberRole;
  /** Profile ids this member belongs to (e.g. ["ouders","chauffeur"]). */
  profiles: string[];
  notifications: NotificationPrefs;
  joined: Millis;
  /** Language of the member's app (written by the member); pushes are sent in it. Missing = Dutch. */
  lang?: AppLang;
}

/**
 * Weather pushes the member can switch off: the evening forecast before a travel day, danger alerts on
 * the route, and wind/frost/snow at the stop where the family spends the night (DESIGN §7.5).
 */
export type WeatherNotice = 'weer-info' | 'weer-alarm' | 'weer-plek';

export interface NotificationPrefs {
  enabled: boolean;
  /** Moments (and weather notice kinds) the member does not want pushes for. */
  mutedMoments: (MomentKind | WeatherNotice)[];
  quietHours: { start: string; end: string } | null; // "22:00" / "07:00"
}

export interface Invite {
  email: string; // document id = lowercased email
  role: MemberRole;
  profiles: string[];
  invitedBy: string;
  created: Millis;
  /** Copied in so the invitee can see it before they can read the group. */
  groupName?: string;
  invitedByName?: string;
}

export interface Profile {
  id: string; // slug, e.g. "ouders"
  name: string;
  color: string; // css color
}

/** Profiles created with a new group. "iedereen" is implicit: every member is in it. */
export const DEFAULT_PROFILES: Profile[] = [
  { id: 'iedereen', name: 'Iedereen', color: '#5f6368' },
  { id: 'ouders', name: 'Ouders', color: '#1a73e8' },
  { id: 'chauffeur', name: 'Chauffeur', color: '#e37400' },
  { id: 'kinderen', name: 'Kinderen', color: '#188038' },
  { id: 'keuken', name: 'Keuken', color: '#a142f4' },
];

/* ---------------- Vehicle ---------------- */

export interface Vehicle {
  id: string;
  name: string; // e.g. "Carado I338"
  make: string;
  model: string;
  year: number;
  massKg: number; // technically permitted max mass
  emptyKg?: number; // mass in running order
  payloadKg?: number;
  lengthM?: number;
  widthM?: number;
  heightM?: number;
  bodyType?: 'integraal' | 'halfintegraal' | 'alkoof' | 'buscamper';
  chassis?: string; // base vehicle type, e.g. "Fiat Ducato" (never a chassis number)
  engine?: string; // e.g. "2.2 diesel, 140 pk"
  gears?: number;
  seats?: number; // permitted seats while driving (incl. driver)
  berths?: number; // standard berths
  freshWaterL?: number; // fresh water tank, total litres
  wasteWaterL?: number; // waste water tank, litres
  /** Id of the catalogue template it was prefilled from (src/features/vehicle/catalogue.ts). */
  templateId?: string;
  fuel: 'diesel' | 'benzine';
  gearbox: 'handmatig' | 'automaat';
  equipment: VehicleEquipment;
  maintenance: MaintenanceItem[];
  /** Breakdown assistance ("pechhulp"), shown during a trip (src/model/breakdown.ts). */
  breakdown?: VehicleBreakdown;
  /** One-time tasks (ContentItem.once) done for this camper: item key → where and when they were ticked. */
  onceDone?: Record<string, OnceDone>;
  /** Packing tasks (ContentItem.fixable) whose gear stays in the camper: left out of the packing list. */
  fixedGear?: string[];
}

/** A one-time task ticked on a trip; it no longer appears on other trips of the same camper. */
export interface OnceDone {
  tripId: string;
  at: Millis;
  by: string;
}

/**
 * Breakdown assistance of a vehicle. Numbers are prefilled from a preset (src/model/breakdown.ts) and
 * editable; never put real membership numbers in the repository (they live only in Firestore).
 */
export interface VehicleBreakdown {
  /** Preset id (BREAKDOWN_PRESETS), 'verzekering' or 'anders'. */
  provider: string;
  /** Display name; set from the preset, typed by the user for 'anders'. */
  name?: string;
  /** Number to call from abroad, international format, e.g. "+31 70 314 14 14". */
  phone: string;
  /** Number within the home country (optional). */
  phoneHome?: string;
  /** Membership or policy number (≤ 40). */
  membership?: string;
  note?: string; // ≤ 200
}

export interface VehicleEquipment {
  heating: 'combi-gas' | 'combi-e' | 'combi-diesel' | 'other';
  heatingElectricW?: number[]; // e.g. [900, 1800]
  gasBottles: { count: number; kg: number; material: 'staal' | 'alu' | 'composiet' };
  duoControl: boolean;
  eisEx: boolean;
  externalGasInlet: boolean;
  fridge: 'absorber' | 'compressor';
  battery: 'agm' | 'gel' | 'lithium';
  solar: boolean;
  bikeRackMaxKg?: number;
  awning: boolean;
  dropDownBed: boolean;
  tvSat: boolean;
  tyres3pmsf: boolean;
  snowChains: boolean;
  electricParkingBrake: boolean;
  insulatedWasteTank: boolean;
}

export interface MaintenanceItem {
  key: 'apk' | 'gaskeuring' | 'dichtheid' | 'onderhoud' | 'brandblusser' | string;
  label: string;
  due: string; // YYYY-MM-DD
  intervalMonths: number;
  lastDone?: string; // YYYY-MM-DD, set by "Gedaan"
}

/* ---------------- Trips & stops ---------------- */

export type Season = 'zomer' | 'winter' | 'tussen';
export type StopType = 'tussenstop' | 'bestemming';

export interface GeoPoint {
  lat: number;
  lng: number;
  radiusM?: number; // geofence radius, default 300
}

export interface SiteFacts {
  /** Campsite (reception, pitch) or motorhome site/aire (pay at a machine, usually no camping outside). Unset = unknown. */
  kind?: 'camping' | 'camperplaats';
  /** Amps at the pitch; 0 = no electricity. */
  amps?: number;
  metered?: boolean;
  pricePerKwh?: number;
  plug?: 'cee' | 'schuko' | 'onbekend';
  waterAtPitch?: boolean;
  waterAtPitchWinter?: boolean;
  drainAtPitch?: boolean;
  drainNote?: string; // e.g. "alleen zone E/F in de winter"
  /** Connected to the campsite's gas grid on the pitch ("aangesloten op het gasnet"): bottles are not used here. */
  pitchGas?: boolean;
  bottleExchange?: { steel: boolean; alu: boolean; sizesKg?: number[] };
  skiBus?: string;
  touristTaxPerAdultNight?: number;
  checkIn?: string; // "13:00"
  checkOut?: string; // "11:30"
  notes?: string;
  questions?: string[];
}

export interface Stop {
  id: string; // stable id, e.g. "s1"
  type: StopType;
  name: string;
  place?: string;
  country?: string; // ISO code, matches Country.code
  arrive: LocalDateTime;
  depart: LocalDateTime;
  location?: GeoPoint;
  site?: SiteFacts;
  /** How we heat at this stop (family choice). Unset = derived: gas+electric when the amps allow it (Combi E), else gas. */
  heating?: HeatingMode;
}

/** Heating at a stop: gas only, electric first with gas topping up (Combi E mix mode), or electric only. */
export type HeatingMode = 'gas' | 'gas-elektrisch' | 'elektrisch';

/**
 * Gas bottles during a trip (set by the family, see src/engine/gas.ts).
 * Without this field: all bottles full at departure, one in use from departure.
 */
export interface TripGas {
  /** Full spare bottles, NOT counting the one in use. */
  bottlesFull: number;
  /** Since when the bottle in use is in use (it was `startLevel` full then). Unset = trip departure. */
  inUseSince?: Millis;
  /** Fill level (0..1) of the bottle in use at `inUseSince`. Default 1 (full). */
  startLevel?: number;
  /** Last time a bottle was swapped ("Fles gewisseld"). */
  lastSwapAt?: Millis;
}

/**
 * Weight plan of a trip ("Gewicht en laadvermogen", src/engine/load.ts). Every field is optional:
 * a missing one uses the default from the engine (LOAD). Firestore: trips/{id}/load/plan (with `by`/`at`),
 * so the family shares it without touching the trip document.
 */
export interface TripLoad {
  /** Weight per adult / child (kg). */
  adultKg?: number;
  childKg?: number;
  /** Fresh water at departure (litres; 1 L = 1 kg). */
  waterL?: number;
  /** Fuel level at departure (0..100 %) and tank size (litres). */
  fuelPct?: number;
  tankL?: number;
  /** Full gas bottles on board (incl. the one in use) and the weight of one full bottle (kg). */
  bottles?: number;
  bottleKg?: number;
  /** Bikes on the carrier, weight per bike and of the carrier itself (kg). */
  bikes?: number;
  bikeKg?: number;
  carrierKg?: number;
  /** Clothes, food and drinks per person (kg). */
  luggageKg?: number;
  /** Camping gear: chairs, table, kitchen, hoses, tools (kg). */
  gearKg?: number;
  /** Options and accessories not in the mass in running order (factory options, fitted later). */
  fittedKg?: number;
  /** Own lines: skis, snow chains, … (≤ 6). */
  extras?: { label: string; kg: number }[];
}

/** The stored weight plan: who saved it last and when. */
export interface TripLoadDoc extends TripLoad {
  by: string;
  at: Millis;
}

/** Where the trip currently is (DESIGN §5.4). */
export type TripPhase =
  | { kind: 'voorbereiding' }
  | { kind: 'onderweg'; nextStopId: string | null }
  | { kind: 'op-stop'; stopId: string }
  | { kind: 'thuis' };

export interface Trip {
  id: string;
  name: string;
  vehicleId: string | null;
  season: Season;
  ski: boolean;
  countries: string[]; // route order
  people: { adults: number; children: number };
  depart: LocalDateTime;
  returnHome: LocalDateTime;
  timezone: string; // IANA tz used for LocalDateTime
  stops: Stop[];
  phase: TripPhase;
  /** Per-item overrides of the default profile: itemKey → assignee. */
  assignments: Record<string, Assignee>;
  /** Gas bottle state; absent = all full at departure. */
  gas?: TripGas;
  created: Millis;
  createdBy: string;
}

/* ---------------- Moments, content & checks ---------------- */

export type MomentKind =
  | 'vooraf-14'
  | 'vooraf-7'
  | 'vooraf-2'
  | 'inpakken'
  | 'vertrek'
  | 'aankomst-tussenstop'
  | 'vertrek-tussenstop'
  | 'aankomst-bestemming'
  | 'dagelijks'
  | 'vertrek-bestemming'
  | 'thuis';

/** A concrete moment in a trip: kind + (for stop moments) the stop, + (for daily) the date. */
export interface MomentRef {
  kind: MomentKind;
  stopId?: string;
  date?: string; // YYYY-MM-DD, only for 'dagelijks'
}

export type Assignee = { type: 'profile'; id: string } | { type: 'member'; uid: string };

/** Numeric comparison in a vehicle condition; fails when the value is unknown. */
export interface NumCompare {
  lt?: number;
  gt?: number;
}

/**
 * Presence check in a vehicle condition: `{set: true}` needs a non-empty value; `{set: false}` holds when the
 * value is missing or empty, also for a trip without a vehicle (e.g. {"breakdown.phone": {"set": false}}).
 */
export interface IsSet {
  set: boolean;
}

/** Condition on whether a content item applies (DESIGN §9.2). All given fields must match. */
export interface ItemCondition {
  season?: Season[];
  ski?: boolean;
  countries?: string[]; // any of these in the route
  stopType?: StopType[];
  /**
   * Dotted path into VehicleEquipment (or the Vehicle itself) → allowed values, e.g. {"heating":["combi-e"], "eisEx":[true]},
   * or a numeric comparison that needs a known number, e.g. {"bikeRackMaxKg":{"gt":0}}, {"massKg":{"lt":3501}},
   * or a presence check, e.g. {"breakdown.phone":{"set":true}}.
   */
  vehicle?: Record<string, (string | number | boolean)[] | NumCompare | IsSet>;
  /**
   * Conditions on the stop's SiteFacts, e.g. {"amps":{"lt":16}, "pitchGas":{"eq":true}}.
   * lt/gt/eq need a known value; `ne` also holds when the value is unknown (e.g. {"pitchGas":{"ne":true}}).
   */
  site?: Record<string, { lt?: number; gt?: number; eq?: string | number | boolean; ne?: string | number | boolean }>;
  /**
   * Only when a stop still lacks one of these SiteFacts (e.g. ["amps","plug"]): this stop, or on a non-stop moment
   * any stop that is not known to be a camperplaats. A trip without stops never matches.
   */
  siteUnknown?: string[];
  /**
   * Only when the vehicle has no due date for at least one of these maintenance items (src/model/maintenance.ts keys,
   * e.g. ["apk"]); also without a vehicle. With a date, the trip's maintenance note warns instead.
   */
  maintenanceUnknown?: string[];
  /**
   * Only when a stored travel document (src/model/documents.ts) is missing for at least one of these types:
   * none that belongs to this trip (its own, its camper's, or one for every trip) and is valid until the return
   * date. With `country`, only documents for that country count (vignettes). Unknown documents (kids, older
   * servers) count as missing.
   */
  documentMissing?: { types: DocType[]; country?: string };
  /** Only when the trip has children. */
  children?: boolean;
  /** Only when the weather forecast for this (travel) moment has one of these flags (src/model/weather.ts). */
  weather?: ('sneeuw' | 'gladheid' | 'storm')[];
  /**
   * Only when one of these route restrictions (src/data/restrictions.json ids) matches the trip, e.g. ["eurotunnel"]
   * (src/engine/restrictions.ts). Unknown restrictions (no matching computed) ≠ match.
   */
  restriction?: string[];
}

export type SourceKind = 'oude-app' | 'extern' | 'correctie' | 'eigen' | 'camping';

export interface Source {
  kind: SourceKind;
  checked: boolean;
  ref?: string; // URL or audit file name
  note?: string;
}

export interface ContentItem {
  key: string; // unique, slug
  moment: MomentKind;
  /** May contain vehicle placeholders like "{bikeRackMaxKg}" (filled in by listFor; see fillVehicleText). */
  text: string;
  detail?: string;
  profile: string; // default profile id
  pair?: string; // key of the counterpart item (put out ↔ take back)
  when?: ItemCondition;
  source?: Source;
  topic?: string; // Topic.id for "more info"
  urgent?: boolean; // bypasses quiet hours
  /** One-time per camper: once ticked on a trip it no longer appears on later trips (Vehicle.onceDone). */
  once?: boolean;
  /** Packing task for gear that can stay in the camper (Vehicle.fixedGear). */
  fixable?: boolean;
}

/** A checklist item as shown for a concrete moment. */
export interface ListItem {
  /** Firestore check id: `${momentKey}:${item.key}` (see momentKey()). */
  checkId: string;
  item: ContentItem;
  own: boolean;
  assignee: Assignee;
  /** True when the item is the take-back half of a pair whose put-out half was ticked. */
  mandatoryPair: boolean;
  /** Own item that comes from the group's recurring tasks ("Bij elke trip", RecurringItem), not from this trip. */
  recurring?: boolean;
}

export interface Check {
  done: boolean;
  by: string | null; // uid
  byName?: string;
  at: Millis | null;
  claimedBy?: string | null; // uid
  claimedName?: string | null;
}

/** Trip-specific own item (Firestore: trips/{id}/custom/{id}). */
export interface CustomItem {
  id: string;
  moment: MomentKind;
  text: string;
  profile: string;
  pairText?: string; // if set, a take-back item is generated at the matching departure moment
  stopId?: string; // limit to one stop
  created: Millis;
  createdBy: string;
}

/**
 * Recurring own task of the group ("Bij elke trip", Firestore: groups/{g}/customItems/{id}): a CustomItem
 * without stop binding that joins every trip's lists. A stop moment (e.g. 'aankomst-bestemming') applies at
 * every stop of that type. Same key as a trip item (`eigen-{id}`), so turning one into the other keeps its ticks.
 */
export type RecurringItem = Omit<CustomItem, 'stopId'>;

/* ---------------- Guide content ---------------- */

export type TopicCategory = 'basis' | 'zomer' | 'winter' | 'reis' | 'voertuig' | 'veiligheid';

export interface Video {
  url: string;
  title: string;
  lang: 'en' | 'nl' | 'de';
  channel?: string;
}

export interface Topic {
  id: string;
  cat: TopicCategory;
  icon: string;
  title: string;
  sum: string;
  intro: string;
  steps?: string[]; // may contain <b>…</b>
  tips?: string[];
  warn?: string;
  videos?: Video[];
  sources?: Source[];
  when?: ItemCondition;
}

export interface Country {
  code: string;
  name: string;
  eu: boolean;
  toll: string;
  alcohol: string;
  lights: string;
  winter: string;
  overnight: string;
  emergency?: string;
  extra?: string[];
  /** Pre-trip todo texts; become 'vooraf-14' items for trips through this country. */
  todo?: string[];
  winterTodo?: string[];
  sources?: Source[];
  updated?: string; // YYYY-MM-DD
}

/* ---------------- Notifications & events ---------------- */

export interface ScheduledMoment {
  ref: MomentRef;
  /** When the first notification is due (UTC millis). */
  at: Millis;
  /** When the moment is overdue → reminder/escalation (UTC millis). */
  remindAt: Millis;
}

export interface TripEvent {
  id: string;
  tripId: string;
  stopId: string | 'home';
  kind: 'enter' | 'exit';
  at: Millis;
  source: 'locatie' | 'knop' | 'planning';
  by: string | null;
}

export interface FcmToken {
  token: string;
  platform: 'web' | 'android';
  device?: string;
  lastSeen: Millis;
}
