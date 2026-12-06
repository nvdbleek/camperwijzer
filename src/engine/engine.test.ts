// @vitest-environment node
// (The engine also runs in Cloud Functions: test it without any browser globals.)
import { describe, expect, it } from 'vitest';
import type { CustomItem, MomentRef } from '../model/types';
import {
  assigneeFor, checkId, countryTodoItems, currentMoment, engine, fillVehicleText, listFor, localToUtc, matches, momentKey, momentLabel,
  momentsOf, nextDeparture, schedule, utcToLocal, type EngineInput,
} from './index';
import { content, ownerLikeVehicle, skiTrip, vehicle } from './fixtures';

const keys = (refs: MomentRef[]) => refs.map(momentKey);
const H = 3_600_000;
const M = 60_000;
const input = (over: Partial<EngineInput> = {}): EngineInput =>
  ({ trip: skiTrip(), vehicle, content, custom: [], done: {}, ...over });
const itemKeys = (ref: MomentRef, over: Partial<EngineInput> = {}) => listFor(ref, input(over)).map(l => l.item.key);

describe('momentsOf', () => {
  it('lists all moments of a ski trip chronologically', () => {
    expect(keys(momentsOf(skiTrip()))).toEqual([
      'vooraf-14', 'vooraf-7', 'vooraf-2', 'inpakken', 'vertrek',
      'aankomst-tussenstop@s1', 'vertrek-tussenstop@s1',
      'aankomst-bestemming@s2',
      'dagelijks@s2@2030-01-05', 'dagelijks@s2@2030-01-06', 'dagelijks@s2@2030-01-07', 'dagelijks@s2@2030-01-08',
      'dagelijks@s2@2030-01-09', 'dagelijks@s2@2030-01-10', 'dagelijks@s2@2030-01-11',
      'vertrek-bestemming@s2',
      'thuis',
    ]);
  });

  it('works without stops', () => {
    expect(keys(momentsOf(skiTrip({ stops: [] })))).toEqual(['vooraf-14', 'vooraf-7', 'vooraf-2', 'inpakken', 'vertrek', 'thuis']);
  });

  it('is in the same order as the schedule times', () => {
    const s = schedule(skiTrip(), { timezone: 'Europe/Amsterdam' });
    expect(s).toHaveLength(momentsOf(skiTrip()).length);
    for (let i = 1; i < s.length; i++) expect(s[i].at).toBeGreaterThanOrEqual(s[i - 1].at);
  });

  it('nextDeparture maps arrivals to the same stop and home departure to the first stop', () => {
    const ms = momentsOf(skiTrip());
    expect(momentKey(nextDeparture(ms, { kind: 'aankomst-bestemming', stopId: 's2' })!)).toBe('vertrek-bestemming@s2');
    expect(momentKey(nextDeparture(ms, { kind: 'dagelijks', stopId: 's2', date: '2030-01-07' })!)).toBe('vertrek-bestemming@s2');
    expect(momentKey(nextDeparture(ms, { kind: 'vertrek' })!)).toBe('vertrek-tussenstop@s1');
    expect(nextDeparture(ms, { kind: 'thuis' })).toBeNull();
  });
});

describe('time conversion', () => {
  it('converts winter and summer local times in Amsterdam', () => {
    expect(new Date(localToUtc('2030-01-04T07:00', 'Europe/Amsterdam')).toISOString()).toBe('2030-01-04T06:00:00.000Z');
    expect(new Date(localToUtc('2030-07-04T07:00', 'Europe/Amsterdam')).toISOString()).toBe('2030-07-04T05:00:00.000Z');
    expect(new Date(localToUtc('2030-01-04T07:00', 'Europe/London')).toISOString()).toBe('2030-01-04T07:00:00.000Z');
  });

  it('handles the spring-forward gap and the fall-back overlap', () => {
    // 2030-03-31 02:30 does not exist in Amsterdam → shifts to 03:30 CEST.
    expect(utcToLocal(localToUtc('2030-03-31T02:30', 'Europe/Amsterdam'), 'Europe/Amsterdam')).toBe('2030-03-31T03:30');
    // 2030-10-27 02:30 occurs twice → the later (CET) instant.
    expect(new Date(localToUtc('2030-10-27T02:30', 'Europe/Amsterdam')).toISOString()).toBe('2030-10-27T01:30:00.000Z');
  });

  it('round-trips', () => {
    for (const l of ['2030-01-01T00:00', '2030-03-30T23:59', '2030-03-31T03:00', '2030-10-27T03:00', '2030-12-31T19:00']) {
      expect(utcToLocal(localToUtc(l, 'Europe/Vienna'), 'Europe/Vienna')).toBe(l);
    }
  });
});

