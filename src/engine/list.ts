/** Checklist for one concrete moment (DESIGN §6.2, §6.3). */
import type {
  Assignee, ContentItem, Country, CustomItem, IsSet, ItemCondition, ListItem, MomentRef, Stop, Trip, Vehicle,
} from '../model/types';
import type { EngineInput } from './index';
import { checkId, momentKey } from './keys';
import { breakdownName } from '../model/breakdown';
import { hasValidDoc, type DocFacts } from '../model/documents';
import { isDeparture, momentsOf, nextDeparture, stopOf } from './moments';

/* ---------------- Conditions ---------------- */

function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const k of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

/** Resolve a vehicle condition path: relative to equipment (optionally prefixed "equipment."/"vehicle."), else on the vehicle itself. */
function vehicleValue(vehicle: Vehicle, path: string): unknown {
  const p = path.replace(/^(vehicle\.)?(equipment\.)?/, '');
  const fromEquipment = getPath(vehicle.equipment, p);
  return fromEquipment !== undefined ? fromEquipment : getPath(vehicle, p);
}

export interface ConditionContext {
  trip: Trip; vehicle: Vehicle | null; stop?: Stop;
  /** Forecast flags of the moment being listed (see ItemCondition.weather). */
  weather?: string[];
  /** Ids of the route restrictions that match the trip (see ItemCondition.restriction). */
  restrictions?: string[];
  /** The group's travel documents; undefined = unknown (documentMissing then holds). */
  documents?: DocFacts[];
}

/** Route countries: trip.countries plus the countries of the stops. */
export function routeCountries(trip: Trip): string[] {
  const set = new Set<string>(trip.countries ?? []);
  for (const s of trip.stops ?? []) if (s.country) set.add(s.country);
  return [...set];
}

function isSetCheck(c: unknown): c is IsSet {
  return typeof c === 'object' && c !== null && !Array.isArray(c) && typeof (c as IsSet).set === 'boolean';
}

/** "Set": a non-empty string (after trimming), a finite number, a boolean, or a non-empty object/array. */
function isSetValue(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === 'string') return v.trim() !== '';
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}

/**
 * Does a condition hold? All given fields must match.
 * - stopType on a non-stop moment: holds if the trip has any stop of that type.
 * - vehicle conditions fail without a vehicle, except `{set: false}` (nothing is set); site conditions lt/gt/eq fail without site facts (unknown ≠ match),
 *   `ne` holds when the value is unknown.
 */
export function matches(when: ItemCondition | undefined, ctx: ConditionContext): boolean {
  if (!when) return true;
  const { trip, vehicle, stop } = ctx;
  if (when.season?.length && !when.season.includes(trip.season)) return false;
  if (when.ski !== undefined && !!trip.ski !== when.ski) return false;
  if (when.countries?.length) {
    const route = routeCountries(trip);
    if (!when.countries.some(c => route.includes(c))) return false;
  }
  if (when.stopType?.length) {
    const ok = stop ? when.stopType.includes(stop.type) : (trip.stops ?? []).some(s => when.stopType!.includes(s.type));
    if (!ok) return false;
  }
  // Unknown weather ≠ match: weather items only appear when the forecast says so.
  if (when.weather?.length && !when.weather.some(f => (ctx.weather ?? []).includes(f))) return false;
  if (when.restriction?.length && !when.restriction.some(id => (ctx.restrictions ?? []).includes(id))) return false;
  if (when.children !== undefined && ((trip.people?.children ?? 0) > 0) !== when.children) return false;
  if (when.vehicle && Object.keys(when.vehicle).length) {
    // Without a vehicle only "not set" checks hold (nothing is set).
    if (!vehicle && !Object.values(when.vehicle).every(c => isSetCheck(c) && !c.set)) return false;
    for (const [path, allowed] of Object.entries(when.vehicle)) {
      const v = vehicle ? vehicleValue(vehicle, path) : undefined;
      if (isSetCheck(allowed)) {
        if (isSetValue(v) !== allowed.set) return false;
        continue;
      }
      if (!Array.isArray(allowed)) {
        // Numeric comparison: an unknown value (e.g. no bike carrier) never matches.
        if (typeof v !== 'number' || !Number.isFinite(v)) return false;
        if (allowed.lt !== undefined && !(v < allowed.lt)) return false;
        if (allowed.gt !== undefined && !(v > allowed.gt)) return false;
        continue;
      }
      const ok = Array.isArray(v) ? v.some(x => allowed.includes(x)) : allowed.includes(v as string | number | boolean);
      if (!ok) return false;
    }
  }
  if (when.site && Object.keys(when.site).length) {
    const site = stop?.site;
    for (const [path, c] of Object.entries(when.site)) {
      const v = site ? getPath(site, path) : undefined;
      // `ne` holds for unknown values too ("not on the gas grid" includes "don't know").
      if (c.ne !== undefined && v === c.ne) return false;
      if (c.lt === undefined && c.gt === undefined && c.eq === undefined) continue;
      if (v === undefined || v === null) return false;
      if (c.lt !== undefined && !(typeof v === 'number' && v < c.lt)) return false;
      if (c.gt !== undefined && !(typeof v === 'number' && v > c.gt)) return false;
      if (c.eq !== undefined && v !== c.eq) return false;
    }
  }
  if (when.siteUnknown?.length) {
    const unknown = (st: Stop) => when.siteUnknown!.some(k => getPath(st.site ?? {}, k) === undefined);
    const ok = stop ? unknown(stop) : (trip.stops ?? []).some(st => st.site?.kind !== 'camperplaats' && unknown(st));
    if (!ok) return false;
  }
  if (when.documentMissing?.types.length) {
    const { types, country } = when.documentMissing;
    const docs = ctx.documents;
    if (docs && types.every(type => hasValidDoc(docs, trip, type, country))) return false;
  }
  if (when.maintenanceUnknown?.length) {
    const items = vehicle?.maintenance ?? [];
    const known = (k: string) => items.some(m => m.key === k && !!m.due);
    if (!when.maintenanceUnknown.some(k => !known(k))) return false;
  }
  return true;
}

