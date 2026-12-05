/**
 * Gas usage estimate (DESIGN §5.5). Pure: used by the gas card in the app and by the 15-minute tick
 * in the Cloud Functions (reminder "Gasfles bijna leeg").
 *
 * Model, hour by hour over the trip:
 * - Where are we? Before departure / after coming home: no gas. At a stop (planned times, corrected by
 *   the trip phase from "now" on): that stop's heating mode. Between stops: driving.
 * - Outdoor temperature per hour: a daily curve between min and max (coldest at 04:00), from the trip's
 *   weather data when given, else season defaults (Alps colder).
 * - Heat demand = heat loss × (balance temperature − outdoor). Gas covers what the electric element
 *   (Combi E: 900/1800 W, limited by the pitch's amps) does not.
 * - Plus cooking, hot water (gas mode only) and the absorber fridge on gas at stops without power.
 * - Connected to the gas grid on the pitch (SiteFacts.pitchGas): the bottles are not used at that stop.
 *
 * Calibration (gas only, ~7 m integrated, Truma Combi 6): ≈ 1.3 kg/day at +10 °C, ≈ 2.7 at 0 °C,
 * ≈ 4.1 at −10 °C (incl. cooking and hot water). All numbers are in GAS / SEASON_TEMPS: tune there.
 */
import type { HeatingMode, Millis, Season, Stop, Trip, TripGas, Vehicle } from '../model/types';
import { DAY, HOUR, isValidLocal, localToUtc, wallClock } from './time';
import type { TripWeather } from '../model/weather';

/* ---------------- Tunable assumptions ---------------- */

export const GAS = {
  /** Propane: usable energy per kg (lower heating value ≈ 12.8 kWh/kg). */
  KWH_PER_KG: 12.8,
  /** Truma Combi gas burner efficiency. */
  BURNER_EFFICIENCY: 0.9,
  /**
   * Heat loss of a ~7 m integrated motorhome in kW per K (≈ 67 W/K; winter-proofed, insulated
   * windscreen cover). Gives ≈ 1.2 kW average at 0 °C outside.
   */
  HEAT_LOSS_KW_PER_K: 0.067,
  /** Outdoor temperature at which no heating is needed (≈ 21 °C inside minus gains from people, devices, sun). */
  BALANCE_TEMP_C: 18,
  /** Cooking (hob) per day. */
  COOKING_KG_PER_DAY: 0.08,
  /** Hot water (Combi boiler) per day when it runs on gas; on 230 V in the electric modes. */
  HOT_WATER_KG_PER_DAY: 0.1,
  /** Absorber fridge on gas, only at a stop without campsite power (on 12 V while driving). */
  FRIDGE_KG_PER_DAY: 0.3,
  /** While driving the engine heats the cab; the Combi on gas keeps the living area warm: share of the heat demand. */
  DRIVING_HEAT_FACTOR: 0.5,
  /** Watts of the pitch's supply kept free for fridge, charger, kettle… before choosing 900 or 1800 W. */
  RESERVED_W: 450,
  VOLTS: 230,
  /** Combi E electric steps when the vehicle profile does not list them. */
  DEFAULT_ELECTRIC_W: [900, 1800] as readonly number[],
  /** Coldest hour of the daily temperature curve (local time); warmest is 12 h later. */
  COLDEST_HOUR: 4,
  /** Never simulate further ahead than this. */
  HORIZON_DAYS: 60,
} as const;

export interface DayTemp { min: number; max: number }
/** Local date "YYYY-MM-DD" → min/max °C (e.g. from the trip's weather docs). */
export type DailyTemps = Record<string, DayTemp>;

/**
 * Daily temperatures for the gas estimate from the trip's weather doc: per date the forecast of the
 * stop where the camper spends that day (arrive date ≤ date < depart date); dates without such a stop
 * (travel days, before departure) take the coldest stop forecast of that date. Unknown dates are left
 * out, so the estimate falls back to season defaults there.
 */