describe('schedule', () => {
  const s = schedule(skiTrip(), { timezone: 'Europe/Amsterdam' });
  const by = (k: string) => s.find(x => momentKey(x.ref) === k)!;
  const iso = (t: number) => new Date(t).toISOString();

  it('plans pre-trip moments at 19:00 local', () => {
    expect(iso(by('vooraf-14').at)).toBe('2029-12-21T18:00:00.000Z');
    expect(iso(by('vooraf-7').at)).toBe('2029-12-28T18:00:00.000Z');
    expect(iso(by('vooraf-2').at)).toBe('2030-01-02T18:00:00.000Z');
    expect(iso(by('inpakken').at)).toBe('2030-01-03T18:00:00.000Z');
    expect(by('inpakken').remindAt - by('inpakken').at).toBe(H);
  });

  it('plans departures with their lead time and a reminder 30 min before departure', () => {
    const depart = localToUtc('2030-01-04T07:00', 'Europe/Amsterdam');
    expect(by('vertrek').at).toBe(depart - 2 * H);
    expect(by('vertrek').remindAt).toBe(depart - 30 * M);
    const s1 = localToUtc('2030-01-05T09:00', 'Europe/Amsterdam');
    expect(by('vertrek-tussenstop@s1').at).toBe(s1 - 30 * M);
    expect(by('vertrek-tussenstop@s1').remindAt).toBe(s1 - 30 * M);
    const s2 = localToUtc('2030-01-12T10:00', 'Europe/Amsterdam');
    expect(by('vertrek-bestemming@s2').at).toBe(s2 - 2 * H);
    expect(by('vertrek-bestemming@s2').remindAt).toBe(s2 - 30 * M);
  });

  it('plans arrivals, daily checks and home', () => {
    expect(iso(by('aankomst-bestemming@s2').at)).toBe('2030-01-05T14:00:00.000Z');
    expect(by('aankomst-bestemming@s2').remindAt - by('aankomst-bestemming@s2').at).toBe(H);
    expect(iso(by('dagelijks@s2@2030-01-06').at)).toBe('2030-01-06T18:00:00.000Z');
    expect(iso(by('thuis').at)).toBe('2030-01-14T09:00:00.000Z');
  });

  it('uses the trip timezone, falling back to the group timezone', () => {
    const london = schedule(skiTrip({ timezone: '' }), { timezone: 'Europe/London' });
    expect(iso(london.find(x => x.ref.kind === 'inpakken')!.at)).toBe('2030-01-03T19:00:00.000Z');
  });

  it('is DST-correct across the spring transition', () => {
    // Departure 2030-04-02 07:00 CEST; vooraf-2 falls on 2030-03-31 (the transition day), vooraf-7 before it.
    const t = skiTrip({ depart: '2030-04-02T07:00', returnHome: '2030-04-10T12:00', stops: [] });
    const sp = schedule(t, { timezone: 'Europe/Amsterdam' });
    const at = (k: string) => iso(sp.find(x => momentKey(x.ref) === k)!.at);
    expect(at('vooraf-7')).toBe('2030-03-26T18:00:00.000Z'); // CET
    expect(at('vooraf-2')).toBe('2030-03-31T17:00:00.000Z'); // CEST
    expect(at('vertrek')).toBe('2030-04-02T03:00:00.000Z');
  });

  it('is DST-correct for daily checks across the autumn transition', () => {
    const t = skiTrip({
      season: 'tussen', depart: '2030-10-25T08:00', returnHome: '2030-10-30T18:00',
      stops: [{ id: 's1', type: 'bestemming', name: 'Camping Voorbeeld', arrive: '2030-10-25T15:00', depart: '2030-10-29T10:00' }],
    });
    const daily = schedule(t, { timezone: 'Europe/Amsterdam' }).filter(x => x.ref.kind === 'dagelijks').map(x => iso(x.at));
    expect(daily).toEqual(['2030-10-25T17:00:00.000Z', '2030-10-26T17:00:00.000Z', '2030-10-27T18:00:00.000Z', '2030-10-28T18:00:00.000Z']);
  });

  it('skips moments without usable dates', () => {
    const t = skiTrip({ stops: [{ id: 's1', type: 'tussenstop', name: 'X', arrive: '', depart: '' }] });
    const ks = schedule(t, { timezone: 'Europe/Amsterdam' }).map(x => momentKey(x.ref));
    expect(ks).not.toContain('aankomst-tussenstop@s1');
    expect(ks).toContain('thuis');
  });
});