/* ---------------- Vehicle placeholders ---------------- */

const PLACEHOLDER = /\{([A-Za-z][\w.]*)\}/g;

/** Vehicle paths used as "{path}" placeholders in a text. */
export function placeholdersOf(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map(m => m[1]!);
}

/**
 * Fills "{path}" placeholders with the vehicle's own values (same paths as vehicle conditions), e.g.
 * "max. {bikeRackMaxKg} kg" → "max. 60 kg", "{breakdown.phone}" → "+31 70 314 14 14". Numbers use a Dutch decimal comma. Unknown values become "?";
 * items with placeholders must be conditioned on those paths (checked in content.test.ts).
 */
export function fillVehicleText(text: string, vehicle: Vehicle | null): string {
  if (!text.includes('{')) return text;
  return text.replace(PLACEHOLDER, (_, path: string) => {
    // The breakdown service's name falls back to its preset's name ("{breakdown.name}").
    const v = path === 'breakdown.name' && vehicle?.breakdown ? breakdownName(vehicle.breakdown)
      : vehicle ? vehicleValue(vehicle, path) : undefined;
    if (typeof v === 'number') return String(v).replace('.', ',');
    if (typeof v === 'string' && v) return v;
    return '?';
  });
}

function withVehicleText(item: ContentItem, vehicle: Vehicle | null): ContentItem {
  if (!item.text.includes('{') && !item.detail?.includes('{')) return item;
  return {
    ...item,
    text: fillVehicleText(item.text, vehicle),
    ...(item.detail ? { detail: fillVehicleText(item.detail, vehicle) } : {}),
  };
}

/* ---------------- Custom items ---------------- */

export const customKey = (c: Pick<CustomItem, 'id'>) => `eigen-${c.id}`;
export const customPairKey = (c: Pick<CustomItem, 'id'>) => `eigen-${c.id}-terug`;

function customAsContent(c: CustomItem): ContentItem {
  return {
    key: customKey(c), moment: c.moment, text: c.text, profile: c.profile || 'iedereen',
    ...(c.pairText ? { pair: customPairKey(c) } : {}),
    source: { kind: 'eigen', checked: false },
  };
}

function customTakeBack(c: CustomItem, departureKind: ContentItem['moment']): ContentItem {
  return {
    key: customPairKey(c), moment: departureKind, text: c.pairText!, profile: c.profile || 'iedereen',
    pair: customKey(c), source: { kind: 'eigen', checked: false }, urgent: true,
  };
}

function customApplies(c: CustomItem, ref: MomentRef): boolean {
  return c.moment === ref.kind && (!c.stopId || c.stopId === ref.stopId);
}

/* ---------------- Country todos ---------------- */

/** Country pre-trip todos as 'vooraf-14' content items (winterTodo only in winter). */
export function countryTodoItems(countries: Country[]): ContentItem[] {
  const out: ContentItem[] = [];
  for (const c of countries) {
    (c.todo ?? []).forEach((text, i) => out.push({
      key: `land-${c.code.toLowerCase()}-${i + 1}`, moment: 'vooraf-14', text, profile: 'ouders',
      when: { countries: [c.code] }, source: { kind: 'oude-app', checked: false },
    }));
    (c.winterTodo ?? []).forEach((text, i) => out.push({
      key: `land-${c.code.toLowerCase()}-winter-${i + 1}`, moment: 'vooraf-14', text, profile: 'ouders',
      when: { countries: [c.code], season: ['winter'] }, source: { kind: 'oude-app', checked: false },
    }));
  }
  return out;
}

/* ---------------- listFor ---------------- */

/** Content item that stands for all gear that stays in the camper (Vehicle.fixedGear); its detail lists them. */
export const FIXED_GEAR_KEY = 'vaste-uitrusting';

/**
 * Who does an item: a per-moment or per-item override, else the item's default profile. Children's chores
 * fall back to "iedereen" on a trip without children, so nobody misses them.
 */
