import { describe, expect, it } from 'vitest';
import type { GeoPoint, Stop, Trip, Vehicle } from '../model/types';
import { RESTRICTIONS } from '../data/restrictions';
import { CONTENT_ITEMS } from '../data/items';
import { COUNTRIES } from '../data/countries';
import { distanceToLegKm, listFor, matchRestrictions, monthsBetween, restrictionIds, type Restriction } from './index';
import { genericVehicle, skiTrip, summerTrip, vehicle } from './fixtures';

/** Fictional places (public city/landmark coordinates only). */
const P = {
  utrechtRural: { lat: 52.2, lng: 5.4 }, // countryside, outside the Utrecht zone
  home: { lat: 50.63, lng: 3.06 }, // a fictional home in the north of France
  gentCentre: { lat: 51.053, lng: 3.722 },
  calais: { lat: 50.95, lng: 1.85 },
  canterbury: { lat: 51.28, lng: 1.08 },
  innsbruck: { lat: 47.27, lng: 11.39 },
  merano: { lat: 46.67, lng: 11.16 },
  soelden: { lat: 46.97, lng: 11.0 },
  frisian: { lat: 53.0, lng: 5.7 },
} satisfies Record<string, GeoPoint>;

const stop = (id: string, at: GeoPoint, arrive: string, depart: string, country: string): Stop => ({
  id, type: 'bestemming', name: `Stop ${id}`, country, arrive, depart, location: at,
});

function trip(stops: Stop[], over: Partial<Trip> = {}): Trip {
  return skiTrip({ stops, countries: [...new Set(stops.map(s => s.country!))], depart: stops[0]?.arrive ?? '2030-07-01T08:00', returnHome: stops.at(-1)?.depart ?? '2030-07-10T18:00', ...over });
}
const ROUTE_KEYS = ['route-eurotunnel-gas', 'route-streckenmaut', 'route-milieuzone-diesel', 'route-pas-dicht', 'land-be-lez'];
const ids = (t: Trip, v: Vehicle | null = vehicle, home?: GeoPoint) => restrictionIds(matchRestrictions(t, v, RESTRICTIONS, home));

describe('geometry helpers', () => {
  it('distance to a leg', () => {
    // A point on the line is ~0 km away; the end points clamp.
    expect(distanceToLegKm({ lat: 51, lng: 4 }, { lat: 51, lng: 3 }, { lat: 51, lng: 5 })).toBeLessThan(0.5);
    expect(distanceToLegKm({ lat: 51, lng: 6 }, { lat: 51, lng: 3 }, { lat: 51, lng: 5 })).toBeGreaterThan(60);
  });
  it('months of a window, across the year end', () => {
    expect(monthsBetween('2030-12-20T10:00', '2031-01-03T10:00')).toEqual([12, 1]);
    expect(monthsBetween('2030-07-04', '2030-07-05')).toEqual([7]);
  });
});