describe('currentMoment', () => {
  const t0 = (l: string) => localToUtc(l, 'Europe/Amsterdam');

  it('in preparation: latest due pre-trip moment, else the first', () => {
    expect(momentKey(currentMoment(skiTrip(), t0('2029-11-01T12:00'))!)).toBe('vooraf-14');
    expect(momentKey(currentMoment(skiTrip(), t0('2029-12-30T12:00'))!)).toBe('vooraf-7');
    expect(momentKey(currentMoment(skiTrip(), t0('2030-01-04T05:30'))!)).toBe('vertrek');
    // Still "voorbereiding" long after the planned departure: stays on vertrek, never jumps to stops.
    expect(momentKey(currentMoment(skiTrip(), t0('2030-01-08T12:00'))!)).toBe('vertrek');
  });

  it('on the road: arrival at the next stop, or home', () => {
    expect(momentKey(currentMoment(skiTrip({ phase: { kind: 'onderweg', nextStopId: 's2' } }), 0)!)).toBe('aankomst-bestemming@s2');
    expect(momentKey(currentMoment(skiTrip({ phase: { kind: 'onderweg', nextStopId: null } }), 0)!)).toBe('thuis');
  });

  it('at a stop: arrival, then daily, then departure', () => {
    const t = skiTrip({ phase: { kind: 'op-stop', stopId: 's2' } });
    expect(momentKey(currentMoment(t, t0('2030-01-05T12:00'))!)).toBe('aankomst-bestemming@s2'); // early arrival
    expect(momentKey(currentMoment(t, t0('2030-01-05T16:00'))!)).toBe('aankomst-bestemming@s2');
    expect(momentKey(currentMoment(t, t0('2030-01-07T20:00'))!)).toBe('dagelijks@s2@2030-01-07');
    expect(momentKey(currentMoment(t, t0('2030-01-12T08:30'))!)).toBe('vertrek-bestemming@s2');
  });

  it('home phase and unknown stop fallback', () => {
    expect(currentMoment(skiTrip({ phase: { kind: 'thuis' } }), 0)).toEqual({ kind: 'thuis' });
    const t = skiTrip({ phase: { kind: 'op-stop', stopId: 'weg' } });
    expect(momentKey(currentMoment(t, t0('2030-01-06T20:00'))!)).toBe('dagelijks@s2@2030-01-06');
    expect(momentKey(currentMoment(t, t0('2020-01-01T00:00'))!)).toBe('vooraf-14');
  });
});

