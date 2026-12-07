// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { CustomItem, Trip } from '../../model/types';
import type { ShoppingItem } from '../../model/shopping';
import { buildTripCopy, copyName, copyOffset, remapItemOrCheckKey, shiftLocal, type CopySource } from './tripCopy';
import { localToUtc } from '../../engine/time';

// Fictional trip (public repo).
const trip = (): Trip => ({
  id: 'old', name: 'Wintersport 2026', vehicleId: 'v1', season: 'winter', ski: true, countries: ['NL', 'DE', 'AT'],
  people: { adults: 2, children: 1 }, depart: '2026-12-18T07:00', returnHome: '2026-12-28T18:00', timezone: 'Europe/Amsterdam',
  stops: [
    { id: 'a', type: 'tussenstop', name: 'Stellplatz Voorbeeld', country: 'DE', arrive: '2026-12-18T17:00', depart: '2026-12-19T09:00', location: { lat: 49, lng: 10 } },
    { id: 'b', type: 'bestemming', name: 'Camping Voorbeeld', country: 'AT', arrive: '2026-12-19T15:30', depart: '2026-12-28T09:00',
      site: { amps: 16, pitchGas: true, questions: ['Stekker?'] }, heating: 'gas-elektrisch' },
  ],
  phase: { kind: 'op-stop', stopId: 'b' },
  assignments: {
    'vignet-at': { type: 'member', uid: 'papa' },
    'eigen-c1': { type: 'profile', id: 'kinderen' },
    'aankomst-bestemming@b:eigen-c2-terug': { type: 'member', uid: 'mama' },
    'dagelijks@b@2026-12-20:sneeuw': { type: 'profile', id: 'ouders' },
    'eigen-weg': { type: 'member', uid: 'oud-lid' },
    'iets': { type: 'profile', id: 'verwijderd' },
    'eigen-vast1': { type: 'profile', id: 'ouders' },
  },
  gas: { bottlesFull: 0, inUseSince: 5, startLevel: 0.3 },
  created: 1, createdBy: 'mama',
});
const custom: CustomItem[] = [
  { id: 'c1', moment: 'inpakken', text: 'Knuffel', profile: 'kinderen', created: 1, createdBy: 'kind' },
  { id: 'c2', moment: 'aankomst-bestemming', text: 'Fietsslot aan het hek', profile: 'ouders', pairText: 'Fietsslot terug', stopId: 'b', created: 1, createdBy: 'mama' },
  { id: 'c3', moment: 'aankomst-tussenstop', text: 'Weg', profile: 'ouders', stopId: 'gone', created: 1, createdBy: 'mama' },
];
const shopping: ShoppingItem[] = [
  { id: 'x1', text: 'melk', qty: '2', category: 'boodschappen', stopId: 'a', done: true, by: 'papa', byName: 'Papa', at: 3, claimedBy: 'kind', claimedName: 'Kind', createdBy: 'kind', created: 2 },
  { id: 'x2', text: 'zonnebrand', done: false, createdBy: 'papa', created: 2 },
];
const src = (): CopySource => ({ trip: trip(), custom, shopping, memberUids: ['papa', 'mama', 'kind'], profileIds: ['iedereen', 'ouders', 'kinderen'] });
let n = 0;
const ids = (k: string) => `${k}-${++n}`;
const build = (over = {}) => { n = 0; return buildTripCopy(src(), { departDate: '2027-12-17', name: 'Wintersport 2027', shopping: true, assignments: true, ...over }, ids, 'papa', 99); };