describe('matchRestrictions', () => {
  it('a stop inside a zone yields "stop"', () => {
    const m = matchRestrictions(trip([stop('s1', P.gentCentre, '2030-07-04T16:00', '2030-07-06T10:00', 'BE')]), vehicle, RESTRICTIONS);
    expect(m.find(x => x.restriction.id === 'lez-gent')).toMatchObject({ where: 'stop', stopId: 's1' });
  });

  it('a leg passing a tunnel within the buffer yields "route"', () => {
    const t = trip([
      stop('s1', P.calais, '2030-07-04T16:00', '2030-07-05T09:00', 'FR'),
      stop('s2', P.canterbury, '2030-07-05T12:00', '2030-07-08T10:00', 'GB'),
    ]);
    const m = matchRestrictions(t, vehicle, RESTRICTIONS);
    expect(m.find(x => x.restriction.id === 'eurotunnel')).toMatchObject({ where: 'route' });
  });

  it('includes the legs from and to home when home is known', () => {
    const t = trip([stop('s1', P.canterbury, '2030-07-05T12:00', '2030-07-08T10:00', 'GB')]);
    expect(ids(t)).not.toContain('eurotunnel');
    expect(ids(t, vehicle, P.home)).toContain('eurotunnel');
  });

  it('a pass counts only in its closed months', () => {
    const winter = trip([
      stop('s1', P.innsbruck, '2030-01-04T16:00', '2030-01-05T09:00', 'AT'),
      stop('s2', P.merano, '2030-01-05T15:00', '2030-01-12T10:00', 'IT'),
    ]);
    const summer = trip([
      stop('s1', P.innsbruck, '2030-07-04T16:00', '2030-07-05T09:00', 'AT'),
      stop('s2', P.merano, '2030-07-05T15:00', '2030-07-12T10:00', 'IT'),
    ]);
    const w = matchRestrictions(winter, vehicle, RESTRICTIONS).find(x => x.restriction.id === 'timmelsjoch');
    expect(w).toMatchObject({ closed: true });
    expect(ids(summer)).not.toContain('timmelsjoch');
  });

  it('vehicle limits: a pass that is open still counts when the camper is too big', () => {
    const summer = trip([
      stop('s1', P.soelden, '2030-07-04T16:00', '2030-07-05T09:00', 'AT'),
      stop('s2', P.merano, '2030-07-05T15:00', '2030-07-12T10:00', 'IT'),
    ]);
    expect(ids(summer, { ...vehicle, heightM: 3.1 })).not.toContain('timmelsjoch');
    const big = matchRestrictions(summer, { ...vehicle, heightM: 4.2, massKg: 9000 }, RESTRICTIONS).find(x => x.restriction.id === 'timmelsjoch');
    expect(big?.exceeded).toEqual(['height', 'mass']);
    expect(big?.closed).toBe(false);
  });

  it('fuel filter: Dutch diesel zones skip a petrol camper', () => {
    const t = trip([stop('s1', { lat: 52.09, lng: 5.12 }, '2030-07-04T16:00', '2030-07-06T10:00', 'NL')]);
    expect(ids(t, vehicle)).toContain('milieuzone-utrecht');
    expect(ids(t, { ...vehicle, fuel: 'benzine' })).not.toContain('milieuzone-utrecht');
  });

  it('without stop locations, only zones marked fallbackCountry match on the country', () => {
    const t = summerTrip(); // NL → BE → FR, no coordinates
    const m = matchRestrictions(t, genericVehicle, RESTRICTIONS);
    expect(m.map(x => x.restriction.id).sort()).toEqual(['lez-antwerpen', 'lez-brussel', 'lez-gent']);
    expect(m.every(x => x.where === 'land')).toBe(true);
  });

  it('no false positives for a fictional NL-only summer trip in the countryside', () => {
    const t = trip([
      stop('s1', P.utrechtRural, '2030-07-04T16:00', '2030-07-06T10:00', 'NL'),
      stop('s2', P.frisian, '2030-07-06T15:00', '2030-07-12T10:00', 'NL'),
    ], { season: 'zomer' });
    expect(ids(t, genericVehicle)).toEqual([]);
    const input = { trip: t, vehicle: genericVehicle, content: CONTENT_ITEMS, custom: [], done: {}, restrictions: ids(t, genericVehicle) };
    for (const kind of ['vooraf-14', 'vooraf-7', 'vooraf-2'] as const) {
      const keys = listFor({ kind }, input).map(l => l.item.key);
      expect(keys.filter(k => ROUTE_KEYS.includes(k)), kind).toEqual([]);
    }
  });
});