describe('conditions', () => {
  it('season, ski, children', () => {
    expect(itemKeys({ kind: 'inpakken' })).toEqual(['eigen-tas', 'ski-tas', 'kinder-spel']);
    expect(itemKeys({ kind: 'inpakken' }, { trip: skiTrip({ season: 'zomer', ski: false, people: { adults: 2, children: 0 } }) }))
      .toEqual(['eigen-tas', 'zomer-luifel']);
  });

  it('countries any-of, including stop countries', () => {
    expect(itemKeys({ kind: 'vooraf-14' })).toEqual(['vignet-at']);
    expect(itemKeys({ kind: 'vooraf-14' }, { trip: skiTrip({ countries: ['NL'] }) })).toEqual(['vignet-at']);
    const noAt = skiTrip({ countries: ['NL', 'DE'], stops: skiTrip().stops.map(s => ({ ...s, country: 'DE' })) });
    expect(itemKeys({ kind: 'vooraf-14' }, { trip: noAt })).toEqual([]);
  });

  it('vehicle equipment via dotted path; no vehicle → not shown', () => {
    expect(itemKeys({ kind: 'vertrek' })).toEqual(['rondje', 'eisex']);
    expect(itemKeys({ kind: 'vertrek' }, { vehicle: null })).toEqual(['rondje']);
    expect(itemKeys({ kind: 'vooraf-7' })).toEqual([]);
    const alu = { ...vehicle, equipment: { ...vehicle.equipment, gasBottles: { count: 2, kg: 11, material: 'alu' as const } } };
    expect(itemKeys({ kind: 'vooraf-7' }, { vehicle: alu })).toEqual(['alu-fles']);
    expect(matches({ vehicle: { gearbox: ['automaat'] } }, { trip: skiTrip(), vehicle })).toBe(true);
    expect(matches({ vehicle: { 'equipment.heating': ['combi-gas'] } }, { trip: skiTrip(), vehicle })).toBe(false);
  });

  it('site facts lt/gt/eq on the stop, stopType', () => {
    expect(itemKeys({ kind: 'aankomst-tussenstop', stopId: 's1' })).toEqual(['zuinig-stroom', 'opstelling-kort', 'oprijblokken']);
    expect(itemKeys({ kind: 'aankomst-bestemming', stopId: 's2' })).toEqual(['e-stoken', 'gas-plek', 'slotontdooier']);
    const noSite = skiTrip({ stops: skiTrip().stops.map(s => ({ ...s, site: undefined })) });
    expect(itemKeys({ kind: 'aankomst-bestemming', stopId: 's2' }, { trip: noSite })).toEqual(['slotontdooier']);
    expect(matches({ stopType: ['bestemming'] }, { trip: skiTrip(), vehicle })).toBe(true);
    expect(matches({ stopType: ['bestemming'] }, { trip: skiTrip(), vehicle, stop: skiTrip().stops[0] })).toBe(false);
  });

  it('site fact ne: holds when different or unknown', () => {
    const [s1, s2] = skiTrip().stops; // s2 has pitchGas: true, s1 no value
    const notGrid = { site: { pitchGas: { ne: true } } };
    expect(matches(notGrid, { trip: skiTrip(), vehicle, stop: s2 })).toBe(false);
    expect(matches(notGrid, { trip: skiTrip(), vehicle, stop: s1 })).toBe(true);
    expect(matches(notGrid, { trip: skiTrip(), vehicle, stop: { ...s2, site: { pitchGas: false } } })).toBe(true);
    expect(matches(notGrid, { trip: skiTrip(), vehicle, stop: { ...s2, site: undefined } })).toBe(true);
    expect(matches({ site: { pitchGas: { ne: true }, amps: { gt: 10 } } }, { trip: skiTrip(), vehicle, stop: { ...s2, site: { amps: 16 } } })).toBe(true);
  });

  it('unknown stop → empty list', () => {
    expect(listFor({ kind: 'aankomst-bestemming', stopId: 'nope' }, input())).toEqual([]);
  });

  it('country todos become vooraf-14 items', () => {
    const items = countryTodoItems([{ code: 'AT', name: 'Oostenrijk', eu: true, toll: '', alcohol: '', lights: '', winter: '', overnight: '', todo: ['Vignet'], winterTodo: ['Kettingen'] }]);
    expect(items.map(i => i.key)).toEqual(['land-at-1', 'land-at-winter-1']);
    expect(itemKeys({ kind: 'vooraf-14' }, { content: items })).toEqual(['land-at-1', 'land-at-winter-1']);
    expect(itemKeys({ kind: 'vooraf-14' }, { content: items, trip: skiTrip({ season: 'zomer' }) })).toEqual(['land-at-1']);
  });
});

