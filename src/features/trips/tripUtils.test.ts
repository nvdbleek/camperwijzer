import { describe, expect, it } from 'vitest';
import { parseLocation } from './geo';
import { bucketOf, clean, nextPhaseStep, tripErrors, validateTrip, visibleFor, withImplicitReturn, withoutImplicitReturn } from './tripUtils';
import { skiTrip } from '../../engine/fixtures';
import { localToUtc } from '../../engine';

describe('parseLocation', () => {
  it('parses plain coordinates and map links', () => {
    expect(parseLocation('47.123456, 11.654321')).toEqual({ lat: 47.123456, lng: 11.654321 });
    expect(parseLocation('47.1 11.2')).toEqual({ lat: 47.1, lng: 11.2 });
    expect(parseLocation('https://www.google.com/maps/@47.1000,11.2000,15z')).toEqual({ lat: 47.1, lng: 11.2 });
    expect(parseLocation('https://www.google.com/maps/place/Voorbeeld/@47.0,11.0,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d47.15!4d11.25')).toEqual({ lat: 47.15, lng: 11.25 });
    expect(parseLocation('https://maps.google.com/?q=-33.5,151.25')).toEqual({ lat: -33.5, lng: 151.25 });
    expect(parseLocation('https://www.google.com/maps/search/?api=1&query=47.1%2C11.2')).toEqual({ lat: 47.1, lng: 11.2 });
    expect(parseLocation('geo:47.1,11.2')).toEqual({ lat: 47.1, lng: 11.2 });
  });
  it('rejects garbage and out-of-range values', () => {
    expect(parseLocation('Camping Voorbeeld')).toBeNull();
    expect(parseLocation('https://maps.app.goo.gl/abc')).toBeNull();
    expect(parseLocation('95, 11')).toBeNull();
  });
});

describe('validateTrip', () => {
  it('accepts the fixture', () => expect(validateTrip(skiTrip())).toEqual([]));
  it('requires chronological stops within the trip', () => {
    const t = skiTrip();
    t.stops = [t.stops[1], t.stops[0]];
    expect(validateTrip(t).some(e => e.includes('aankomst ligt vóór'))).toBe(true);
    const t2 = skiTrip({ returnHome: '2030-01-10T12:00' });
    expect(validateTrip(t2).some(e => e.includes('na de terugkomst'))).toBe(true);
    const t3 = skiTrip({ depart: '2030-01-05T07:00' });
    expect(validateTrip(t3).some(e => e.includes('vóór het vertrek'))).toBe(true);
  });
  it('requires name and dates', () => {
    expect(validateTrip(skiTrip({ name: ' ', depart: '' })).length).toBe(2);
  });
  it('links each error to its field', () => {
    const t = skiTrip({ name: '' });
    t.stops = [{ ...t.stops[0], depart: '' }, t.stops[1]];
    expect(tripErrors(t).map(e => e.field)).toEqual(['name', 'stop-s1-depart']);
  });
  it('lets the final destination leave at the return-home time', () => {
    const t = skiTrip();
    t.stops = [t.stops[0], { ...t.stops[1], depart: '' }];
    expect(tripErrors(t)).toEqual([]);
    const saved = withImplicitReturn(t);
    expect(saved.stops[1].depart).toBe(t.returnHome);
    expect(withoutImplicitReturn(saved).stops[1].depart).toBe('');
  });
  it('still requires the departure of a stop that is not the final destination', () => {
    const t = skiTrip();
    t.stops = [{ ...t.stops[0], depart: '' }, t.stops[1]];
    expect(tripErrors(t).map(e => e.field)).toContain('stop-s1-depart');
    const u = skiTrip();
    u.stops = [u.stops[0], { ...u.stops[1], type: 'tussenstop', depart: '' }];
    expect(tripErrors(u).map(e => e.field)).toContain('stop-s2-depart');
  });
});

describe('phases', () => {
  it('walks through the stops', () => {
    let t = skiTrip();
    const labels: string[] = [];
    for (let i = 0; i < 10; i++) {
      const s = nextPhaseStep(t);
      if (!s) break;
      labels.push(`${s.label}|${s.event.stopId}:${s.event.kind}`);
      t = { ...t, phase: s.phase };
    }
    expect(labels).toEqual([
      'We vertrekken|home:exit', 'Aangekomen bij Stellplatz Voorbeeld|s1:enter', 'We vertrekken weer|s1:exit',
      'Aangekomen bij Camping Voorbeeld|s2:enter', 'We vertrekken weer|s2:exit', 'Thuis|home:enter',
    ]);
  });
  it('buckets trips', () => {
    const t = skiTrip();
    expect(bucketOf(t, localToUtc('2029-12-01T00:00', 'Europe/Amsterdam'))).toBe('gepland');
    expect(bucketOf(t, localToUtc('2030-01-06T00:00', 'Europe/Amsterdam'))).toBe('nu');
    expect(bucketOf(t, localToUtc('2030-02-01T00:00', 'Europe/Amsterdam'))).toBe('voorbij');
    expect(bucketOf({ ...t, phase: { kind: 'op-stop', stopId: 's2' } }, 0)).toBe('nu');
  });
});

describe('filters & clean', () => {
  const me = { uid: 'u1', profiles: ['ouders'] };
  it('nests mine ⊂ profiles ⊂ all', () => {
    expect(visibleFor('mine', { type: 'profile', id: 'ouders' }, null, me)).toBe(false);
    expect(visibleFor('mine', { type: 'profile', id: 'ouders' }, 'u1', me)).toBe(true);
    expect(visibleFor('mine', { type: 'member', uid: 'u1' }, null, me)).toBe(true);
    expect(visibleFor('profiles', { type: 'profile', id: 'ouders' }, null, me)).toBe(true);
    expect(visibleFor('profiles', { type: 'profile', id: 'iedereen' }, null, me)).toBe(true);
    expect(visibleFor('profiles', { type: 'profile', id: 'ouders' }, 'u2', me)).toBe(false);
    expect(visibleFor('profiles', { type: 'profile', id: 'keuken' }, null, me)).toBe(false);
    expect(visibleFor('all', { type: 'member', uid: 'u2' }, null, me)).toBe(true);
  });
  it('strips undefined', () => {
    expect(clean({ a: 1, b: undefined, c: [{ d: undefined, e: 2 }] })).toEqual({ a: 1, c: [{ e: 2 }] });
  });
});
