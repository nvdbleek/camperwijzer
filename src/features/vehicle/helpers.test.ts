import { describe, expect, it } from 'vitest';
import { addMonths, caradoI338Template, cleanVehicle, daysUntil, dueInfo, emptyVehicle, markDone, worstDue } from './helpers';

describe('maintenance due computation', () => {
  it('counts calendar days', () => {
    expect(daysUntil('2026-12-14', '2026-12-04')).toBe(10);
    expect(daysUntil('2026-12-04', '2026-12-04')).toBe(0);
    expect(daysUntil('2026-12-01', '2026-12-04')).toBe(-3);
    expect(daysUntil('2027-03-29', '2027-03-27')).toBe(2); // across DST change
    expect(daysUntil('', '2026-12-04')).toBeNull();
    expect(daysUntil('2026-02-30', '2026-12-04')).toBeNull();
  });
  it('labels the badge', () => {
    const t = '2026-12-04';
    expect(dueInfo({ due: '' }, t)).toMatchObject({ state: 'onbekend', label: 'Datum invullen' });
    expect(dueInfo({ due: '2026-11-30' }, t)).toMatchObject({ state: 'verlopen', label: '4 dagen verlopen' });
    expect(dueInfo({ due: '2026-12-03' }, t)).toMatchObject({ state: 'verlopen', label: 'Gisteren verlopen' });
    expect(dueInfo({ due: '2026-12-04' }, t)).toMatchObject({ state: 'vandaag' });
    expect(dueInfo({ due: '2026-12-05' }, t)).toMatchObject({ state: 'binnenkort', label: 'Verloopt morgen' });
    expect(dueInfo({ due: '2027-01-03' }, t)).toMatchObject({ state: 'binnenkort', days: 30, label: 'Verloopt over 30 dagen' });
    expect(dueInfo({ due: '2027-01-04' }, t)).toMatchObject({ state: 'ok', days: 31 });
  });
  it('adds months, clamping to month end', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2027-12-15', 12)).toBe('2028-12-15');
    expect(addMonths('2028-02-29', 12)).toBe('2029-02-28');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonths('nonsense', 3)).toBe('nonsense');
  });
  it('marks done from today', () => {
    expect(markDone({ key: 'apk', label: 'APK', due: '2026-01-01', intervalMonths: 12 }, '2026-12-04').due).toBe('2027-12-04');
    expect(markDone({ key: 'x', label: 'X', due: '', intervalMonths: 0 }, '2026-12-04').due).toBe('2027-12-04');
  });
  it('finds the most urgent item', () => {
    const items = [
      { key: 'a', label: 'A', due: '2027-06-01', intervalMonths: 12 },
      { key: 'b', label: 'B', due: '2026-12-10', intervalMonths: 12 },
      { key: 'c', label: 'C', due: '', intervalMonths: 12 },
    ];
    expect(worstDue(items, '2026-12-04')?.days).toBe(6);
    expect(worstDue([items[2]!], '2026-12-04')).toBeNull();
  });
});

describe('vehicle template and cleaning', () => {
  it('fills the Carado template without serial numbers and keeps maintenance', () => {
    const v = emptyVehicle('v1');
    v.maintenance[0]!.due = '2027-05-01';
    const t = caradoI338Template(v);
    expect(t.id).toBe('v1');
    expect(t).toMatchObject({ make: 'Carado', model: 'I338', year: 2025, massKg: 3500, gearbox: 'automaat', gears: 9, bodyType: 'integraal' });
    expect(t.equipment).toMatchObject({ heating: 'combi-e', heatingElectricW: [900, 1800], gasBottles: { count: 2, kg: 11, material: 'alu' }, battery: 'agm', solar: false, bikeRackMaxKg: 60 });
    expect(t.maintenance[0]!.due).toBe('2027-05-01');
    expect(JSON.stringify(t)).not.toMatch(/vin|serie|chassisnummer/i);
  });
  it('drops undefined and empty values for Firestore', () => {
    const v = { ...emptyVehicle('v1'), emptyKg: undefined, chassis: '', lengthM: Number.NaN };
    v.equipment.bikeRackMaxKg = undefined;
    const c = cleanVehicle(v) as unknown as Record<string, unknown>;
    expect('id' in c).toBe(false);
    expect('emptyKg' in c).toBe(false);
    expect('chassis' in c).toBe(false);
    expect('lengthM' in c).toBe(false);
    expect('bikeRackMaxKg' in (c.equipment as object)).toBe(false);
  });
});