export function tempsFromWeather(trip: Pick<Trip, 'stops'>, weather: Pick<TripWeather, 'points'> | null | undefined): DailyTemps {
  const out: DailyTemps = {};
  if (!weather?.points?.length) return out;
  const stopPoints = weather.points.filter(p => p.kind === 'stop' && p.stopId);
  const dayOf = (stopId: string, date: string) =>
    stopPoints.find(p => p.stopId === stopId)?.days.find(d => d.date === date && d.min != null && d.max != null);
  const dates = new Set(stopPoints.flatMap(p => p.days.map(d => d.date)));
  for (const date of dates) {
    const here = trip.stops.find(s => s.arrive.slice(0, 10) <= date && date < s.depart.slice(0, 10));
    const d = here ? dayOf(here.id, date) : undefined;
    if (d) { out[date] = { min: d.min!, max: d.max! }; continue; }
    const all = stopPoints.map(p => p.days.find(x => x.date === date)).filter(x => x && x.min != null && x.max != null);
    if (all.length) out[date] = { min: Math.min(...all.map(x => x!.min!)), max: Math.min(...all.map(x => x!.max!)) };
  }
  return out;
}

/** Countries where a stop counts as "in the Alps" for the season defaults. */
export const ALPINE_COUNTRIES = ['AT', 'CH', 'LI'];

/** Fallback min/max °C per season when there is no weather data. */
export const SEASON_TEMPS: Record<Season, { alpine: DayTemp; other: DayTemp }> = {
  winter: { alpine: { min: -5, max: 3 }, other: { min: -1, max: 6 } },
  tussen: { alpine: { min: 1, max: 11 }, other: { min: 5, max: 14 } },
  zomer: { alpine: { min: 9, max: 22 }, other: { min: 13, max: 25 } },
};

/* ---------------- Heating mode & power ---------------- */

type VehicleLite = Pick<Vehicle, 'equipment'>;

/** Electric heating steps of the vehicle (only Truma Combi E), ascending. */
export function electricStepsW(vehicle: VehicleLite | null): number[] {
  const eq = vehicle?.equipment;
  if (!eq || eq.heating !== 'combi-e') return [];
  const w = eq.heatingElectricW?.length ? eq.heatingElectricW : GAS.DEFAULT_ELECTRIC_W;
  return [...w].filter(x => x > 0).sort((a, b) => a - b);
}

/** Electric heating power usable at a stop: the largest step that fits the amps (unknown amps → largest step). */
export function electricW(stop: Pick<Stop, 'site'>, vehicle: VehicleLite | null): number {
  const steps = electricStepsW(vehicle);
  if (!steps.length) return 0;
  const amps = stop.site?.amps;
  if (amps == null) return steps[steps.length - 1]!;
  const available = amps * GAS.VOLTS - GAS.RESERVED_W;
  return steps.filter(w => w <= available).pop() ?? 0;
}

/**
 * Heating mode at a stop: the family's choice, else gas+electric when the amps are known and allow
 * an electric step, else gas. Vehicles without electric heating always heat on gas.
 */
export function heatingModeOf(stop: Pick<Stop, 'site' | 'heating'>, vehicle: VehicleLite | null): HeatingMode {
  if (!electricStepsW(vehicle).length) return 'gas';
  if (stop.heating) return stop.heating;
  return stop.site?.amps != null && electricW(stop, vehicle) > 0 ? 'gas-elektrisch' : 'gas';
}

/** Campsite power at the stop: known amps > 0, or (unknown) assumed at a destination, not at a stopover. */
export const hasPower = (stop: Pick<Stop, 'site' | 'type'>) =>
  stop.site?.amps != null ? stop.site.amps > 0 : stop.type === 'bestemming';

/* ---------------- Where are we ---------------- */

export type Where = { kind: 'thuis' } | { kind: 'onderweg' } | { kind: 'stop'; stop: Stop };

interface Timeline {
  depart: Millis;
  end: Millis;
  stops: { stop: Stop; arrive: Millis; depart: Millis }[];
}

function timeline(trip: Trip, tz: string): Timeline | null {
  if (!isValidLocal(trip.depart) || !isValidLocal(trip.returnHome)) return null;
  const stops = (trip.stops ?? [])
    .filter(s => isValidLocal(s.arrive) && isValidLocal(s.depart))
    .map(s => ({ stop: s, arrive: localToUtc(s.arrive, tz), depart: localToUtc(s.depart, tz) }));
  return { depart: localToUtc(trip.depart, tz), end: localToUtc(trip.returnHome, tz), stops };
}