describe('pairs', () => {
  const dep2: MomentRef = { kind: 'vertrek-bestemming', stopId: 's2' };
  const arr2: MomentRef = { kind: 'aankomst-bestemming', stopId: 's2' };

  it('take-back is normal until the put-out half is ticked, then mandatory and first', () => {
    const before = listFor(dep2, input());
    expect(before.map(l => [l.item.key, l.mandatoryPair])).toEqual([['slotontdooier-terug', false], ['opruimen', false]]);
    const after = listFor(dep2, input({ done: { [checkId(arr2, 'slotontdooier')]: true } }));
    expect(after[0].item.key).toBe('slotontdooier-terug');
    expect(after[0].mandatoryPair).toBe(true);
    expect(after[0].checkId).toBe('vertrek-bestemming@s2:slotontdooier-terug');
  });

  it('a ticked put-out forces the take-back even if its own condition fails', () => {
    const dep1: MomentRef = { kind: 'vertrek-tussenstop', stopId: 's1' };
    expect(itemKeys(dep1)).toEqual([]);
    const l = listFor(dep1, input({ done: { [checkId({ kind: 'aankomst-tussenstop', stopId: 's1' }, 'oprijblokken')]: true } }));
    expect(l.map(x => [x.item.key, x.mandatoryPair])).toEqual([['oprijblokken-terug', true]]);
  });

  it('a put-out ticked at another stop does not count', () => {
    const t = skiTrip({ stops: [...skiTrip().stops, { id: 's3', type: 'bestemming', name: 'Camping Voorbeeld 2', arrive: '2030-01-12T14:00', depart: '2030-01-13T10:00' }] });
    const l = listFor({ kind: 'vertrek-bestemming', stopId: 's3' }, input({ trip: t, done: { [checkId(arr2, 'slotontdooier')]: true } }));
    expect(l.find(x => x.item.key === 'slotontdooier-terug')!.mandatoryPair).toBe(false);
  });
});

