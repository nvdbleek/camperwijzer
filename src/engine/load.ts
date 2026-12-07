/**
 * Weight and payload of a trip ("Gewicht en laadvermogen", DESIGN §5.7). Pure, shared by the app and tests.
 *
 * Starting point is the vehicle's mass in running order (`Vehicle.emptyKg`). By EU 2021/535 (formerly
 * 1230/2012), as explained in the Carado/Sunlight owner's manual (04/26, ch. 3 and 17), that mass already includes:
 * the driver (75 kg), fuel tank 90 % full, the fresh water "driving fill" (20 L at Carado/Sunlight) and one
 * aluminium gas bottle filled 100 % (16 kg), plus oils, the boiler and a cable reel. Options fitted at the factory
 * and accessories added later are NOT in it, and the value itself has a legal tolerance of ±5 %.
 * The calculation adds what the family loads and corrects for what is already included.
 *
 * Sources of the defaults (checked December 2026):
 * - Running order: Carado owner's manual EN 04/26, "Mass in running order" and "Legal notes on weight-related information".
 * - Gas bottle tare: Alugas 11 kg aluminium 5.5 kg empty (Reimo, Fritz Berger: "Leergewicht 5,5 kg", "about 8 kg
 *   lighter than steel"); steel 11 kg propane 10.5–10.8 kg empty (Reimo, Westfalen "Tara 10.8 KG"), older bottles
 *   up to ± 13.5 kg; composite 10 kg 5.3 kg empty (ANWB gas bottle table, Benegas Light).
 * - E-bike ± 25 kg, bike carrier ± 10–15 kg: guide topic "fietsendrager".
 * - Fines and tolerances: ADAC "Wohnmobil überladen" (19.08.2026).
 */
import type { Trip, TripLoad, Vehicle } from '../model/types';

export const LOAD = {
  /** Conventional driver mass, already in the mass in running order. */
  DRIVER_KG: 75,
  /** Fresh water in the mass in running order ("Fahrfüllung", Carado/Sunlight: 20 L) and the advice for driving. */
  RUNNING_WATER_L: 20,
  /** Fuel level in the mass in running order. */
  RUNNING_FUEL_PCT: 90,
  /** One full aluminium 11 kg bottle (11 kg gas + 5 kg bottle) is in the mass in running order. */
  INCLUDED_BOTTLE_KG: 16,
  /** Tank size when unknown (Fiat Ducato standard tank). */
  TANK_L: 75,
  DIESEL_KG_PER_L: 0.84,
  PETROL_KG_PER_L: 0.75,
  /** Bottle tare as a fraction of the gas content (11 kg: alu 5.5, steel ± 12, composite ± 5.5). */
  TARE_PER_GAS_KG: { alu: 0.5, staal: 1.1, composiet: 0.55 } as Record<string, number>,
  ADULT_KG: 75,
  CHILD_KG: 35,
  /** Clothes, food and drinks, toiletries per person (estimate). */
  LUGGAGE_PER_PERSON_KG: 25,
  /** Camping gear: chairs, table, kitchen stuff, hoses, chocks, tools (estimate). */
  GEAR_KG: 50,
  /** Default weight per bike: an e-bike. */
  BIKE_KG: 25,
  /** Bike carrier itself (counts towards the rear-wall limit; its mass is an option of the vehicle). */
  CARRIER_KG: 12,
  /** "Tight" below this share of the max mass left (= the ±5 % tolerance of the mass in running order). */
  TIGHT_SHARE: 0.05,
  /** Driving licence B: max 3,500 kg. */
  LICENCE_B_KG: 3500,
  MAX_EXTRAS: 6,
} as const;

/** Preset extra lines the UI offers (label in the app language, kg default). */
export const LOAD_PRESETS = [
  { id: 'ski', kg: 8, perPerson: true },
  { id: 'chains', kg: 10 },
  { id: 'ramps', kg: 5 },
  { id: 'awning', kg: 8 },
  { id: 'bbq', kg: 6 },
  { id: 'kids', kg: 10 },
] as const;
export type LoadPresetId = (typeof LOAD_PRESETS)[number]['id'];

export type LoadStatus = 'ok' | 'krap' | 'te-zwaar' | 'onbekend';
export type RackStatus = 'geen' | 'ok' | 'te-zwaar' | 'onbekend';
export type LoadLineId = 'base' | 'fitted' | 'people' | 'water' | 'fuel' | 'gas' | 'bikes' | 'luggage' | 'gear' | 'extras';

