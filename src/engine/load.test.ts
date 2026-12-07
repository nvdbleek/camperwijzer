import { describe, expect, it } from 'vitest';
import type { Vehicle } from '../model/types';
import { bottleFullKg, clampLoad, computeLoad, defaultLoad, LOAD, loadStatus, resolveLoad, runningOrderKg } from './load';
import { genericVehicle, ownerLikeVehicle, skiTrip, vehicle } from './fixtures';

const v = (over: Partial<Vehicle> = {}): Vehicle => ({ ...ownerLikeVehicle, emptyKg: 2900, seats: 4, freshWaterL: 100, ...over });
const trip = skiTrip({ people: { adults: 2, children: 2 } });

describe('weight defaults', () => {
  it('bottle weight follows material and size (alu 11 kg ≈ 16.5, steel 11 kg ≈ 23)', () => {
    expect(bottleFullKg(ownerLikeVehicle)).toBe(16.5);
    expect(bottleFullKg(vehicle)).toBe(23);
    expect(bottleFullKg(genericVehicle)).toBe(10.5);
    expect(bottleFullKg(null)).toBe(LOAD.INCLUDED_BOTTLE_KG);
  });

  it('running order: emptyKg, else max − payload, else unknown', () => {
    expect(runningOrderKg(v())).toBe(2900);
    expect(runningOrderKg(v({ emptyKg: undefined, payloadKg: 450 }))).toBe(3050);
    expect(runningOrderKg(v({ emptyKg: undefined }))).toBeNull();
    expect(runningOrderKg(null)).toBeNull();
  });

  it('defaults: 75/35 kg, 20 L water (never more than the tank), bottles of the vehicle, no bikes', () => {
    const d = defaultLoad(trip, v());
    expect(d).toMatchObject({ adultKg: 75, childKg: 35, waterL: 20, fuelPct: 100, bottles: 2, bottleKg: 16.5, bikes: 0, bikeKg: 25, extras: [] });
    expect(defaultLoad(trip, v({ freshWaterL: 12 })).waterL).toBe(12);
  });

  it('a saved plan overrides only the fields it has', () => {
    const l = resolveLoad(trip, v(), { waterL: 60, adultKg: 80 });
    expect(l.waterL).toBe(60);
    expect(l.adultKg).toBe(80);
    expect(l.childKg).toBe(35);
  });
});

describe('computeLoad', () => {
  it('adds the load and corrects for driver, water, fuel and bottle already in the running order', () => {
    const r = computeLoad(trip, v());
    const kg = Object.fromEntries(r.lines.map(l => [l.id, l.kg]));
    expect(kg.base).toBe(2900);
    expect(kg.people).toBe(2 * 75 + 2 * 35 - 75); // 145
    expect(kg.water).toBe(0); // 20 L is in the running order
    expect(kg.fuel).toBe(6.3); // 10 % of 75 L diesel
    expect(kg.gas).toBe(17); // 2 × 16.5 − 16
    expect(kg.luggage).toBe(100); // 4 × 25
    expect(kg.gear).toBe(50);
    expect(r.totalKg).toBe(Math.round(2900 + 145 + 6.3 + 17 + 100 + 50));
    expect(r.leftKg).toBe(3500 - r.totalKg!);
    expect(r.status).toBe('ok');
    expect(r.persons).toBe(4);
  });

  it('extras, bikes, fitted options and extra water count', () => {
    const r = computeLoad(trip, v(), { waterL: 100, bikes: 2, bikeKg: 20, fittedKg: 80, extras: [{ label: 'Ski', kg: 32 }, { label: 'Kettingen', kg: 10 }] });
    const kg = Object.fromEntries(r.lines.map(l => [l.id, l.kg]));
    expect(kg.water).toBe(80);
    expect(kg.bikes).toBe(40);
    expect(kg.fitted).toBe(80);
    expect(kg.extras).toBe(42);
  });

  it('status thresholds: ok, tight below 5 % of max, over above max', () => {
    expect(loadStatus(3300, 3500)).toBe('ok');
    expect(loadStatus(3325, 3500)).toBe('ok'); // 175 kg left = exactly 5 %
    expect(loadStatus(3326, 3500)).toBe('krap');
    expect(loadStatus(3500, 3500)).toBe('krap');
    expect(loadStatus(3501, 3500)).toBe('te-zwaar');
    expect(loadStatus(null, 3500)).toBe('onbekend');
    expect(loadStatus(3000, 0)).toBe('onbekend');
  });

  it('unknown running order: no total, status unknown', () => {
    const r = computeLoad(trip, v({ emptyKg: undefined }));
    expect(r.totalKg).toBeNull();
    expect(r.status).toBe('onbekend');
    expect(r.leftKg).toBeNull();
  });

  it('bike carrier: bikes + carrier against the rear-wall limit', () => {
    expect(computeLoad(trip, v()).rack.status).toBe('geen');
    const two = computeLoad(trip, v(), { bikes: 2, bikeKg: 20 });
    expect(two.rack).toEqual({ status: 'ok', kg: 52, maxKg: 60 });
    const ebikes = computeLoad(trip, v(), { bikes: 2 });
    expect(ebikes.rack).toEqual({ status: 'te-zwaar', kg: 62, maxKg: 60 });
    expect(computeLoad(trip, genericVehicle, { bikes: 1 }).rack.status).toBe('onbekend');
  });

  it('more persons than seats is flagged', () => {
    expect(computeLoad(skiTrip({ people: { adults: 2, children: 3 } }), v()).seatsOver).toBe(true);
    expect(computeLoad(trip, v()).seatsOver).toBe(false);
  });

  it('advice when over: less water, a bottle less, alu instead of steel, bikes, forward, weighbridge', () => {
    const over = computeLoad(trip, v({ equipment: { ...vehicle.equipment, bikeRackMaxKg: 60 } }), { waterL: 100, bikes: 2, fittedKg: 200, extras: [{ label: 'x', kg: 10 }] });
    expect(over.status).toBe('te-zwaar');
    expect(over.advice).toEqual([
      { id: 'water', saveKg: 80 },
      { id: 'gas', saveKg: 23 },
      { id: 'steel', saveKg: 13 },
      { id: 'bikes', saveKg: 25 },
      { id: 'extras' },
      { id: 'forward' },
      { id: 'weighbridge' },
    ]);
    expect(computeLoad(trip, v()).advice).toEqual([]);
  });
});

describe('clampLoad', () => {
  it('keeps the plan inside the rules: ranges, whole bottles/bikes, at most 6 named lines', () => {
    const c = clampLoad({
      adultKg: 300, waterL: -5, fuelPct: 62.345, bottles: 2.6, bikes: 20, fittedKg: Number.NaN,
      extras: [{ label: '  Ski  ', kg: 32.04 }, { label: '   ', kg: 4 }, { label: 'x'.repeat(50), kg: 900 },
        ...Array.from({ length: 6 }, (_, i) => ({ label: `L${i}`, kg: 1 }))],
    });
    expect(c).toEqual({
      adultKg: 250, waterL: 0, fuelPct: 62.3, bottles: 3, bikes: 8,
      extras: [{ label: 'Ski', kg: 32 }, { label: 'x'.repeat(40), kg: 500 }, ...Array.from({ length: 4 }, (_, i) => ({ label: `L${i}`, kg: 1 }))],
    });
  });
});