describe('custom items', () => {
  const fietsslot: CustomItem = { id: 'c1', moment: 'aankomst-bestemming', text: 'Fietsslot aan het hek', profile: 'kinderen', pairText: 'Fietsslot van het hek halen', created: 0, createdBy: 'u1' };
  const tussenOnly: CustomItem = { id: 'c2', moment: 'aankomst-tussenstop', text: 'Deurmat', profile: 'kinderen', stopId: 's1', created: 0, createdBy: 'u1' };
  const fromHome: CustomItem = { id: 'c3', moment: 'vertrek', text: 'Fietsen op de drager', profile: 'ouders', pairText: 'Fietsen controleren', created: 0, createdBy: 'u1' };
  const custom = [fietsslot, tussenOnly, fromHome];

  it('appear at their moment (and stop) after the content items', () => {
    expect(itemKeys({ kind: 'aankomst-bestemming', stopId: 's2' }, { custom })).toEqual(['e-stoken', 'gas-plek', 'slotontdooier', 'eigen-c1']);
    expect(itemKeys({ kind: 'aankomst-tussenstop', stopId: 's1' }, { custom })).toContain('eigen-c2');
    const l = listFor({ kind: 'aankomst-bestemming', stopId: 's2' }, input({ custom })).find(x => x.own)!;
    expect(l.assignee).toEqual({ type: 'profile', id: 'kinderen' });
    expect(l.item.pair).toBe('eigen-c1-terug');
  });

  it('generate a take-back at the departure of the same stop', () => {
    const dep = { kind: 'vertrek-bestemming' as const, stopId: 's2' };
    expect(itemKeys(dep, { custom })).toEqual(['slotontdooier-terug', 'opruimen', 'eigen-c1-terug']);
    const l = listFor(dep, input({ custom, done: { 'aankomst-bestemming@s2:eigen-c1': true } }));
    expect(l[0]).toMatchObject({ checkId: 'vertrek-bestemming@s2:eigen-c1-terug', own: true, mandatoryPair: true });
    expect(l[0].item.text).toBe('Fietsslot van het hek halen');
  });

  it('a pair from home departure comes back at the next departure', () => {
    expect(itemKeys({ kind: 'vertrek-tussenstop', stopId: 's1' }, { custom })).toEqual(['eigen-c3-terug']);
    expect(itemKeys({ kind: 'vertrek-bestemming', stopId: 's2' }, { custom })).not.toContain('eigen-c3-terug');
  });

  it('never duplicates items', () => {
    const dupContent = [...content, content.find(c => c.key === 'rondje')!];
    expect(itemKeys({ kind: 'vertrek' }, { content: dupContent })).toEqual(['rondje', 'eisex']);
    const dailyPair: CustomItem = { id: 'c4', moment: 'dagelijks', text: 'Sneeuwschep buiten', profile: 'ouders', pairText: 'Sneeuwschep binnen', created: 0, createdBy: 'u1' };
    const l = listFor({ kind: 'vertrek-bestemming', stopId: 's2' }, input({ custom: [dailyPair], done: { 'dagelijks@s2@2030-01-08:eigen-c4': true } }));
    expect(l.filter(x => x.item.key === 'eigen-c4-terug')).toHaveLength(1);
    expect(l[0].item.key).toBe('eigen-c4-terug');
    expect(l[0].mandatoryPair).toBe(true);
  });
});

describe('assignments', () => {
  it('default profile, per-item override, per-moment override', () => {
    const ref = { kind: 'vertrek' as const };
    expect(listFor(ref, input())[0].assignee).toEqual({ type: 'profile', id: 'chauffeur' });
    const t = skiTrip({ assignments: { rondje: { type: 'member', uid: 'u2' } } });
    expect(listFor(ref, input({ trip: t }))[0].assignee).toEqual({ type: 'member', uid: 'u2' });
    const t2 = skiTrip({ assignments: { rondje: { type: 'member', uid: 'u2' }, 'vertrek:rondje': { type: 'profile', id: 'ouders' } } });
    expect(listFor(ref, input({ trip: t2 }))[0].assignee).toEqual({ type: 'profile', id: 'ouders' });
  });
});

describe('labels & api object', () => {
  it('labels moments in Dutch', () => {
    const t = skiTrip();
    expect(momentLabel({ kind: 'aankomst-bestemming', stopId: 's2' }, t)).toBe('Aankomst Camping Voorbeeld');
    expect(momentLabel({ kind: 'dagelijks', stopId: 's2', date: '2030-01-07' }, t)).toBe('Dagelijks · ma 7 jan');
    expect(momentLabel({ kind: 'vertrek' })).toBe('Vertrekochtend');
  });

  it('engine object exposes the EngineApi', () => {
    expect(engine.momentsOf(skiTrip())).toHaveLength(17);
    expect(engine.currentMoment(skiTrip({ phase: { kind: 'thuis' } }), 0)).toEqual({ kind: 'thuis' });
  });
});

describe('weather conditions', () => {
  const ketting = { key: 'weer-ketting', moment: 'vertrek-tussenstop' as const, text: 'Kettingen bovenop', profile: 'chauffeur', when: { weather: ['sneeuw' as const, 'gladheid' as const] } };
  const ref: MomentRef = { kind: 'vertrek-tussenstop', stopId: 's1' };
  const withItem = (weather?: Record<string, string[]>) => itemKeys(ref, { content: [...content, ketting], weather });

  it('weather items stay hidden without a forecast', () => {
    expect(withItem()).not.toContain('weer-ketting');
    expect(withItem({})).not.toContain('weer-ketting');
  });
  it('appear when the moment has a matching flag, only for that moment', () => {
    expect(withItem({ 'vertrek-tussenstop@s1': ['gladheid'] })).toContain('weer-ketting');
    expect(withItem({ 'vertrek-tussenstop@s1': ['storm'] })).not.toContain('weer-ketting');
    expect(withItem({ vertrek: ['sneeuw'] })).not.toContain('weer-ketting');
  });
  it('matches() treats unknown weather as no match', () => {
    expect(matches({ weather: ['sneeuw'] }, { trip: skiTrip(), vehicle })).toBe(false);
    expect(matches({ weather: ['sneeuw'] }, { trip: skiTrip(), vehicle, weather: ['sneeuw'] })).toBe(true);
  });
});

