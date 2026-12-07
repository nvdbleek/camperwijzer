// @vitest-environment node
// Recurring own tasks of the group ("Bij elke trip", EngineInput.recurring).
import { describe, expect, it } from 'vitest';
import type { CustomItem, MomentRef, Stop } from '../model/types';
import { listFor, type EngineInput } from './index';
import { content, skiTrip, vehicle } from './fixtures';

const vast = (id: string, over: Partial<CustomItem>): CustomItem =>
  ({ id, moment: 'inpakken', text: id, profile: 'iedereen', created: 0, createdBy: 'u1', ...over });
const input = (over: Partial<EngineInput> = {}): EngineInput => ({ trip: skiTrip(), vehicle, content, custom: [], done: {}, ...over });
const own = (ref: MomentRef, over: Partial<EngineInput> = {}) => listFor(ref, input(over)).filter(l => l.own);

describe('recurring own tasks', () => {
  const recurring = [
    vast('r1', { moment: 'inpakken', text: 'Paspoorten', profile: 'ouders' }),
    vast('r2', { moment: 'aankomst-bestemming', text: 'Wifi-code vragen' }),
    vast('r3', { moment: 'aankomst-tussenstop', text: 'Deurmat', pairText: 'Deurmat binnen' }),
  ];

  it('join the list of the matching moment, marked as recurring', () => {
    const l = own({ kind: 'inpakken' }, { recurring });
    expect(l.map(x => [x.item.key, x.item.text, x.recurring])).toEqual([['eigen-r1', 'Paspoorten', true]]);
    expect(l[0]!.assignee).toEqual({ type: 'profile', id: 'ouders' });
    expect(own({ kind: 'vooraf-7' }, { recurring })).toEqual([]);
  });

  it('a stop moment applies at every stop of that type, never at another type', () => {
    const third: Stop = { id: 's3', type: 'bestemming', name: 'Tweede camping', arrive: '2030-01-12T15:00', depart: '2030-01-13T09:00' };
    const trip = skiTrip();
    trip.stops = [...trip.stops, third];
    const keys = (ref: MomentRef) => own(ref, { trip, recurring }).map(x => x.item.key);
    expect(keys({ kind: 'aankomst-bestemming', stopId: 's2' })).toEqual(['eigen-r2']);
    expect(keys({ kind: 'aankomst-bestemming', stopId: 's3' })).toEqual(['eigen-r2']);
    expect(keys({ kind: 'aankomst-tussenstop', stopId: 's1' })).toEqual(['eigen-r3']);
  });

  it('a stop binding on a recurring doc is ignored (every stop of the type)', () => {
    const bound = [{ ...vast('r4', { moment: 'aankomst-bestemming' }), stopId: 's9' }];
    expect(own({ kind: 'aankomst-bestemming', stopId: 's2' }, { recurring: bound }).map(x => x.item.key)).toEqual(['eigen-r4']);
  });

  it('pairs: the take-back comes at the next departure and is mandatory once ticked', () => {
    const dep: MomentRef = { kind: 'vertrek-tussenstop', stopId: 's1' };
    const l = own(dep, { recurring, done: { 'aankomst-tussenstop@s1:eigen-r3': true } });
    expect(l.map(x => [x.item.key, x.mandatoryPair, x.recurring])).toEqual([['eigen-r3-terug', true, true]]);
  });

  it('a trip item with the same id wins (no duplicate, not marked recurring)', () => {
    const custom = [vast('r1', { moment: 'inpakken', text: 'Paspoorten (deze trip)' })];
    const l = own({ kind: 'inpakken' }, { recurring, custom });
    expect(l.map(x => [x.item.text, x.recurring])).toEqual([['Paspoorten (deze trip)', undefined]]);
  });

  it('trip items keep working without recurring tasks', () => {
    const custom = [vast('c1', { moment: 'inpakken', text: 'Knuffel' })];
    expect(own({ kind: 'inpakken' }, { custom }).map(x => [x.item.key, x.recurring])).toEqual([['eigen-c1', undefined]]);
  });
});
