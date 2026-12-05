/** Pure helpers for the vehicle feature (no Firebase imports, unit-tested). */
import type { Vehicle, VehicleEquipment } from '../../model/types';
import { MAINTENANCE_DEFAULTS } from '../../model/maintenance';

export {
  MAINTENANCE_DEFAULTS, MAINTENANCE_HINTS, addMonths, daysUntil, dueInfo, isoDate, markDone, needsAttention, worstDue,
  type DueInfo, type DueState,
} from '../../model/maintenance';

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
  out.maintenance = v.maintenance.map(m => ({
    key: m.key, label: m.label, due: m.due, intervalMonths: m.intervalMonths, ...(m.lastDone ? { lastDone: m.lastDone } : {}),
  }));
  return out as Omit<VehicleDoc, 'id'>;
}