describe('numeric vehicle conditions', () => {
  const ctx = (v = ownerLikeVehicle) => ({ trip: skiTrip(), vehicle: v });
  it('compares numbers on equipment and on the vehicle itself', () => {
    expect(matches({ vehicle: { bikeRackMaxKg: { gt: 0 } } }, ctx())).toBe(true);
    expect(matches({ vehicle: { 'gasBottles.count': { gt: 0 } } }, ctx())).toBe(true);
    expect(matches({ vehicle: { massKg: { lt: 3501 } } }, ctx())).toBe(true);
    expect(matches({ vehicle: { massKg: { gt: 3500 } } }, ctx())).toBe(false);
    expect(matches({ vehicle: { massKg: { gt: 3500 } } }, ctx({ ...ownerLikeVehicle, massKg: 4200 }))).toBe(true);
  });

  it('fails for an unknown number (no bike carrier) and without a vehicle', () => {
    expect(matches({ vehicle: { bikeRackMaxKg: { gt: 0 } } }, ctx(vehicle))).toBe(false);
    expect(matches({ vehicle: { bikeRackMaxKg: { gt: 0 } } }, { trip: skiTrip(), vehicle: null })).toBe(false);
  });
});

describe('vehicle placeholders', () => {
  it("fills the vehicle's own values with a Dutch decimal comma", () => {
    expect(fillVehicleText('max. {bikeRackMaxKg} kg', ownerLikeVehicle)).toBe('max. 60 kg');
    const v = { ...vehicle, equipment: { ...vehicle.equipment, gasBottles: { count: 2, kg: 5.5, material: 'staal' as const } } };
    expect(fillVehicleText('{gasBottles.count}× {gasBottles.kg} kg, {gearbox}', v)).toBe('2× 5,5 kg, automaat');
    expect(fillVehicleText('max. {bikeRackMaxKg} kg', vehicle)).toBe('max. ? kg');
    expect(fillVehicleText('geen placeholders', null)).toBe('geen placeholders');
  });

  it('listFor fills content items but leaves own items alone', () => {
    const c = [{ key: 'fiets', moment: 'vooraf-7' as const, text: 'Max. {bikeRackMaxKg} kg', detail: 'Drager {bikeRackMaxKg} kg', profile: 'ouders' }];
    const custom: CustomItem[] = [{ id: 'x', moment: 'vooraf-7', text: 'Mijn {tekst}', profile: 'ouders', created: 0, createdBy: 'u1' }];
    const list = listFor({ kind: 'vooraf-7' }, { trip: skiTrip(), vehicle: ownerLikeVehicle, content: c, custom, done: {} });
    expect(list.map(l => l.item.text)).toEqual(['Max. 60 kg', 'Mijn {tekst}']);
    expect(list[0].item.detail).toBe('Drager 60 kg');
    expect(c[0].text).toBe('Max. {bikeRackMaxKg} kg');
  });
});