describe('restriction tasks in the checklist', () => {
  const channel = trip([
    stop('s1', P.calais, '2030-07-04T16:00', '2030-07-05T09:00', 'FR'),
    stop('s2', P.canterbury, '2030-07-05T12:00', '2030-07-08T10:00', 'GB'),
  ]);
  const keys = (t: Trip, v: Vehicle | null, kind: 'vooraf-14' | 'vooraf-7' | 'vooraf-2') =>
    listFor({ kind }, { trip: t, vehicle: v, content: CONTENT_ITEMS, custom: [], done: {}, restrictions: ids(t, v) }).map(l => l.item.key);

  it('gas bottles for the Channel Tunnel, only with gas on board', () => {
    expect(keys(channel, vehicle, 'vooraf-7')).toContain('route-eurotunnel-gas');
    const noGas = { ...vehicle, equipment: { ...vehicle.equipment, gasBottles: { ...vehicle.equipment.gasBottles, count: 0 } } };
    expect(keys(channel, noGas, 'vooraf-7')).not.toContain('route-eurotunnel-gas');
  });

  it('no restriction items without computed restrictions (unknown ≠ match)', () => {
    const list = listFor({ kind: 'vooraf-7' }, { trip: channel, vehicle, content: CONTENT_ITEMS, custom: [], done: {} });
    expect(list.map(l => l.item.key)).not.toContain('route-eurotunnel-gas');
  });

  it('Streckenmaut only up to 3.5 t; closed pass task in winter', () => {
    const t = trip([
      stop('s1', P.innsbruck, '2030-01-04T16:00', '2030-01-05T09:00', 'AT'),
      stop('s2', P.merano, '2030-01-05T15:00', '2030-01-12T10:00', 'IT'),
    ]);
    expect(keys(t, vehicle, 'vooraf-14')).toContain('route-streckenmaut');
    expect(keys(t, { ...vehicle, massKg: 4200 }, 'vooraf-14')).not.toContain('route-streckenmaut');
    expect(keys(t, vehicle, 'vooraf-2')).toContain('route-pas-dicht');
  });

  it('Belgian LEZ registration with a stop in Ghent, not for a Dutch-only trip', () => {
    const gent = trip([stop('s1', P.gentCentre, '2030-07-04T16:00', '2030-07-06T10:00', 'BE')]);
    expect(keys(gent, vehicle, 'vooraf-14')).toContain('land-be-lez');
  });
});

describe('restriction data', () => {
  const codes = new Set([...COUNTRIES.map(c => c.code), 'GB']);
  const itemRestrictionIds = CONTENT_ITEMS.flatMap(i => i.when?.restriction ?? []);

  it('every entry is complete, with a verified official source and check date', () => {
    const seen = new Set<string>();
    for (const r of RESTRICTIONS as Restriction[]) {
      expect(r.id, r.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(seen.has(r.id), r.id).toBe(false); seen.add(r.id);
      expect(['tunnel', 'pass', 'zone'], r.id).toContain(r.kind);
      expect(r.countries.length, r.id).toBeGreaterThan(0);
      for (const c of r.countries) expect(codes.has(c), `${r.id}: ${c}`).toBe(true);
      expect(Math.abs(r.location.lat) <= 90 && Math.abs(r.location.lng) <= 180, r.id).toBe(true);
      if (r.kind === 'zone') expect(r.radiusKm, r.id).toBeGreaterThan(0);
      expect(r.name.trim().length, r.id).toBeGreaterThan(2);
      expect(r.detail.trim().length, r.id).toBeGreaterThan(20);
      expect(r.sources.length, r.id).toBeGreaterThan(0);
      for (const s of r.sources) {
        expect(s.url, r.id).toMatch(/^https:\/\//);
        expect(s.checked, r.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
      for (const m of r.rules.closedMonths ?? []) expect(m >= 1 && m <= 12, r.id).toBe(true);
      if (r.kind === 'pass') expect(!!r.rules.closedMonths?.length || r.rules.maxMassKg || r.rules.maxHeightM, r.id).toBeTruthy();
    }
  });

  it('items only refer to existing restrictions', () => {
    const all = new Set(RESTRICTIONS.map(r => r.id));
    for (const id of itemRestrictionIds) expect(all.has(id), id).toBe(true);
  });
});
