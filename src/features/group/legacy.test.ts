import { describe, expect, it } from 'vitest';
import { convertLegacyCheck, convertLegacyCustom, convertLegacyTrip, withoutId } from './legacy';

const ctx = { uid: 'u1', timezone: 'Europe/Amsterdam', now: 1000 };

describe('convertLegacyTrip', () => {
  it('maps the old fields and fills the new ones', () => {
    const t = convertLegacyTrip('t1', { name: ' Wintertrip ', season: 'winter', ski: true, countries: ['NL', 'DE', 'AT'], created: 500, by: 'old' }, ctx);
    expect(t).toEqual({
      id: 't1', name: 'Wintertrip', vehicleId: null, season: 'winter', ski: true, countries: ['NL', 'DE', 'AT'],
      people: { adults: 2, children: 0 }, depart: '', returnHome: '', timezone: 'Europe/Amsterdam', stops: [],
      phase: { kind: 'voorbereiding' }, assignments: {}, created: 500, createdBy: 'u1',
    });
  });
  it('is defensive about missing or odd data', () => {
    const t = convertLegacyTrip('t2', { season: 'lente', ski: true, countries: ['BE', 3, ''] }, ctx);
    expect(t.name).toBe('Trip uit de oude app');
    expect(t.season).toBe('zomer');
    expect(t.ski).toBe(false); // ski only in winter
    expect(t.countries).toEqual(['BE']);
    expect(t.created).toBe(1000);
  });
  it('keeps tussen-season', () => {
    expect(convertLegacyTrip('t3', { season: 'tussen' }, ctx).season).toBe('tussen');
  });
});

describe('convertLegacyCheck', () => {
  it('moves the old display name to byName', () => {
    expect(convertLegacyCheck({ done: true, by: 'Iemand', at: 42 })).toEqual({ done: true, by: null, byName: 'Iemand', at: 42 });
  });
  it('defaults', () => {
    expect(convertLegacyCheck({})).toEqual({ done: false, by: null, at: null });
  });
});

describe('convertLegacyCustom', () => {
  it('turns own items into packing items for everyone', () => {
    const items = convertLegacyCustom({ custom: [{ k: 'o-abc', txt: ' Fietsslot ' }, { k: 'x' }, null, { k: 'a/b', txt: 'Pad' }] }, ctx);
    expect(items).toEqual([
      { id: 'o-abc', moment: 'inpakken', text: 'Fietsslot', profile: 'iedereen', created: 1000, createdBy: 'u1' },
      { id: 'a-b', moment: 'inpakken', text: 'Pad', profile: 'iedereen', created: 1000, createdBy: 'u1' },
    ]);
    expect(convertLegacyCustom({}, ctx)).toEqual([]);
  });
});

it('withoutId strips the id', () => {
  expect(withoutId({ id: 'x', a: 1 })).toEqual({ a: 1 });
});
