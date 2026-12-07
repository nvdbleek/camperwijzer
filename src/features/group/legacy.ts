/** Conversion of trips from the first app (top-level trips/{id}) to the v2 Trip shape. Pure, unit-tested. */
import type { Check, CustomItem, Season, Trip } from '../../model/types';
import { t } from '../../i18n';

/** A trip document as the legacy app stored it (all fields optional: old data may be incomplete). */
export interface LegacyTrip {
  name?: unknown;
  season?: unknown;
  ski?: unknown;
  countries?: unknown;
  custom?: unknown;
  created?: unknown;
  by?: unknown; // uid in the old app; not carried over
}

/** A legacy check: { done, by: display name, at }. */
export interface LegacyCheck { done?: unknown; by?: unknown; at?: unknown }

const SEASONS: Season[] = ['zomer', 'winter', 'tussen'];

export function convertLegacyTrip(id: string, old: LegacyTrip, ctx: { uid: string; timezone: string; now: number }): Trip {
  const season: Season = SEASONS.includes(old.season as Season) ? (old.season as Season) : 'zomer';
  const countries = Array.isArray(old.countries)
    ? old.countries.filter((c): c is string => typeof c === 'string' && c.length > 0)
    : [];
  return {
    id,
    name: typeof old.name === 'string' && old.name.trim() ? old.name.trim() : t('legacy.tripName'),
    vehicleId: null,
    season,
    ski: old.ski === true && season === 'winter',
    countries,
    people: { adults: 2, children: 0 },
    depart: '',
    returnHome: '',
    timezone: ctx.timezone,
    stops: [],
    phase: { kind: 'voorbereiding' },
    assignments: {},
    created: typeof old.created === 'number' && Number.isFinite(old.created) ? old.created : ctx.now,
    // The member who migrates becomes the creator (the old uid may not be a member of the group).
    createdBy: ctx.uid,
  };
}

/** Legacy `by` was a display name; v2 keeps it in byName and leaves the uid unknown. */
export function convertLegacyCheck(old: LegacyCheck): Check {
  const c: Check = {
    done: old.done === true,
    by: null,
    at: typeof old.at === 'number' && Number.isFinite(old.at) ? old.at : null,
  };
  if (typeof old.by === 'string' && old.by) c.byName = old.by;
  return c;
}

/** Own items of a legacy trip ({k, txt}[]) become custom items on the packing moment. */
export function convertLegacyCustom(old: LegacyTrip, ctx: { uid: string; now: number }): CustomItem[] {
  if (!Array.isArray(old.custom)) return [];
  const out: CustomItem[] = [];
  for (const c of old.custom as { k?: unknown; txt?: unknown }[]) {
    if (!c || typeof c.k !== 'string' || !c.k || typeof c.txt !== 'string' || !c.txt.trim()) continue;
    out.push({ id: c.k.replace(/\//g, '-'), moment: 'inpakken', text: c.txt.trim(), profile: 'iedereen', created: ctx.now, createdBy: ctx.uid });
  }
  return out;
}

/** Firestore document body without the id (the id is the document name). */
export function withoutId<T extends { id: string }>(o: T): Omit<T, 'id'> {
  const rest: Partial<T> = { ...o };
  delete rest.id;
  return rest as Omit<T, 'id'>;
}
