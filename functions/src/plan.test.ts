import { describe, expect, it } from 'vitest';
import type { MomentRef, Trip } from '../../src/model/types';
import { planExit, planPhase, type TripCtx } from './plan';
import { dueActions, LATE_LIMIT } from './tick';
import { arrivalMomentFor, departureMomentFor, phaseAfterEvent } from './phase';
import { listText } from './messages';
import { amsterdamWinter as at, item, member, person, profile } from './fixtures.test-util';

const trip: Trip = {
  id: 't1', name: 'Wintertrip', vehicleId: null, season: 'winter', ski: true, countries: ['AT'],
  people: { adults: 2, children: 2 }, depart: '2030-12-20T07:00', returnHome: '2030-12-30T18:00', timezone: 'Europe/Amsterdam',
  stops: [
    { id: 's1', type: 'tussenstop', name: 'Tussenstop', arrive: '2030-12-20T17:00', depart: '2030-12-21T09:00' },
    { id: 's2', type: 'bestemming', name: 'Skidorp', arrive: '2030-12-21T15:00', depart: '2030-12-29T10:00' },
  ],
  phase: { kind: 'voorbereiding' }, assignments: {}, created: 0, createdBy: 'a',
};
const members = [member('a', 'beheerder', ['ouders', 'chauffeur']), member('b', 'lid', ['ouders']), member('k1', 'kind', ['kinderen'])];

function ctx(items: ReturnType<typeof item>[], checks = {}): TripCtx {
  return { trip, members, checks, timezone: 'Europe/Amsterdam', list: () => items };
}

describe('planPhase', () => {
  const ref: MomentRef = { kind: 'vertrek' };
  const items = [
    item('rondje', 'vertrek', profile('chauffeur'), { text: 'Rondje om de camper' }),
    item('water', 'vertrek', profile('chauffeur'), { text: 'Water ± 20 l' }),
    item('mat', 'vertrek', profile('kinderen'), { text: 'Deurmat binnen' }),
  ];
  it('first: per member a Dutch title with their count and a deep link', () => {
    const p = planPhase(ctx(items), ref, 'first', at('05:00', '2030-12-20'));
    const forA = p.messages.find(m => m.uid === 'a')!.data;
    expect(forA.title).toBe('Vertrek over 2 uur: 2 taken voor jou');
    expect(forA.body).toBe('Rondje om de camper · Water ± 20 l');
    expect(forA.url).toBe('/trips/t1/vertrek');
    expect(forA.checkId).toBeUndefined();
    const forK = p.messages.find(m => m.uid === 'k1')!.data;
    expect(forK.title).toBe('Vertrek over 2 uur: 1 taak voor jou');
    expect(forK.checkId).toBe('vertrek:mat');
    expect(p.messages.map(m => m.uid).sort()).toEqual(['a', 'k1']);
  });
  it('remind: own reminder plus a summary for parents with who has what', () => {
    const p = planPhase(ctx(items), ref, 'remind', at('06:30', '2030-12-20'));
    const titles = p.messages.map(m => `${m.uid}: ${m.data.title}`).sort();
    expect(titles).toEqual(['a: Nog open: 1 taak', 'a: Nog open: 2 taken voor jou', 'b: Nog open: 3 taken', 'k1: Nog open: 1 taak voor jou']);
    const sumB = p.messages.find(m => m.uid === 'b')!.data;
    expect(sumB.body).toBe('Vertrek · Rondje om de camper (Chauffeur) · Water ± 20 l (Chauffeur) · Deurmat binnen (Kinderen)');
    expect(sumB.tag).toBe('t1_vertrek_ouders');
  });
  it('defers in quiet hours for non-departure moments', () => {
    const p = planPhase(ctx([item('tas', 'inpakken', profile('iedereen'))]), { kind: 'inpakken' }, 'first', at('23:30', '2030-12-19'));
    expect(p.messages).toEqual([]);
    expect(p.deferred.sort()).toEqual(['a', 'b', 'k1']);
  });
});

