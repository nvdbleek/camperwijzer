/** Pure helpers for the vehicle feature (no Firebase imports, unit-tested). */
import type { MaintenanceItem, Vehicle, VehicleEquipment } from '../../model/types';

/**
 * Extra descriptive fields stored on the vehicle document next to the shared Vehicle type
 * (proposed for src/model/types.ts). Never chassis, serial or order numbers (DESIGN §4).
 */
export interface VehicleExtra {
  bodyType?: 'integraal' | 'halfintegraal' | 'alkoof' | 'buscamper';
  chassis?: string; // base vehicle, e.g. "Fiat Ducato"
  engine?: string; // e.g. "2.2 diesel, 140 pk"
  gears?: number; // number of gears of the gearbox
}
export type VehicleDoc = Vehicle & VehicleExtra;

export const BODY_TYPE_LABEL: Record<NonNullable<VehicleExtra['bodyType']>, string> = {
  integraal: 'Integraal', halfintegraal: 'Halfintegraal', alkoof: 'Alkoof', buscamper: 'Buscamper',
};

export const MAINTENANCE_DEFAULTS: MaintenanceItem[] = [
  { key: 'apk', label: 'APK', due: '', intervalMonths: 12 },
  { key: 'gaskeuring', label: 'Gaskeuring', due: '', intervalMonths: 24 },
  { key: 'dichtheid', label: 'Dichtheidstest', due: '', intervalMonths: 12 },
  { key: 'onderhoud', label: 'Onderhoudsbeurt', due: '', intervalMonths: 12 },
  { key: 'brandblusser', label: 'Brandblusser', due: '', intervalMonths: 24 },
];

export const DEFAULT_EQUIPMENT: VehicleEquipment = {
  heating: 'combi-gas',
  gasBottles: { count: 2, kg: 11, material: 'staal' },
  duoControl: false,
  eisEx: false,
  externalGasInlet: false,
  fridge: 'absorber',
  battery: 'agm',
  solar: false,
  awning: false,
  dropDownBed: false,
  tvSat: false,
  tyres3pmsf: false,
  snowChains: false,
  electricParkingBrake: false,
  insulatedWasteTank: false,
};

export function emptyVehicle(id: string): VehicleDoc {
  return {
    id, name: '', make: '', model: '', year: new Date().getFullYear(), massKg: 3500,
    fuel: 'diesel', gearbox: 'handmatig',
    equipment: { ...DEFAULT_EQUIPMENT, gasBottles: { ...DEFAULT_EQUIPMENT.gasBottles } },
    maintenance: MAINTENANCE_DEFAULTS.map(m => ({ ...m })),
  };
}

/**
 * "Snel invullen": generic model data for a Carado I338 (2025). Only public model data, no numbers
 * of a particular vehicle. Keeps the id, name (if any) and maintenance dates of `v`.
 */
export function caradoI338Template(v: VehicleDoc): VehicleDoc {
  return {
    ...v,
    name: v.name || 'Carado I338',
    make: 'Carado',
    model: 'I338',
    year: 2025,
    massKg: 3500,
    fuel: 'diesel',
    gearbox: 'automaat',
    bodyType: 'integraal',
    chassis: 'Fiat Ducato',
    engine: '2.2 diesel, 140 pk',
    gears: 9,
    equipment: {
      heating: 'combi-e',
      heatingElectricW: [900, 1800],
      gasBottles: { count: 2, kg: 11, material: 'alu' },
      duoControl: true,
      eisEx: true,
      externalGasInlet: true,
      fridge: 'absorber',
      battery: 'agm',
      solar: false,
      bikeRackMaxKg: 60,
      awning: true,
      dropDownBed: true,
      tvSat: true,
      tyres3pmsf: true,
      snowChains: true,
      electricParkingBrake: true,
      insulatedWasteTank: true,
    },
    maintenance: v.maintenance.length ? v.maintenance : MAINTENANCE_DEFAULTS.map(m => ({ ...m })),
  };
}

/* ---------------- Maintenance ---------------- */

/** YYYY-MM-DD of a local Date. */
export function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function parseIso(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(t);
  return d.getUTCMonth() === Number(m[2]) - 1 ? t : null;
}

/** Whole calendar days from `today` to `due` (negative = overdue), null when `due` is not a date. */
export function daysUntil(due: string, today: string): number | null {
  const a = parseIso(today), b = parseIso(due);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86_400_000);
}

/** Adds months to a YYYY-MM-DD date, clamping to the end of the month (31 jan + 1 → 28/29 feb). */
export function addMonths(date: string, months: number): string {
  const t = parseIso(date);
  if (t === null) return date;
  const d = new Date(t);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + months, day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return isoDate(new Date(y, m, Math.min(day, last)));
}

export type DueState = 'onbekend' | 'verlopen' | 'vandaag' | 'binnenkort' | 'ok';

export interface DueInfo { state: DueState; days: number | null; label: string }

/** Badge text for a maintenance item. "binnenkort" = within `soonDays` (default 30, DESIGN §7.4). */
export function dueInfo(item: Pick<MaintenanceItem, 'due'>, today: string, soonDays = 30): DueInfo {
  const days = daysUntil(item.due, today);
  if (days === null) return { state: 'onbekend', days, label: 'Datum invullen' };
  if (days < 0) return { state: 'verlopen', days, label: days === -1 ? 'Gisteren verlopen' : `${-days} dagen verlopen` };
  if (days === 0) return { state: 'vandaag', days, label: 'Verloopt vandaag' };
  const label = days === 1 ? 'Verloopt morgen' : `Verloopt over ${days} dagen`;
  return { state: days <= soonDays ? 'binnenkort' : 'ok', days, label };
}

/** After doing the maintenance today: next due date = today + interval. */
export function markDone(item: MaintenanceItem, today: string): MaintenanceItem {
  return { ...item, due: addMonths(today, Math.max(1, item.intervalMonths || 12)) };
}

/** Most urgent maintenance state of a vehicle (for the list). */
export function worstDue(items: MaintenanceItem[], today: string): DueInfo | null {
  const known = items.map(i => dueInfo(i, today)).filter(i => i.days !== null);
  if (!known.length) return null;
  return known.reduce((a, b) => ((b.days ?? Infinity) < (a.days ?? Infinity) ? b : a));
}

/** Cleans a draft before saving: drops empty optional numbers (Firestore rejects undefined). */
export function cleanVehicle(v: VehicleDoc): Omit<VehicleDoc, 'id'> {
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v)) {
    if (k === 'id' || val === undefined || val === '' || (typeof val === 'number' && !Number.isFinite(val))) continue;
    out[k] = val;
  }
  const eq: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v.equipment)) {
    if (val === undefined || (typeof val === 'number' && !Number.isFinite(val))) continue;
    eq[k] = val;
  }
  out.equipment = eq;
  out.maintenance = v.maintenance.map(m => ({ key: m.key, label: m.label, due: m.due, intervalMonths: m.intervalMonths }));
  return out as Omit<VehicleDoc, 'id'>;
}
