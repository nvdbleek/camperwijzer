/** Validity of the vehicle catalogue: every template yields a vehicle the Firestore rules accept. */
import { describe, expect, it } from 'vitest';
import { VEHICLE_CATALOGUE } from './catalogue';
import { applyTemplate, caradoI338Template, cleanVehicle, emptyVehicle, groupByMake, searchTemplates, templateSummary } from './helpers';

/** Mirror of isValidVehicle() in firestore.rules (keep in sync). */
function rulesAcceptVehicle(d: Record<string, unknown>): string[] {
  const errors: string[] = [];
  const allowed = ['name', 'make', 'model', 'year', 'massKg', 'emptyKg', 'payloadKg', 'lengthM', 'widthM', 'heightM', 'fuel',
    'gearbox', 'equipment', 'maintenance', 'bodyType', 'chassis', 'engine', 'gears',
    'seats', 'berths', 'freshWaterL', 'wasteWaterL', 'templateId', 'breakdown'];
  const required = ['name', 'make', 'model', 'year', 'massKg', 'fuel', 'gearbox', 'equipment', 'maintenance'];
  for (const k of Object.keys(d)) if (!allowed.includes(k)) errors.push(`unknown key ${k}`);
  for (const k of required) if (!(k in d)) errors.push(`missing ${k}`);
  for (const [k, v] of Object.entries(d)) if (v === undefined) errors.push(`undefined ${k}`);
  const str = (k: string, min: number, max: number) => {
    if (!(k in d)) return;
    const v = d[k];
    if (typeof v !== 'string' || v.length < min || v.length > max) errors.push(`bad string ${k}`);
  };
  const num = (k: string, min: number, max: number, int = false) => {
    if (!(k in d)) return;
    const v = d[k];
    if (typeof v !== 'number' || v < min || v > max || (int && !Number.isInteger(v))) errors.push(`bad number ${k}`);
  };
  str('name', 1, 80); str('make', 0, 80); str('model', 0, 80); str('chassis', 0, 80); str('engine', 0, 80);
  num('year', 1900, 2200, true); num('massKg', 1, 50000); num('emptyKg', 0, 50000); num('payloadKg', 0, 50000);
  num('lengthM', 0, 30); num('widthM', 0, 10); num('heightM', 0, 10);
  num('gears', 1, 12, true); num('seats', 0, 12, true); num('berths', 0, 12, true);
  num('freshWaterL', 0, 2000); num('wasteWaterL', 0, 2000);
  if ('bodyType' in d && !['integraal', 'halfintegraal', 'alkoof', 'buscamper'].includes(d.bodyType as string)) errors.push('bad bodyType');
  if ('templateId' in d && !/^[a-z0-9-]{1,80}$/.test(d.templateId as string)) errors.push('bad templateId');
  if (!['diesel', 'benzine'].includes(d.fuel as string)) errors.push('bad fuel');
  if (!['handmatig', 'automaat'].includes(d.gearbox as string)) errors.push('bad gearbox');
  const eq = d.equipment as Record<string, unknown>;
  if (!eq || typeof eq !== 'object' || Object.keys(eq).length > 40) errors.push('bad equipment');
  if (!Array.isArray(d.maintenance) || d.maintenance.length > 30) errors.push('bad maintenance');
  return errors;
}

describe('vehicle catalogue', () => {
  it('has a sensible size and unique, rule-safe ids', () => {
    expect(VEHICLE_CATALOGUE.length).toBeGreaterThanOrEqual(20);
    expect(VEHICLE_CATALOGUE.length).toBeLessThanOrEqual(40);
    const ids = VEHICLE_CATALOGUE.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]{1,80}$/);
    const names = VEHICLE_CATALOGUE.map(t => `${t.make} ${t.model}`.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it('includes the Carado I338 and T338', () => {
    expect(searchTemplates(VEHICLE_CATALOGUE, 'carado i338').map(t => t.id)).toContain('carado-i338');
    expect(searchTemplates(VEHICLE_CATALOGUE, 'carado t338').map(t => t.id)).toEqual(['carado-t338-ed27']);
  });

  it.each(VEHICLE_CATALOGUE.map(t => [t.id, t] as const))('%s: has model year, sources and plausible specs', (_id, t) => {
    expect(t.make.trim()).toBe(t.make);
    expect(t.model.length).toBeGreaterThan(0);
    expect(t.modelYear).toBeGreaterThanOrEqual(2024);
    expect(t.modelYear).toBeLessThanOrEqual(2028);
    expect(t.sources.length).toBeGreaterThan(0);
    for (const s of t.sources) expect(() => new URL(s)).not.toThrow();
    for (const s of t.sources) expect(s).toMatch(/^https:\/\//);
    const s = t.specs;
    // Every template needs at least the base data the checklists and gas estimate rely on.
    expect(s.lengthM).toBeDefined();
    expect(s.massKg).toBeGreaterThanOrEqual(3000);
    expect(s.massKg).toBeLessThanOrEqual(7500);
    if (s.emptyKg !== undefined) expect(s.emptyKg).toBeLessThan(s.massKg!);
    expect(s.lengthM!).toBeGreaterThan(4); expect(s.lengthM!).toBeLessThan(10);
    if (s.widthM !== undefined) { expect(s.widthM).toBeGreaterThan(1.8); expect(s.widthM).toBeLessThan(2.6); }
    if (s.heightM !== undefined) { expect(s.heightM).toBeGreaterThan(2); expect(s.heightM).toBeLessThan(3.6); }
    if (s.berths !== undefined) expect(s.berths).toBeLessThanOrEqual(8);
    if (s.gears !== undefined) expect(s.gearbox).toBeDefined();
    if (s.freshWaterL !== undefined) expect(s.freshWaterL).toBeLessThan(400);
    if (t.equipment?.gasBottles) expect(t.equipment.gasBottles.count).toBeGreaterThan(0);
    expect(templateSummary(t)).toContain(`modeljaar ${t.modelYear}`);
  });

  it.each(VEHICLE_CATALOGUE.map(t => [t.id, t] as const))('%s: prefilled vehicle passes cleanVehicle and the rules shape', (_id, t) => {
    const v = applyTemplate(emptyVehicle('v1'), t);
    expect(v.templateId).toBe(t.id);
    expect(v.year).toBe(t.modelYear);
    const doc = cleanVehicle(v) as unknown as Record<string, unknown>;
    expect(rulesAcceptVehicle(doc)).toEqual([]);
    expect(JSON.stringify(doc)).not.toMatch(/\bvin\b|seriennummer|chassisnummer|fahrgestellnummer/i);
  });

  it('the owner-checked Carado I338 configuration still passes the rules shape', () => {
    expect(rulesAcceptVehicle(cleanVehicle(caradoI338Template(emptyVehicle('v1'))) as unknown as Record<string, unknown>)).toEqual([]);
  });

  it('groups by make in alphabetical order', () => {
    const makes = groupByMake(searchTemplates(VEHICLE_CATALOGUE, '')).map(g => g.make);
    expect(makes).toEqual([...makes].sort((a, b) => a.localeCompare(b, 'nl')));
    expect(makes).toEqual(expect.arrayContaining(['Carado', 'Hymer', 'Knaus', 'Sunlight']));
  });
});