describe('planExit', () => {
  it('only open take-back/urgent items, urgent, to the responsible + parents', () => {
    const ref = departureMomentFor(trip, { stopId: 's2' })!;
    expect(ref).toEqual({ kind: 'vertrek-bestemming', stopId: 's2' });
    const items = [
      item('ontdooier-terug', 'vertrek-bestemming', person('k1'), { pair: true, text: 'Slotontdooier onder de camper vandaan' }),
      item('afwas', 'vertrek-bestemming', profile('ouders')),
    ];
    const p = planExit(ctx(items), ref);
    expect(p.messages.map(m => m.uid).sort()).toEqual(['a', 'b', 'k1']);
    expect(p.messages[0]!.data).toMatchObject({ title: 'Vergeten? Slotontdooier onder de camper vandaan', urgent: '1', url: '/trips/t1/vertrek-bestemming@s2', checkId: 'vertrek-bestemming:ontdooier-terug' });
  });
});

describe('dueActions', () => {
  const sm = { ref: { kind: 'vertrek' as const }, at: at('05:00', '2030-12-20'), remindAt: at('06:30', '2030-12-20') };
  it('first between at and remindAt, then reminder', () => {
    expect(dueActions(sm, sm.at - 1, 'voorbereiding')).toEqual([]);
    expect(dueActions(sm, sm.at + 60_000, 'voorbereiding').map(d => d.phase)).toEqual(['first']);
    expect(dueActions(sm, sm.remindAt + 60_000, 'voorbereiding').map(d => d.phase)).toEqual(['remind']);
  });
  it('no new announcements long after the fact', () => {
    const late = { ...sm, remindAt: sm.at + 10 * LATE_LIMIT };
    expect(dueActions(late, sm.at + LATE_LIMIT + 1, 'voorbereiding')[0]).toMatchObject({ phase: 'first', allowNew: false });
  });
  it('trips at home only get the thuis moment', () => {
    expect(dueActions(sm, sm.at + 1, 'thuis')).toEqual([]);
    expect(dueActions({ ...sm, ref: { kind: 'thuis' } }, sm.at + 1, 'thuis')).toHaveLength(1);
  });
});

describe('phaseAfterEvent', () => {
  it('enter/exit stops', () => {
    expect(phaseAfterEvent(trip, { stopId: 's1', kind: 'enter', at: 0 })).toEqual({ kind: 'op-stop', stopId: 's1' });
    expect(phaseAfterEvent({ ...trip, phase: { kind: 'op-stop', stopId: 's1' } }, { stopId: 's1', kind: 'exit', at: 0 })).toEqual({ kind: 'onderweg', nextStopId: 's2' });
    expect(phaseAfterEvent({ ...trip, phase: { kind: 'op-stop', stopId: 's2' } }, { stopId: 's2', kind: 'exit', at: 0 })).toEqual({ kind: 'onderweg', nextStopId: null });
    expect(phaseAfterEvent({ ...trip, phase: { kind: 'op-stop', stopId: 's1' } }, { stopId: 's1', kind: 'enter', at: 0 })).toBeNull();
  });
  it('leaving home only counts around the departure day', () => {
    expect(phaseAfterEvent(trip, { stopId: 'home', kind: 'exit', at: at('07:10', '2030-12-20') })).toEqual({ kind: 'onderweg', nextStopId: 's1' });
    expect(phaseAfterEvent(trip, { stopId: 'home', kind: 'exit', at: at('20:00', '2030-12-19') })).toEqual({ kind: 'onderweg', nextStopId: 's1' });
    expect(phaseAfterEvent(trip, { stopId: 'home', kind: 'exit', at: at('10:00', '2030-12-12') })).toBeNull();
  });
  it('coming home after departure → thuis; not while preparing', () => {
    expect(phaseAfterEvent({ ...trip, phase: { kind: 'onderweg', nextStopId: null } }, { stopId: 'home', kind: 'enter', at: 0 })).toEqual({ kind: 'thuis' });
    expect(phaseAfterEvent(trip, { stopId: 'home', kind: 'enter', at: 0 })).toBeNull();
  });
  it('maps stops to arrival moments', () => {
    expect(arrivalMomentFor(trip, { stopId: 's1' })).toEqual({ kind: 'aankomst-tussenstop', stopId: 's1' });
    expect(departureMomentFor(trip, { stopId: 'home' })).toEqual({ kind: 'vertrek' });
  });
});

describe('listText', () => {
  it('caps at three', () => expect(listText(['a', 'b', 'c', 'd', 'e'])).toBe('a · b · c en nog 2'));
});
