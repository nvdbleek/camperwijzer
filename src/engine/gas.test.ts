// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { MomentRef, Stop, Trip, Vehicle } from '../model/types';
import { CONTENT_ITEMS } from '../data/items';
import {
  daysUntil, electricW, estimateGas, gasAfterRefill, gasAfterSwap, gasReminderDue, gasState, heatingModeOf, hourTemp,
  kgPerDay, listFor, localToUtc, seasonTemp, tempsFromWeather, type DailyTemps,
} from './index';
import { skiTrip, vehicle } from './fixtures';

const TZ = 'Europe/Amsterdam';
const DAY = 86_400_000;
const gasOnly: Vehicle = { ...vehicle, equipment: { ...vehicle.equipment, heating: 'combi-gas', heatingElectricW: undefined } };
const stop = (over: Partial<Stop> = {}): Stop => ({ id: 'x', type: 'bestemming', name: 'X', arrive: '', depart: '', site: { amps: 16 }, ...over });
const at = (s: Stop) => ({ kind: 'stop' as const, stop: s });
const flat = (t: number) => ({ min: t, max: t });
/** The ski trip without gas on the pitch. */
const noGrid = (over: Partial<Trip> = {}) => {
  const t = skiTrip(over);
  return { ...t, stops: t.stops.map(s => ({ ...s, site: { ...s.site, pitchGas: false } })) };
};
const utc = (ldt: string) => localToUtc(ldt, TZ);

describe('daily use (calibration, Combi 6 on gas only)', () => {
  it('≈ 1–1.5 kg mild, 2–3 kg at 0 °C, 3–4.5 kg at −10 °C', () => {
    const s = at(stop());
    expect(kgPerDay(s, flat(10), gasOnly)).toBeGreaterThan(1);
    expect(kgPerDay(s, flat(10), gasOnly)).toBeLessThan(1.5);
    expect(kgPerDay(s, flat(0), gasOnly)).toBeGreaterThan(2);
    expect(kgPerDay(s, flat(0), gasOnly)).toBeLessThan(3);
    expect(kgPerDay(s, flat(-10), gasOnly)).toBeGreaterThan(3);
    expect(kgPerDay(s, flat(-10), gasOnly)).toBeLessThan(4.5);
  });

  it('a daily curve averages to about the same as its mean', () => {
    const s = at(stop());
    expect(kgPerDay(s, { min: -5, max: 5 }, gasOnly)).toBeCloseTo(kgPerDay(s, flat(0), gasOnly), 1);
  });

  it('only cooking + hot water when it is warm', () => {
    expect(kgPerDay(at(stop()), flat(25), gasOnly)).toBeCloseTo(0.18, 2);
  });

  it('absorber fridge on gas at a stop without power', () => {
    const withPower = kgPerDay(at(stop()), flat(25), gasOnly);
    const noPower = kgPerDay(at(stop({ site: { amps: 0 } })), flat(25), gasOnly);
    expect(noPower - withPower).toBeCloseTo(0.3, 2);
    // Unknown amps: a stopover is assumed without power, a destination with.
    expect(kgPerDay(at(stop({ type: 'tussenstop', site: {} })), flat(25), gasOnly)).toBeCloseTo(noPower, 5);
    expect(kgPerDay(at(stop({ site: {} })), flat(25), gasOnly)).toBeCloseTo(withPower, 5);
  });

  it('gas grid on the pitch: no bottle gas at all', () => {
    expect(kgPerDay(at(stop({ site: { amps: 16, pitchGas: true } })), flat(-15), gasOnly)).toBe(0);
  });

  it('electric heating cuts gas strongly: 1800 W covers the Alps default (−5/+3 °C), 900 W part of it', () => {
    const alps = seasonTemp('winter', 'AT');
    const gas = kgPerDay(at(stop({ heating: 'gas' })), alps, vehicle);
    const e1800 = kgPerDay(at(stop({ site: { amps: 16 } })), alps, vehicle);
    const e900 = kgPerDay(at(stop({ site: { amps: 6 } })), alps, vehicle);
    expect(gas).toBeGreaterThan(2.5);
    expect(e1800).toBeLessThan(0.15); // cooking only
    expect(e900).toBeGreaterThan(0.4);
    expect(e900).toBeLessThan(1.5);
    // Hard frost: 1800 W no longer covers the nights.
    expect(kgPerDay(at(stop()), { min: -15, max: -7 }, vehicle)).toBeGreaterThan(0.3);
    // Electric only: never gas for heating.
    expect(kgPerDay(at(stop({ heating: 'elektrisch' })), { min: -15, max: -7 }, vehicle)).toBeCloseTo(0.08, 2);
  });

  it('daily curve: coldest at 04:00, warmest at 16:00', () => {
    expect(hourTemp({ min: -5, max: 3 }, 4)).toBeCloseTo(-5);
    expect(hourTemp({ min: -5, max: 3 }, 16)).toBeCloseTo(3);
  });
});