export function assigneeFor(trip: Trip, ref: MomentRef, item: ContentItem): Assignee {
  const a = trip.assignments ?? {};
  const override = a[checkId(ref, item.key)] ?? a[item.key];
  if (override) return override;
  const profile = item.profile || 'iedereen';
  if (profile === 'kinderen' && (trip.people?.children ?? 0) === 0) return { type: 'profile', id: 'iedereen' };
  return { type: 'profile', id: profile };
}

/** The checklist for one concrete moment. */
export function listFor(ref: MomentRef, input: EngineInput): ListItem[] {
  const { trip, vehicle } = input;
  const content = input.content ?? [];
  // Recurring group tasks join the trip's own items (never stop-bound); a trip item with the same id wins.
  const tripOwn = input.custom ?? [];
  const recurringIds = new Set<string>();
  for (const r of input.recurring ?? []) if (!tripOwn.some(c => c.id === r.id)) recurringIds.add(r.id);
  const custom = [...tripOwn, ...(input.recurring ?? []).filter(r => recurringIds.has(r.id)).map(r => ({ ...r, stopId: undefined }))];
  const done = input.done ?? {};
  const stop = stopOf(trip, ref);
  if (ref.stopId && !stop) return [];
  const refKey = momentKey(ref);
  const ctx: ConditionContext = { trip, vehicle, stop, weather: input.weather?.[refKey], restrictions: input.restrictions, documents: input.documents };
  const fixedGear = new Set(vehicle?.fixedGear ?? []);
  /** A one-time task done for this camper on another trip (on the trip where it was ticked it stays, ticked). */
  const doneOnce = (item: ContentItem) => {
    const d = item.once ? vehicle?.onceDone?.[item.key] : undefined;
    return !!d && d.tripId !== trip.id;
  };
  /** Gear left out of this packing list because it stays in the camper: summed up in FIXED_GEAR_KEY. */
  const fixedHere: string[] = [];
  let fixedSummary: ContentItem | null = null;
  const moments = momentsOf(trip);

  /** Moments of `kind` (respecting a stop limit) whose next departure is `ref`. */
  const putOutRefs = (kind: ContentItem['moment'], onlyStop?: string): MomentRef[] =>
    moments.filter(m => m.kind === kind && (!onlyStop || m.stopId === onlyStop)
      && nextDeparture(moments, m) && momentKey(nextDeparture(moments, m)!) === refKey);

  const byKey = new Map(content.map(i => [i.key, i]));
  const entries: { item: ContentItem; own: boolean; mandatoryPair: boolean; order: number; recurring?: boolean }[] = [];
  const seen = new Set<string>();
  const add = (item: ContentItem, own: boolean, mandatoryPair: boolean, recurring = false) => {
    if (seen.has(item.key)) {
      if (mandatoryPair) { const e = entries.find(x => x.item.key === item.key); if (e) e.mandatoryPair = true; }
      return;
    }
    seen.add(item.key);
    entries.push({ item, own, mandatoryPair, order: entries.length, ...(recurring ? { recurring } : {}) });
  };

  // Content items.
  for (const item of content) {
    if (item.moment !== ref.kind) continue;
    if (item.key === FIXED_GEAR_KEY) { fixedSummary = item; continue; }
    if (doneOnce(item)) continue;
    if (item.fixable && fixedGear.has(item.key)) {
      if (matches(item.when, ctx)) fixedHere.push(fillVehicleText(item.text, vehicle));
      continue;
    }
    const counterpart = item.pair ? byKey.get(item.pair) : undefined;
    const isTakeBack = isDeparture(item.moment) && !!counterpart && !isDeparture(counterpart.moment);
    let mandatory = false;
    if (isTakeBack) {
      mandatory = putOutRefs(counterpart.moment).some(m => done[checkId(m, counterpart.key)]);
    }
    // A ticked put-out half always comes back, even if the take-back's own conditions don't hold.
    if (mandatory || matches(item.when, ctx)) add(item, false, mandatory);
  }

  if (fixedSummary && fixedHere.length) add({ ...fixedSummary, detail: fixedHere.join(' · ') }, false, false);

  // Own items for this moment/stop.
  for (const c of custom) {
    if (customApplies(c, ref)) add(customAsContent(c), true, false, recurringIds.has(c.id));
  }

  // Generated take-back halves of own pairs.
  if (isDeparture(ref.kind)) {
    for (const c of custom) {
      if (!c.pairText) continue;
      const outs = putOutRefs(c.moment, c.stopId);
      if (!outs.length) continue;
      const mandatory = outs.some(m => done[checkId(m, customKey(c))]);
      add(customTakeBack(c, ref.kind), true, mandatory, recurringIds.has(c.id));
    }
  }

  entries.sort((a, b) => (Number(b.mandatoryPair) - Number(a.mandatoryPair)) || (a.order - b.order));
  return entries.map(e => ({
    checkId: checkId(ref, e.item.key),
    item: e.own ? e.item : withVehicleText(e.item, vehicle),
    own: e.own,
    assignee: assigneeFor(trip, ref, e.item),
    mandatoryPair: e.mandatoryPair,
    ...(e.recurring ? { recurring: true } : {}),
  }));
}