/** Planned position, corrected by the trip phase for times from `now` on (early/late arrival or departure). */
function whereAt(trip: Trip, tl: Timeline, t: Millis, now: Millis): Where {
  const phase = trip.phase ?? { kind: 'voorbereiding' };
  if (t >= now) {
    if (phase.kind === 'thuis') return { kind: 'thuis' };
    if (phase.kind === 'op-stop') {
      const s = tl.stops.find(x => x.stop.id === phase.stopId);
      if (s && t < s.depart) return { kind: 'stop', stop: s.stop };
    }
    if (phase.kind === 'onderweg') {
      const next = tl.stops.find(x => x.stop.id === phase.nextStopId);
      if (next && t < next.arrive) return { kind: 'onderweg' };
      if (!phase.nextStopId && t < tl.end) return { kind: 'onderweg' };
    }
  }
  if (t < tl.depart || t >= tl.end) return { kind: 'thuis' };
  const s = tl.stops.find(x => t >= x.arrive && t < x.depart);
  return s ? { kind: 'stop', stop: s.stop } : { kind: 'onderweg' };
}

/* ---------------- Rates ---------------- */

/** Season default for a stop's country (or outside the Alps). */
export function seasonTemp(season: Season, country?: string): DayTemp {
  const s = SEASON_TEMPS[season] ?? SEASON_TEMPS.winter;
  return country && ALPINE_COUNTRIES.includes(country) ? s.alpine : s.other;
}

/** Outdoor temperature in an hour of the day on a sine between min and max. */
export function hourTemp(day: DayTemp, hour: number): number {
  const mean = (day.min + day.max) / 2;
  const amp = (day.max - day.min) / 2;
  return mean - amp * Math.cos((2 * Math.PI * (hour - GAS.COLDEST_HOUR)) / 24);
}

/** Heat demand in kW at an outdoor temperature. */
export const heatDemandKw = (tempC: number) => GAS.HEAT_LOSS_KW_PER_K * Math.max(0, GAS.BALANCE_TEMP_C - tempC);

const kgPerKwh = () => 1 / (GAS.KWH_PER_KG * GAS.BURNER_EFFICIENCY);

/** Gas from the bottles in kg per hour at a place and outdoor temperature. */
export function kgPerHour(where: Where, tempC: number, vehicle: VehicleLite | null): number {
  if (where.kind === 'thuis') return 0;
  const demand = heatDemandKw(tempC);
  if (where.kind === 'onderweg') {
    return demand * GAS.DRIVING_HEAT_FACTOR * kgPerKwh() + (GAS.COOKING_KG_PER_DAY + GAS.HOT_WATER_KG_PER_DAY) / 24;
  }
  const stop = where.stop;
  if (stop.site?.pitchGas) return 0;
  const mode = heatingModeOf(stop, vehicle);
  const elecKw = mode === 'gas' ? 0 : mode === 'elektrisch' ? Infinity : electricW(stop, vehicle) / 1000;
  const gasHeat = Math.max(0, demand - elecKw);
  const fridge = vehicle?.equipment.fridge === 'absorber' && !hasPower(stop) ? GAS.FRIDGE_KG_PER_DAY : 0;
  const daily = GAS.COOKING_KG_PER_DAY + (mode === 'gas' ? GAS.HOT_WATER_KG_PER_DAY : 0) + fridge;
  return gasHeat * kgPerKwh() + daily / 24;
}

/** Gas per day for a whole day at a stop (sum of the hourly curve). Handy for tests and the explanation. */
export function kgPerDay(where: Where, day: DayTemp, vehicle: VehicleLite | null): number {
  let kg = 0;
  for (let h = 0; h < 24; h++) kg += kgPerHour(where, hourTemp(day, h + 0.5), vehicle);
  return kg;
}

/* ---------------- Bottle state ---------------- */

export interface GasState { bottles: number; bottleKg: number; bottlesFull: number; inUseSince: Millis; startLevel: number }