describe('gas checklist items follow the gas grid (real content)', () => {
  const keysAt = (ref: MomentRef, trip: Trip) =>
    listFor(ref, { trip, vehicle, content: CONTENT_ITEMS, custom: [], done: {} }).map(l => l.item.key);
  const day = { kind: 'dagelijks' as const, stopId: 's2', date: '2030-01-07' };
  it('on the gas grid: hose connect ↔ disconnect pair, no daily gas level check', () => {
    expect(keysAt({ kind: 'aankomst-bestemming', stopId: 's2' }, skiTrip())).toContain('best-gasslang');
    expect(keysAt({ kind: 'vertrek-bestemming', stopId: 's2' }, skiTrip())).toContain('best-gasslang-terug');
    expect(keysAt(day, skiTrip())).not.toContain('dag-gasniveau');
  });
  it('on bottles: no hose, daily gas level check', () => {
    expect(keysAt({ kind: 'aankomst-bestemming', stopId: 's2' }, noGrid())).not.toContain('best-gasslang');
    expect(keysAt({ kind: 'vertrek-bestemming', stopId: 's2' }, noGrid())).not.toContain('best-gasslang-terug');
    expect(keysAt(day, noGrid())).toContain('dag-gasniveau');
  });
});

describe('heating mode and electric power', () => {
  it('largest Combi E step that fits the amps', () => {
    expect(electricW(stop({ site: { amps: 16 } }), vehicle)).toBe(1800);
    expect(electricW(stop({ site: { amps: 10 } }), vehicle)).toBe(1800);
    expect(electricW(stop({ site: { amps: 6 } }), vehicle)).toBe(900);
    expect(electricW(stop({ site: { amps: 4 } }), vehicle)).toBe(0);
    expect(electricW(stop({ site: {} }), vehicle)).toBe(1800);
    expect(electricW(stop(), gasOnly)).toBe(0);
  });

  it('default mode from the amps; the family choice wins; no Combi E → gas', () => {
    expect(heatingModeOf(stop({ site: { amps: 10 } }), vehicle)).toBe('gas-elektrisch');
    expect(heatingModeOf(stop({ site: { amps: 4 } }), vehicle)).toBe('gas');
    expect(heatingModeOf(stop({ site: {} }), vehicle)).toBe('gas');
    expect(heatingModeOf(stop({ site: { amps: 4 }, heating: 'elektrisch' }), vehicle)).toBe('elektrisch');
    expect(heatingModeOf(stop({ heating: 'elektrisch' }), gasOnly)).toBe('gas');
  });
});

describe('gas state', () => {
  it('defaults: all full at departure, one in use', () => {
    const s = gasState(skiTrip(), vehicle, TZ)!;
    expect(s).toEqual({ bottles: 2, bottleKg: 11, bottlesFull: 1, inUseSince: utc('2030-01-04T07:00'), startLevel: 1 });
    expect(gasState(skiTrip(), null, TZ)).toBeNull();
  });

  it('swap and refill', () => {
    const now = 1_000;
    expect(gasAfterSwap(undefined, vehicle, now)).toEqual({ bottlesFull: 0, inUseSince: now, lastSwapAt: now });
    expect(gasAfterSwap({ bottlesFull: 0 }, vehicle, now).bottlesFull).toBe(0);
    expect(gasAfterRefill({ bottlesFull: 0, inUseSince: 5 }, vehicle, now)).toEqual({ bottlesFull: 1, inUseSince: 5 });
    expect(gasAfterRefill({ bottlesFull: 1 }, vehicle, now).bottlesFull).toBe(1); // at most count − 1
    const single = { ...vehicle, equipment: { ...vehicle.equipment, gasBottles: { count: 1, kg: 11, material: 'alu' as const } } };
    expect(gasAfterRefill({ bottlesFull: 0, inUseSince: 5 }, single, now)).toEqual({ bottlesFull: 0, inUseSince: now, lastSwapAt: now });
  });
});