export interface LoadLine { id: LoadLineId; kg: number }

export interface LoadAdvice {
  id: 'water' | 'gas' | 'steel' | 'bikes' | 'extras' | 'forward' | 'weighbridge';
  /** Kilos this saves, when it can be computed. */
  saveKg?: number;
}

export interface LoadResult {
  /** The load with every default filled in. */
  load: Required<Omit<TripLoad, 'extras'>> & { extras: NonNullable<TripLoad['extras']> };
  lines: LoadLine[];
  /** Persons on board (adults + children). */
  persons: number;
  totalKg: number | null;
  maxKg: number;
  /** Max mass − total (negative = over). */
  leftKg: number | null;
  status: LoadStatus;
  rack: { status: RackStatus; kg: number; maxKg: number | null };
  /** More persons than permitted seats. */
  seatsOver: boolean;
  advice: LoadAdvice[];
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/** Weight of one full bottle of the vehicle's type: gas content + tare by material. */
export function bottleFullKg(vehicle: Vehicle | null): number {
  const b = vehicle?.equipment?.gasBottles;
  if (!b || !b.kg) return LOAD.INCLUDED_BOTTLE_KG;
  const tare = LOAD.TARE_PER_GAS_KG[b.material] ?? LOAD.TARE_PER_GAS_KG.staal!;
  return Math.round((b.kg + b.kg * tare) * 2) / 2;
}

/** Mass in running order, or the max mass minus the payload when only that is known. */
export function runningOrderKg(vehicle: Vehicle | null): number | null {
  if (!vehicle) return null;
  if (vehicle.emptyKg && vehicle.emptyKg > 0) return vehicle.emptyKg;
  if (vehicle.payloadKg && vehicle.massKg) return vehicle.massKg - vehicle.payloadKg;
  return null;
}

type TripLike = Pick<Trip, 'people'>;

/** Defaults for a trip without a saved weight plan. */
export function defaultLoad(_trip: TripLike, vehicle: Vehicle | null): LoadResult['load'] {
  return {
    adultKg: LOAD.ADULT_KG,
    childKg: LOAD.CHILD_KG,
    waterL: Math.min(LOAD.RUNNING_WATER_L, vehicle?.freshWaterL ?? LOAD.RUNNING_WATER_L),
    fuelPct: 100,
    tankL: LOAD.TANK_L,
    bottles: vehicle?.equipment?.gasBottles?.count ?? 1,
    bottleKg: bottleFullKg(vehicle),
    // Bikes only on a summer/in-between trip with a carrier; the family sets the number.
    bikes: 0,
    bikeKg: LOAD.BIKE_KG,
    carrierKg: LOAD.CARRIER_KG,
    luggageKg: LOAD.LUGGAGE_PER_PERSON_KG,
    gearKg: LOAD.GEAR_KG,
    fittedKg: 0,
    extras: [],
  };
}

/** Saved plan merged over the defaults. */
export function resolveLoad(trip: TripLike, vehicle: Vehicle | null, plan?: TripLoad | null): LoadResult['load'] {
  const d = defaultLoad(trip, vehicle);
  const l: TripLoad = plan ?? {};
  const out = { ...d };
  for (const k of Object.keys(d) as (keyof typeof d)[]) {
    const v = l[k];
    if (v !== undefined && v !== null) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

/** Status for a total against a max mass. */
export function loadStatus(totalKg: number | null, maxKg: number): LoadStatus {
  if (totalKg === null || !(maxKg > 0)) return 'onbekend';
  const left = maxKg - totalKg;
  if (left < 0) return 'te-zwaar';
  if (left < maxKg * LOAD.TIGHT_SHARE) return 'krap';
  return 'ok';
}

/** The whole calculation: lines, total vs max mass, bike carrier, seats and advice. */
export function computeLoad(trip: TripLike, vehicle: Vehicle | null, plan?: TripLoad | null): LoadResult {
  const load = resolveLoad(trip, vehicle, plan);
  const adults = trip.people?.adults ?? 0;
  const children = trip.people?.children ?? 0;
  const persons = adults + children;
  const base = runningOrderKg(vehicle);
  const density = vehicle?.fuel === 'benzine' ? LOAD.PETROL_KG_PER_L : LOAD.DIESEL_KG_PER_L;
  const peopleKg = adults * load.adultKg + children * load.childKg;
  const extrasKg = load.extras.reduce((s, e) => s + (Number(e.kg) || 0), 0);

  const lines: LoadLine[] = [
    { id: 'base', kg: base ?? 0 },
    { id: 'fitted', kg: load.fittedKg },
    // The driver's 75 kg is in the running order already.
    { id: 'people', kg: persons > 0 ? peopleKg - LOAD.DRIVER_KG : 0 },
    { id: 'water', kg: load.waterL - LOAD.RUNNING_WATER_L },
    { id: 'fuel', kg: r1(((load.fuelPct - LOAD.RUNNING_FUEL_PCT) / 100) * load.tankL * density) },
    { id: 'gas', kg: r1(load.bottles * load.bottleKg - LOAD.INCLUDED_BOTTLE_KG) },
    { id: 'bikes', kg: load.bikes * load.bikeKg },
    { id: 'luggage', kg: persons * load.luggageKg },
    { id: 'gear', kg: load.gearKg },
    { id: 'extras', kg: extrasKg },
  ];
  const totalKg = base === null ? null : Math.round(lines.reduce((s, l) => s + l.kg, 0));
  const maxKg = vehicle?.massKg ?? 0;
  const status = loadStatus(totalKg, maxKg);
  const leftKg = totalKg === null || !maxKg ? null : maxKg - totalKg;

  const rackMax = vehicle?.equipment?.bikeRackMaxKg ?? null;
  const rackKg = load.bikes > 0 ? load.bikes * load.bikeKg + load.carrierKg : 0;
  const rack: LoadResult['rack'] = {
    kg: rackKg,
    maxKg: rackMax,
    status: load.bikes <= 0 ? 'geen' : !rackMax ? 'onbekend' : rackKg > rackMax ? 'te-zwaar' : 'ok',
  };
  const seatsOver = !!vehicle?.seats && persons > vehicle.seats;

  const advice: LoadAdvice[] = [];
  if (status === 'te-zwaar' || status === 'krap') {
    if (load.waterL > LOAD.RUNNING_WATER_L) advice.push({ id: 'water', saveKg: load.waterL - LOAD.RUNNING_WATER_L });
    if (load.bottles > 1) advice.push({ id: 'gas', saveKg: load.bottleKg });
    if (vehicle?.equipment?.gasBottles?.material === 'staal' && load.bottles > 0) {
      const alu = Math.round(vehicle.equipment.gasBottles.kg * (1 + LOAD.TARE_PER_GAS_KG.alu!) * 2) / 2;
      const save = r1((load.bottleKg - alu) * load.bottles);
      if (save > 0) advice.push({ id: 'steel', saveKg: save });
    }
    if (load.bikes > 0) advice.push({ id: 'bikes', saveKg: load.bikeKg });
    if (load.extras.length) advice.push({ id: 'extras' });
    advice.push({ id: 'forward' }, { id: 'weighbridge' });
  }

  return { load, lines, persons, totalKg, maxKg, leftKg, status, rack, seatsOver, advice };
}

/** Ranges per field, the same as firestore.rules (isValidTripLoad). */
export const LOAD_LIMITS: Record<Exclude<keyof TripLoad, 'extras'>, { max: number; int?: boolean }> = {
  adultKg: { max: 250 }, childKg: { max: 150 }, waterL: { max: 2000 }, fuelPct: { max: 100 }, tankL: { max: 500 },
  bottles: { max: 10, int: true }, bottleKg: { max: 100 }, bikes: { max: 8, int: true }, bikeKg: { max: 100 },
  carrierKg: { max: 100 }, luggageKg: { max: 200 }, gearKg: { max: 2000 }, fittedKg: { max: 5000 },
};
export const EXTRA_LABEL_MAX = 40;
export const EXTRA_KG_MAX = 500;

/** Make a plan fit the rules: numbers clamped (whole where needed), own lines trimmed, empty ones dropped. */
export function clampLoad(load: TripLoad): TripLoad {
  const out: TripLoad = {};
  for (const [k, lim] of Object.entries(LOAD_LIMITS) as [keyof typeof LOAD_LIMITS, { max: number; int?: boolean }][]) {
    const v = load[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const c = Math.min(lim.max, Math.max(0, v));
    out[k] = lim.int ? Math.round(c) : Math.round(c * 10) / 10;
  }
  if (load.extras) {
    out.extras = load.extras
      .map(e => ({ label: (e.label ?? '').trim().slice(0, EXTRA_LABEL_MAX), kg: Math.min(EXTRA_KG_MAX, Math.max(0, Math.round((Number(e.kg) || 0) * 10) / 10)) }))
      .filter(e => e.label)
      .slice(0, LOAD.MAX_EXTRAS);
  }
  return out;
}