/** The family's gas state with defaults: all bottles full at departure, one in use from departure. */
export function gasState(trip: Trip, vehicle: VehicleLite | null, tz: string): GasState | null {
  const b = vehicle?.equipment?.gasBottles;
  if (!b || !(b.count > 0) || !(b.kg > 0)) return null;
  const g: TripGas | undefined = trip.gas;
  const depart = isValidLocal(trip.depart) ? localToUtc(trip.depart, tz) : 0;
  return {
    bottles: b.count,
    bottleKg: b.kg,
    bottlesFull: Math.max(0, Math.min(b.count - 1, g?.bottlesFull ?? b.count - 1)),
    inUseSince: g?.inUseSince ?? depart,
    startLevel: Math.max(0, Math.min(1, g?.startLevel ?? 1)),
  };
}

/** "Fles gewisseld": the next full bottle is in use from now. */
export function gasAfterSwap(gas: TripGas | undefined, vehicle: VehicleLite, now: Millis): TripGas {
  const spares = gas?.bottlesFull ?? vehicle.equipment.gasBottles.count - 1;
  return { bottlesFull: Math.max(0, spares - 1), inUseSince: now, lastSwapAt: now };
}

/**
 * "Fles bijgevuld/omgeruild": one more full spare bottle (at most count − 1). With a single bottle the
 * refilled bottle is the one in use, so that is a swap.
 */
export function gasAfterRefill(gas: TripGas | undefined, vehicle: VehicleLite, now: Millis): TripGas {
  const count = vehicle.equipment.gasBottles.count;
  if (count <= 1) return { bottlesFull: 0, inUseSince: now, lastSwapAt: now };
  const spares = gas?.bottlesFull ?? count - 1;
  return { ...gas, bottlesFull: Math.min(count - 1, spares + 1) };
}

/* ---------------- Estimate ---------------- */

export interface GasEstimateInput {
  trip: Trip;
  vehicle: VehicleLite | null;
  now: Millis;
  /** Timezone of the trip's LocalDateTimes (tripTimezone). */
  timezone: string;
  /** Optional per-day min/max °C (weather); missing days use SEASON_TEMPS. */
  temps?: DailyTemps;
}

export interface GasEstimate {
  bottles: number;
  bottleKg: number;
  /** Full spare bottles (not counting the one in use). */
  bottlesFull: number;
  inUseSince: Millis;
  /** Used from the bottle in use since inUseSince (estimate). */
  usedKg: number;
  /** Left in the bottle in use (≥ 0). */
  currentLeftKg: number;
  /** The bottle in use is estimated to be empty already (DuoControl then runs on the spare). */
  currentEmpty: boolean;
  /** Left in all bottles together (≥ 0). */
  totalLeftKg: number;
  /** Expected use in the next 24 hours. */
  kgPerDayNow: number;
  /** When the bottle in use runs empty (may be in the past); null = not before the trip ends. */
  currentEmptyAt: Millis | null;
  /** When all bottles are empty; null = not before the trip ends. */
  totalEmptyAt: Millis | null;
  /** Expected use from now until the end of the trip. */
  needKg: number;
  tripEnd: Millis;
  where: Where['kind'];
  stopId?: string;
  /** Heating mode at the current stop. */
  mode?: HeatingMode;
  /** Now at a stop connected to the gas grid: bottles not in use. */
  onGrid: boolean;
  /** Where the temperatures came from. */
  tempSource: 'weer' | 'seizoen' | 'mix';
}