describe('estimateGas', () => {
  const before = utc('2030-01-01T12:00');

  it('before the trip: nothing used, need for the trip, both bottles left', () => {
    const e = estimateGas({ trip: noGrid({ stops: noGrid().stops.map(s => ({ ...s, heating: 'gas' as const })) }), vehicle, now: before, timezone: TZ })!;
    expect(e.usedKg).toBe(0);
    expect(e.totalLeftKg).toBe(22);
    expect(e.where).toBe('thuis');
    // ≈ 9 days on gas in the Alps winter: ≈ 2.5–3 kg/day.
    expect(e.needKg).toBeGreaterThan(18);
    expect(e.needKg).toBeLessThan(30);
    expect(e.currentEmptyAt).not.toBeNull();
    expect(e.currentEmptyAt!).toBeGreaterThan(utc('2030-01-06T00:00'));
    expect(e.tempSource).toBe('seizoen');
  });

  it('gas grid at the destination: only the drive and the stopover use the bottles', () => {
    const e = estimateGas({ trip: skiTrip(), vehicle, now: before, timezone: TZ })!;
    expect(e.needKg).toBeLessThan(4);
    expect(e.currentEmptyAt).toBeNull(); // lasts the trip
    expect(e.totalEmptyAt).toBeNull();
  });

  it('on the gas grid now', () => {
    const now = utc('2030-01-07T12:00');
    const e = estimateGas({ trip: skiTrip({ phase: { kind: 'op-stop', stopId: 's2' } }), vehicle, now, timezone: TZ })!;
    expect(e.onGrid).toBe(true);
    expect(e.kgPerDayNow).toBe(0);
    expect(gasReminderDue(e, now)).toBe(false);
  });

  it('during the trip: used since the swap, days left and the empty date', () => {
    const now = utc('2030-01-08T12:00');
    const trip = noGrid({
      phase: { kind: 'op-stop', stopId: 's2' },
      stops: noGrid().stops.map(s => ({ ...s, heating: 'gas' as const })),
      gas: { bottlesFull: 1, inUseSince: utc('2030-01-05T15:00') },
    });
    const e = estimateGas({ trip, vehicle, now, timezone: TZ })!;
    expect(e.where).toBe('stop');
    expect(e.stopId).toBe('s2');
    expect(e.mode).toBe('gas');
    expect(e.usedKg).toBeGreaterThan(6); // 3 days ≈ 2.7 kg/day
    expect(e.usedKg).toBeLessThan(10);
    expect(e.currentLeftKg).toBeCloseTo(11 - e.usedKg, 5);
    expect(e.totalLeftKg).toBeCloseTo(22 - e.usedKg, 5);
    expect(e.kgPerDayNow).toBeGreaterThan(2);
    const d = daysUntil(e.currentEmptyAt, now)!;
    expect(d).toBeGreaterThan(0.5);
    expect(d).toBeLessThan(2);
    expect(e.totalEmptyAt).toBeNull(); // spare lasts until home
  });

  it('weather data overrides the season defaults', () => {
    const trip = noGrid({ stops: noGrid().stops.map(s => ({ ...s, heating: 'gas' as const })) });
    const cold: DailyTemps = {};
    for (let d = 4; d <= 13; d++) cold[`2030-01-${String(d).padStart(2, '0')}`] = { min: -18, max: -10 };
    const base = estimateGas({ trip, vehicle, now: before, timezone: TZ })!;
    const e = estimateGas({ trip, vehicle, now: before, timezone: TZ, temps: cold })!;
    expect(e.tempSource).toBe('weer');
    expect(e.needKg).toBeGreaterThan(base.needKg * 1.4);
    expect(e.totalEmptyAt).not.toBeNull(); // 22 kg is not enough at −14 °C on gas
  });

  it('bottle estimated empty in the past: DuoControl runs on the spare', () => {
    const now = utc('2030-01-10T12:00');
    const trip = noGrid({
      phase: { kind: 'op-stop', stopId: 's2' },
      stops: noGrid().stops.map(s => ({ ...s, heating: 'gas' as const })),
      gas: { bottlesFull: 1, inUseSince: utc('2030-01-05T15:00'), startLevel: 0.5 },
    });
    const e = estimateGas({ trip, vehicle, now, timezone: TZ })!;
    expect(e.currentEmpty).toBe(true);
    expect(e.currentLeftKg).toBe(0);
    expect(e.currentEmptyAt!).toBeLessThan(now);
    expect(e.totalLeftKg).toBeCloseTo(5.5 + 11 - e.usedKg, 5);
    expect(gasReminderDue(e, now)).toBe(true);
  });

  it('phase home: no use any more', () => {
    const now = utc('2030-01-12T12:00');
    const e = estimateGas({ trip: noGrid({ phase: { kind: 'thuis' } }), vehicle, now, timezone: TZ })!;
    expect(e.where).toBe('thuis');
    expect(e.kgPerDayNow).toBe(0);
    expect(gasReminderDue(e, now)).toBe(false);
  });

  it('reminder only within a day of running empty', () => {
    const trip = noGrid({ phase: { kind: 'op-stop', stopId: 's2' }, stops: noGrid().stops.map(s => ({ ...s, heating: 'gas' as const })) });
    const early = utc('2030-01-06T12:00');
    expect(gasReminderDue(estimateGas({ trip, vehicle, now: early, timezone: TZ })!, early)).toBe(false);
    const e0 = estimateGas({ trip, vehicle, now: early, timezone: TZ })!;
    const late = e0.currentEmptyAt! - 12 * 3_600_000;
    expect(gasReminderDue(estimateGas({ trip, vehicle, now: late, timezone: TZ })!, late)).toBe(true);
  });

  it('null without bottles or dates', () => {
    expect(estimateGas({ trip: skiTrip(), vehicle: null, now: 0, timezone: TZ })).toBeNull();
    expect(estimateGas({ trip: skiTrip({ depart: '' }), vehicle, now: 0, timezone: TZ })).toBeNull();
  });

  it('days until: a day', () => {
    expect(daysUntil(DAY * 3, DAY)).toBe(2);
    expect(daysUntil(null, 0)).toBeNull();
  });
});