describe('breakdown assistance: presence conditions and placeholders', () => {
  const withPech = { ...vehicle, breakdown: { provider: 'anwb', name: 'ANWB Alarmcentrale', phone: '+31 70 314 14 14', membership: 'TEST-0000' } };
  const ctx = (v: typeof vehicle | null) => ({ trip: skiTrip(), vehicle: v });
  const set = { vehicle: { 'breakdown.phone': { set: true } } };
  const unset = { vehicle: { 'breakdown.phone': { set: false } } };

  it('{set: true} needs a non-empty value', () => {
    expect(matches(set, ctx(withPech))).toBe(true);
    expect(matches(set, ctx(vehicle))).toBe(false);
    expect(matches(set, ctx({ ...vehicle, breakdown: { provider: 'anders', phone: '  ' } }))).toBe(false);
    expect(matches(set, ctx(null))).toBe(false);
  });

  it('{set: false} holds when missing or empty, also without a vehicle', () => {
    expect(matches(unset, ctx(vehicle))).toBe(true);
    expect(matches(unset, ctx({ ...vehicle, breakdown: { provider: 'verzekering', phone: '' } }))).toBe(true);
    expect(matches(unset, ctx(null))).toBe(true);
    expect(matches(unset, ctx(withPech))).toBe(false);
    // Mixed with another vehicle condition: still needs a vehicle.
    expect(matches({ vehicle: { 'breakdown.phone': { set: false }, eisEx: [true] } }, ctx(null))).toBe(false);
  });

  it('works on equipment and numbers too', () => {
    expect(matches({ vehicle: { bikeRackMaxKg: { set: true } } }, ctx(ownerLikeVehicle))).toBe(true);
    expect(matches({ vehicle: { bikeRackMaxKg: { set: false } } }, ctx(vehicle))).toBe(true);
  });

  it('fills provider name and number; the name falls back to the preset', () => {
    expect(fillVehicleText('Pechhulpnummer bij de hand: {breakdown.name} {breakdown.phone}', withPech))
      .toBe('Pechhulpnummer bij de hand: ANWB Alarmcentrale +31 70 314 14 14');
    expect(fillVehicleText('{breakdown.name}', { ...vehicle, breakdown: { provider: 'vab', phone: '+32 3 253 65 65' } })).toBe('VAB');
    expect(fillVehicleText('{breakdown.name}', { ...vehicle, breakdown: { provider: 'anders', phone: '+32 1' } })).toBe('Pechhulp');
    expect(fillVehicleText('{breakdown.membership}', withPech)).toBe('TEST-0000');
    expect(fillVehicleText('{breakdown.phone}', vehicle)).toBe('?');
  });

  it('listFor shows exactly one breakdown task, with the number when set', () => {
    const c = [
      { key: 'pechhulp-nummer', moment: 'vooraf-14' as const, text: 'Bij de hand: {breakdown.name} {breakdown.phone}', profile: 'ouders', when: set },
      { key: 'pechhulp-invullen', moment: 'vooraf-14' as const, text: 'Vul je pechhulp in', profile: 'ouders', when: unset },
    ];
    const texts = (v: typeof vehicle | null) => listFor({ kind: 'vooraf-14' }, { trip: skiTrip(), vehicle: v, content: c, custom: [], done: {} }).map(l => l.item.text);
    expect(texts(withPech)).toEqual(['Bij de hand: ANWB Alarmcentrale +31 70 314 14 14']);
    expect(texts(vehicle)).toEqual(['Vul je pechhulp in']);
    expect(texts(null)).toEqual(['Vul je pechhulp in']);
  });
});

describe("children's chores without children", () => {
  it('go to everyone, unless assigned otherwise', () => {
    const item = { key: 'opstap', moment: 'vertrek' as const, text: 'Opstap in', profile: 'kinderen' };
    const ref: MomentRef = { kind: 'vertrek' };
    expect(assigneeFor(skiTrip(), ref, item)).toEqual({ type: 'profile', id: 'kinderen' });
    expect(assigneeFor(skiTrip({ people: { adults: 2, children: 0 } }), ref, item)).toEqual({ type: 'profile', id: 'iedereen' });
    const assigned = skiTrip({ people: { adults: 2, children: 0 }, assignments: { opstap: { type: 'profile', id: 'kinderen' } } });
    expect(assigneeFor(assigned, ref, item)).toEqual({ type: 'profile', id: 'kinderen' });
  });
});
