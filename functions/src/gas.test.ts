import { describe, expect, it } from 'vitest';
import type { Trip, Vehicle } from '../../src/model/types';
import { estimateGas, gasReminderDue, type GasEstimate } from '../../src/engine/gas';
import { exchangeText, gasLogId, gasMessage, planGasReminder } from './gas';
import { amsterdamWinter as at, member } from './fixtures.test-util';

const TZ = 'Europe/Amsterdam';
const vehicle: Pick<Vehicle, 'equipment'> = {
  equipment: {
    heating: 'combi-e', heatingElectricW: [900, 1800], gasBottles: { count: 2, kg: 11, material: 'alu' },
    duoControl: true, eisEx: true, externalGasInlet: true, fridge: 'absorber', battery: 'agm', solar: false,
    awning: true, dropDownBed: true, tvSat: false, tyres3pmsf: true, snowChains: true, electricParkingBrake: false, insulatedWasteTank: false,
  },
};
const trip: Trip = {
  id: 't1', name: 'Wintertrip', vehicleId: 'v1', season: 'winter', ski: true, countries: ['AT'],
  people: { adults: 2, children: 2 }, depart: '2030-12-08T07:00', returnHome: '2030-12-20T18:00', timezone: TZ,
  stops: [{ id: 's2', type: 'bestemming', name: 'Skidorp', country: 'AT', arrive: '2030-12-08T15:00', depart: '2030-12-19T10:00', heating: 'gas', site: { amps: 4 } }],
  phase: { kind: 'op-stop', stopId: 's2' }, assignments: {}, created: 0, createdBy: 'a',
  gas: { bottlesFull: 1, inUseSince: at('15:00', '2030-12-08') },
};
const members = [
  member('a', 'beheerder', ['ouders']), member('b', 'lid', ['ouders'], { quietHours: null }),
  member('c', 'lid', ['chauffeur']), member('k', 'kind', ['kinderen']),
];
/** Estimate for the trip at `now`, with the reminder window in front of it. */
const estAt = (now: number, t: Trip = trip) => estimateGas({ trip: t, vehicle, now, timezone: TZ })!;
const dueTime = () => estAt(at('12:00', '2030-12-08')).currentEmptyAt! - 20 * 3_600_000;

describe('gas reminder', () => {
  it('becomes due within a day of the bottle running empty', () => {
    const e = estAt(at('12:00', '2030-12-09'));
    expect(gasReminderDue(e, at('12:00', '2030-12-09'))).toBe(false);
    const now = dueTime();
    expect(gasReminderDue(estAt(now), now)).toBe(true);
  });

  it('goes to the parents with the exchange advice for aluminium bottles', () => {
    const now = dueTime();
    const p = planGasReminder({ trip, vehicle, members, est: estAt(now), now, timezone: TZ });
    if (p === 'wait') throw new Error('should send');
    expect(p.messages.map(m => m.uid)).toEqual(['a', 'b']);
    const d = p.messages[0]!.data;
    expect(d.title).toBe('Gasfles bijna leeg — wissel of ruil om');
    expect(d.body).toMatch(/naar schatting rond .* leeg\. Nog 1 volle fles;/);
    expect(d.body).toContain('Aluminium flessen worden zelden geruild');
    expect(d.url).toBe('/trips/t1');
    expect(d.checkId).toBeUndefined();
  });

  it('follows the assignment of the daily gas check', () => {
    const now = dueTime();
    const t = { ...trip, assignments: { 'dag-gasniveau': { type: 'member' as const, uid: 'c' } } };
    const p = planGasReminder({ trip: t, vehicle, members, est: estAt(now, t), now, timezone: TZ });
    expect(p !== 'wait' && p.messages.map(m => m.uid)).toEqual(['c']);
  });

  it('waits for the end of quiet hours unless it is urgent', () => {
    const est = estAt(dueTime());
    const night = at('23:30', '2030-12-09');
    const far = { ...est, currentEmpty: false, currentEmptyAt: night + 10 * 3_600_000 };
    expect(planGasReminder({ trip, vehicle, members, est: far, now: night, timezone: TZ })).toBe('wait');
    const near: GasEstimate = { ...far, currentEmptyAt: night + 3_600_000 };
    const p = planGasReminder({ trip, vehicle, members, est: near, now: night, timezone: TZ });
    expect(p !== 'wait' && p.messages[0]!.data.urgent).toBe('1');
  });

  it('not on the gas grid', () => {
    const now = dueTime();
    const t = { ...trip, stops: trip.stops.map(s => ({ ...s, site: { ...s.site, pitchGas: true } })) };
    expect(gasReminderDue(estAt(now, t), now)).toBe(false);
  });

  it('one log per bottle in use', () => {
    expect(gasLogId('t1', { inUseSince: 5 })).toBe('t1_gas_5');
  });

  it('exchange texts', () => {
    const withBx = (bottleExchange: object) => ({ stops: [{ ...trip.stops[0]!, site: { bottleExchange } }] }) as Trip;
    expect(exchangeText(withBx({ steel: true, alu: true, sizesKg: [11] }), 's2', 'alu')).toBe('De camping ruilt aluminium flessen (11 kg).');
    expect(exchangeText(withBx({ steel: true, alu: false }), 's2', 'alu')).toMatch(/alleen stalen flessen/);
    expect(exchangeText(withBx({ steel: true, alu: false }), 's2', 'staal')).toBe('De camping ruilt stalen flessen.');
    expect(exchangeText(trip, 's2', 'staal')).toBe('');
  });

  it('already empty: says so', () => {
    const e = { ...estAt(dueTime()), currentEmpty: true, bottlesFull: 0 };
    const d = gasMessage(trip, e, 'staal', TZ, true);
    expect(d.body).toBe('De fles in gebruik is naar schatting leeg. Geen volle reservefles meer.');
  });
});