describe('tempsFromWeather', () => {
  const trip = { stops: [
    { id: 's1', type: 'tussenstop', name: 'A', arrive: '2030-01-04T20:00', depart: '2030-01-05T08:00' },
    { id: 's2', type: 'bestemming', name: 'B', arrive: '2030-01-05T15:00', depart: '2030-01-08T10:00' },
  ] } as unknown as Parameters<typeof tempsFromWeather>[0];
  const day = (date: string, min: number, max: number) => ({ date, min, max, snowCm: 0, precipMm: 0, gustKmh: 0, code: 0 });
  const weather = { points: [
    { id: 's1', kind: 'stop', label: 'A', stopId: 's1', days: [day('2030-01-04', 2, 8), day('2030-01-05', 1, 7)] },
    { id: 's2', kind: 'stop', label: 'B', stopId: 's2', days: [day('2030-01-04', -9, -1), day('2030-01-05', -8, 0), day('2030-01-06', -12, -3)] },
    { id: 'leg', kind: 'onderweg', label: 'x', days: [day('2030-01-05', -30, -20)] },
  ] } as unknown as Parameters<typeof tempsFromWeather>[1];

  it('uses the stop where the camper stays that day, the coldest stop otherwise, and ignores route points', () => {
    const t = tempsFromWeather(trip, weather);
    expect(t['2030-01-04']).toEqual({ min: 2, max: 8 }); // night at s1
    expect(t['2030-01-05']).toEqual({ min: -8, max: 0 }); // at s2 from the 5th
    expect(t['2030-01-06']).toEqual({ min: -12, max: -3 });
  });

  it('returns nothing without weather', () => {
    expect(tempsFromWeather(trip, null)).toEqual({});
  });
});