describe('date shifting', () => {
  it('moves by calendar days and keeps local times, across months, years and leap days', () => {
    expect(shiftLocal('2026-12-28T18:00', 4)).toBe('2027-01-01T18:00');
    expect(shiftLocal('2028-02-28T07:15', 1)).toBe('2028-02-29T07:15');
    expect(shiftLocal('2027-03-01T09:00', -1)).toBe('2027-02-28T09:00');
    expect(shiftLocal('', 3)).toBe('');
    expect(copyOffset(trip(), '2027-12-17')).toBe(364);
  });

  it('is DST-safe: a wall-clock time stays the same even when the shift crosses a DST change', () => {
    // 07:00 in winter time → 07:00 in summer time (UTC offset changes, the local time does not).
    const t = { ...trip(), depart: '2027-03-20T07:00' };
    const moved = shiftLocal(t.depart, copyOffset(t, '2027-04-03'));
    expect(moved).toBe('2027-04-03T07:00');
    expect(new Date(localToUtc(moved, 'Europe/Amsterdam')).toISOString()).toBe('2027-04-03T05:00:00.000Z');
    // The departure day of the DST switch itself keeps its time too.
    expect(shiftLocal('2027-03-27T02:30', 1)).toBe('2027-03-28T02:30');
  });

  it('moves every stop and the return by the same offset (multi-stop)', () => {
    const c = build().trip;
    expect(c.depart).toBe('2027-12-17T07:00');
    expect(c.returnHome).toBe('2027-12-27T18:00');
    expect(c.stops.map(s => [s.arrive, s.depart])).toEqual([
      ['2027-12-17T17:00', '2027-12-18T09:00'], ['2027-12-18T15:30', '2027-12-27T09:00'],
    ]);
  });

  it('renames the year in the name', () => {
    expect(copyName(trip(), '2027-12-17')).toBe('Wintersport 2027');
    expect(copyName({ ...trip(), name: 'Skivakantie' }, '2027-12-17')).toBe('Skivakantie');
  });
});

describe('buildTripCopy', () => {
  it('copies the trip set-up with new ids and new stop ids', () => {
    const { trip: c } = build();
    expect(c.id).toMatch(/^trip-/);
    expect(c).toMatchObject({ name: 'Wintersport 2027', vehicleId: 'v1', season: 'winter', ski: true, countries: ['NL', 'DE', 'AT'],
      people: { adults: 2, children: 1 }, timezone: 'Europe/Amsterdam', created: 99, createdBy: 'papa' });
    expect(c.stops.map(s => s.id)).toEqual(['s1', 's2']);
    expect(c.stops[1]).toMatchObject({ name: 'Camping Voorbeeld', type: 'bestemming', site: { amps: 16, pitchGas: true, questions: ['Stekker?'] }, heating: 'gas-elektrisch' });
    expect(c.stops[0]!.location).toEqual({ lat: 49, lng: 10 });
  });

  it('does not copy the state of the old trip', () => {
    const { trip: c } = build();
    expect(c.phase).toEqual({ kind: 'voorbereiding' });
    expect(c.gas).toBeUndefined();
    expect('gas' in c).toBe(false);
  });

  it('re-maps own items to new ids and new stop ids; items of a missing stop are dropped', () => {
    const { custom: cs } = build();
    expect(cs.map(c => [c.text, c.stopId, c.createdBy, c.created])).toEqual([
      ['Knuffel', undefined, 'papa', 99], ['Fietsslot aan het hek', 's2', 'papa', 99],
    ]);
    expect(cs.every(c => c.id.startsWith('custom-'))).toBe(true);
    expect(cs[1]!.pairText).toBe('Fietsslot terug');
  });

  it('re-maps assignments (item keys, check ids, daily dates); drops former members and profiles', () => {
    const { trip: c, custom: cs } = build();
    const [c1, c2] = cs.map(x => x.id);
    expect(c.assignments).toEqual({
      'vignet-at': { type: 'member', uid: 'papa' },
      [`eigen-${c1}`]: { type: 'profile', id: 'kinderen' },
      [`aankomst-bestemming@s2:eigen-${c2}-terug`]: { type: 'member', uid: 'mama' },
      'dagelijks@s2@2027-12-19:sneeuw': { type: 'profile', id: 'ouders' },
      'eigen-vast1': { type: 'profile', id: 'ouders' },
    });
    expect(build({ assignments: false }).trip.assignments).toEqual({});
    expect(remapItemOrCheckKey('vertrek-tussenstop@zz:x', new Map(), new Map(), 0)).toBeNull();
  });

  it('shopping list: optional, unticked, unclaimed, stop re-mapped', () => {
    expect(build({ shopping: false }).shopping).toEqual([]);
    const s = build().shopping;
    expect(s.map(({ id: _id, ...x }) => x)).toEqual([
      { text: 'melk', qty: '2', category: 'boodschappen', stopId: 's1', done: false, createdBy: 'papa', created: 99 },
      { text: 'zonnebrand', done: false, createdBy: 'papa', created: 99 },
    ]);
  });
});