/** Estimate gas use and when the bottles run empty. Null when the vehicle has no gas bottles or the trip no dates. */
export function estimateGas(input: GasEstimateInput): GasEstimate | null {
  const { trip, vehicle, now, timezone: tz, temps } = input;
  const tl = timeline(trip, tz);
  const st = gasState(trip, vehicle, tz);
  if (!tl || !st) return null;

  let fromWeather = 0, fromSeason = 0;
  const rate = (t: Millis): number => {
    const where = whereAt(trip, tl, t, now);
    if (where.kind === 'thuis') return 0;
    const w = wallClock(t, tz);
    const date = `${w.y}-${String(w.m).padStart(2, '0')}-${String(w.d).padStart(2, '0')}`;
    const fromData = temps?.[date];
    const ok = !!fromData && Number.isFinite(fromData.min) && Number.isFinite(fromData.max);
    if (ok) fromWeather++; else fromSeason++;
    const day = ok ? fromData : seasonTemp(trip.season, where.kind === 'stop' ? where.stop.country : undefined);
    return kgPerHour(where, hourTemp(day, w.hh + w.mm / 60), vehicle);
  };

  /** Integrate the rate over [from, to) in hour steps; `onStep(stepStart, stepMs, kgInStep, kgBefore)` may stop early by returning true. */
  const integrate = (from: Millis, to: Millis, onStep?: (t0: Millis, dt: number, kg: number, cum: number) => boolean): number => {
    let cum = 0;
    for (let t = from; t < to;) {
      const dt = Math.min(HOUR, to - t);
      const kg = (rate(t + dt / 2) * dt) / HOUR;
      if (onStep?.(t, dt, kg, cum)) return cum + kg;
      cum += kg;
      t += dt;
    }
    return cum;
  };

  const capacity = st.bottleKg * st.startLevel;
  // Past: from inUseSince until now (at most HORIZON_DAYS back).
  const pastFrom = Math.max(st.inUseSince, now - GAS.HORIZON_DAYS * DAY);
  let currentEmptyAt: Millis | null = null;
  const usedKg = pastFrom < now ? integrate(pastFrom, now, (t0, dt, kg, cum) => {
    if (currentEmptyAt === null && kg > 0 && cum + kg >= capacity) currentEmptyAt = t0 + ((capacity - cum) / kg) * dt;
    return false;
  }) : 0;
  const currentRaw = capacity - usedKg;
  const totalRaw = currentRaw + st.bottlesFull * st.bottleKg;
  let totalEmptyAt: Millis | null = null;
  if (totalRaw <= 0) {
    // Ran dry in the past: find when (second pass over the past is fine, it's rare).
    const total = capacity + st.bottlesFull * st.bottleKg;
    integrate(pastFrom, now, (t0, dt, kg, cum) => {
      if (kg > 0 && cum + kg >= total) { totalEmptyAt = t0 + ((total - cum) / kg) * dt; return true; }
      return false;
    });
  }

  // Future: from now until the trip ends (or the horizon).
  const futureTo = Math.min(tl.end, now + GAS.HORIZON_DAYS * DAY);
  const needKg = now < futureTo ? integrate(now, futureTo, (t0, dt, kg, cum) => {
    if (currentEmptyAt === null && currentRaw > 0 && kg > 0 && cum + kg >= currentRaw) currentEmptyAt = t0 + ((currentRaw - cum) / kg) * dt;
    if (totalEmptyAt === null && totalRaw > 0 && kg > 0 && cum + kg >= totalRaw) totalEmptyAt = t0 + ((totalRaw - cum) / kg) * dt;
    return false;
  }) : 0;
  const kgPerDayNow = integrate(now, now + DAY);

  const where = whereAt(trip, tl, now, now);
  const stop = where.kind === 'stop' ? where.stop : undefined;
  return {
    bottles: st.bottles,
    bottleKg: st.bottleKg,
    bottlesFull: st.bottlesFull,
    inUseSince: st.inUseSince,
    usedKg,
    currentLeftKg: Math.max(0, currentRaw),
    currentEmpty: currentRaw <= 0,
    totalLeftKg: Math.max(0, totalRaw),
    kgPerDayNow,
    currentEmptyAt,
    totalEmptyAt,
    needKg,
    tripEnd: tl.end,
    where: where.kind,
    ...(stop ? { stopId: stop.id, mode: heatingModeOf(stop, vehicle) } : {}),
    onGrid: !!stop?.site?.pitchGas,
    tempSource: fromWeather && fromSeason ? 'mix' : fromWeather ? 'weer' : 'seizoen',
  };
}

/** Days from `now` until `at` (≥ 0), or null. */
export const daysUntil = (at: Millis | null, now: Millis) => (at === null ? null : Math.max(0, (at - now) / DAY));

/** The push reminder is due: bottle in use empty within `withinMs` (or already), not on the gas grid, trip under way. */
export function gasReminderDue(est: GasEstimate, now: Millis, withinMs = DAY): boolean {
  if (est.where === 'thuis' || est.onGrid) return false;
  if (est.currentEmpty) return true;
  return est.currentEmptyAt !== null && est.currentEmptyAt - now <= withinMs;
}
