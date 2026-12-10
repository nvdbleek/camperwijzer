/**
 * Checklist & schedule engine (DESIGN §6, §7). Pure functions, no browser/Firebase imports:
 * used by the web app AND the Cloud Functions. Implemented in src/engine/*.ts with tests.
 */
import type { ContentItem, CustomItem, Group, ListItem, MomentRef, ScheduledMoment, Trip, Vehicle } from '../model/types';
import type { DocFacts } from '../model/documents';
import { momentsOf } from './moments';
import { listFor } from './list';
import { currentMoment, schedule } from './schedule';

export { momentKey, parseMomentKey, checkId, sameMoment } from './keys';
export { momentsOf, nextDeparture, stopOf, isArrival, isDeparture, DEPARTURE_KINDS, ARRIVAL_KINDS, PRE_TRIP_KINDS } from './moments';
export { listFor, FIXED_GEAR_KEY, matches, routeCountries, assigneeFor, countryTodoItems, customKey, customPairKey, fillVehicleText, placeholdersOf } from './list';
export { schedule, scheduleMoment, scheduleByKey, currentMoment, tripTimezone, EVENING, HOME_MORNING } from './schedule';
export { momentLabel, shortDate, MOMENT_LABELS } from './labels';
export { localToUtc, utcToLocal, tzOffset, wallClock, addDays, datesBetween, dateOf, isValidLocal, DEFAULT_TZ } from './time';

export interface EngineInput {
  trip: Trip;
  vehicle: Vehicle | null;
  content: ContentItem[];
  custom: CustomItem[];
  /** The group's recurring own tasks (groups/{g}/customItems): join every trip; stop moments at every stop of that type. */
  recurring?: CustomItem[];
  /** checkId → done, used for mandatory pairs. */
  done: Record<string, boolean>;
  /** momentKey → forecast flags (weatherFlagsByMoment of the trip's weather doc). Missing = no weather items. */
  weather?: Record<string, string[]>;
  /** Ids of the route restrictions matching the trip (matchRestrictions). Missing = no restriction items. */
  restrictions?: string[];
  /** The group's travel documents (ItemCondition.documentMissing). Missing = unknown: those tasks stay. */
  documents?: DocFacts[];
}

export interface EngineApi {
  /** All concrete moments of a trip in chronological order. */
  momentsOf(trip: Trip): MomentRef[];
  /** The checklist for one concrete moment. */
  listFor(ref: MomentRef, input: EngineInput): ListItem[];
  /** When each moment is due (UTC). */
  schedule(trip: Trip, group: Pick<Group, 'timezone'>): ScheduledMoment[];
  /** The moment the trip is in now (or next), given phase and clock. */
  currentMoment(trip: Trip, now: number): MomentRef | null;
}

/** The engine as one object (satisfies EngineApi). */
export const engine: EngineApi = { momentsOf, listFor, schedule, currentMoment };
export {
  estimateGas, tempsFromWeather, gasState, gasAfterSwap, gasAfterRefill, gasReminderDue, daysUntil, heatingModeOf, electricW, electricStepsW,
  hasPower, kgPerDay, kgPerHour, hourTemp, heatDemandKw, seasonTemp, GAS, SEASON_TEMPS, ALPINE_COUNTRIES,
  type GasEstimate, type GasEstimateInput, type GasState, type DailyTemps, type DayTemp, type Where,
} from './gas';
export {
  matchRestrictions, restrictionIds, distanceKm, distanceToLegKm, monthsBetween, STOP_KM, LEG_BUFFER_KM,
  type Restriction, type RestrictionMatch, type RestrictionRules, type RestrictionSource, type RestrictionWhere, type RestrictionKind,
} from './restrictions';
