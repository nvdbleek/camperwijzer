/** Pure helpers for the vehicle feature (no Firebase imports, unit-tested). */
import type { Vehicle, VehicleEquipment } from '../../model/types';
import { MAINTENANCE_DEFAULTS } from '../../model/maintenance';
import { cleanBreakdown } from '../../model/breakdown';
import { getLocale, t as tr, type Key } from '../../i18n';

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

/** Catalog keys of the body types. */
export const BODY_TYPE_LABEL: Record<NonNullable<VehicleExtra['bodyType']>, Key> = {
  integraal: 've.body.integraal', halfintegraal: 've.body.halfintegraal', alkoof: 've.body.alkoof', buscamper: 've.body.buscamper',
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

/** Vehicle fields a catalogue template may prefill (only values validated against the manufacturer's data). */
export type TemplateSpecs = Partial<Pick<VehicleDoc,
  'chassis' | 'engine' | 'fuel' | 'gearbox' | 'gears' | 'massKg' | 'emptyKg' | 'lengthM' | 'widthM' | 'heightM'
  | 'seats' | 'berths' | 'freshWaterL' | 'wasteWaterL'>>;

/**
 * A predefined vehicle (src/features/vehicle/catalogue.ts). Specs hold only what the cited sources state for the
 * standard equipment of that model year; everything else stays empty or at the app default.
 */
export interface VehicleTemplate {
  id: string; // unique, e.g. "carado-t338-ed27"
  make: string;
  model: string;
  bodyType: NonNullable<VehicleExtra['bodyType']>;
  modelYear: number; // model year the specs apply to
  sources: string[]; // manufacturer price list / spec page the specs were checked against
  specs: TemplateSpecs;
  equipment?: Partial<Omit<VehicleEquipment, 'gasBottles'>> & { gasBottles?: Partial<VehicleEquipment['gasBottles']> };
  /** As named by the manufacturer, shown in the picker (the equipment switches are coarser). */
  heatingLabel?: string;
  fridgeLabel?: string;
  batteryLabel?: string;
  note?: string; // Dutch remark shown in the picker
}

const TEMPLATE_SPEC_KEYS: (keyof TemplateSpecs)[] = [
  'chassis', 'engine', 'gears', 'emptyKg', 'lengthM', 'widthM', 'heightM', 'seats', 'berths', 'freshWaterL', 'wasteWaterL',
];

/**
 * Prefills `v` from a catalogue template. Keeps the id, a name the user already typed, the maintenance
 * dates and the breakdown assistance; every other model field comes from the template, or is cleared / reset to the default when the
 * template does not know it.
 */
export function applyTemplate(v: VehicleDoc, t: VehicleTemplate): VehicleDoc {
  const base = emptyVehicle(v.id);
  const out: VehicleDoc = {
    ...base,
    name: v.name || `${t.make} ${t.model}`,
    make: t.make,
    model: t.model,
    year: t.modelYear,
    bodyType: t.bodyType,
    massKg: t.specs.massKg ?? base.massKg,
    fuel: t.specs.fuel ?? base.fuel,
    gearbox: t.specs.gearbox ?? base.gearbox,
    templateId: t.id,
    equipment: {
      ...base.equipment,
      ...t.equipment,
      gasBottles: { ...base.equipment.gasBottles, ...t.equipment?.gasBottles },
    },
    maintenance: v.maintenance.length ? v.maintenance : base.maintenance,
    // Breakdown assistance belongs to the owner, not the model.
    ...(v.breakdown ? { breakdown: v.breakdown } : {}),
  };
  for (const k of TEMPLATE_SPEC_KEYS) (out as unknown as Record<string, unknown>)[k] = t.specs[k];
  return out;
}

/** Search text of a template: make, model, body type (Dutch and app language) and base vehicle. */
function templateHaystack(t: VehicleTemplate): string {
  const body = BODY_TYPE_LABEL[t.bodyType];
  return [t.make, t.model, t.bodyType, tr(body), t.specs.chassis ?? ''].join(' ').toLowerCase();
}

/** Templates matching every word of `query` (case-insensitive), sorted by make, then model. */
export function searchTemplates(list: VehicleTemplate[], query: string): VehicleTemplate[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return list
    .filter(t => { const h = templateHaystack(t); return words.every(w => h.includes(w)); })
    .sort((a, b) => a.make.localeCompare(b.make, 'nl') || a.model.localeCompare(b.model, 'nl', { numeric: true }));
}

/** Groups templates by make, keeping the order of `list`. */
export function groupByMake(list: VehicleTemplate[]): { make: string; items: VehicleTemplate[] }[] {
  const groups: { make: string; items: VehicleTemplate[] }[] = [];
  for (const t of list) {
    const g = groups.find(x => x.make === t.make);
    if (g) g.items.push(t); else groups.push({ make: t.make, items: [t] });
  }
  return groups;
}

/** One-line summary for the picker, e.g. "Halfintegraal · Ford Transit · 6,99 m · modeljaar 2027". */
export function templateSummary(t: VehicleTemplate): string {
  return [
    tr(BODY_TYPE_LABEL[t.bodyType]),
    t.specs.chassis,
    t.specs.lengthM ? `${t.specs.lengthM.toLocaleString(getLocale(), { minimumFractionDigits: 2 })} m` : '',
    tr('tpl.modelYear', { year: t.modelYear }),
  ].filter(Boolean).join(' · ');
}

/** Cleans a draft before saving: drops empty optional numbers (Firestore rejects undefined). */
export function cleanVehicle(v: VehicleDoc): Omit<VehicleDoc, 'id'> {
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v)) {
    if (k === 'id' || val === undefined || val === '' || (typeof val === 'number' && !Number.isFinite(val))) continue;
    out[k] = val;
  }
  // Counts are whole numbers within the limits of firestore.rules; anything else is dropped rather than rejected.
  for (const [k, min] of [['gears', 1], ['seats', 0], ['berths', 0]] as const) {
    if (typeof out[k] !== 'number') continue;
    const n = Math.round(out[k] as number);
    if (n < min || n > 12) delete out[k]; else out[k] = n;
  }
  const eq: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v.equipment)) {
    if (val === undefined || (typeof val === 'number' && !Number.isFinite(val))) continue;
    eq[k] = val;
  }
  out.equipment = eq;
  const breakdown = cleanBreakdown(v.breakdown);
  if (breakdown) out.breakdown = breakdown; else delete out.breakdown;
  out.maintenance = v.maintenance.map(m => ({
    key: m.key, label: m.label, due: m.due, intervalMonths: m.intervalMonths, ...(m.lastDone ? { lastDone: m.lastDone } : {}),
  }));
  return out as Omit<VehicleDoc, 'id'>;
}
