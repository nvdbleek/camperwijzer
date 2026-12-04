import { describe, expect, it } from 'vitest';
import { exitAlertRecipients, inQuietHours, isDuplicateEvent, parentSummaries, prefsOf, responsibleFor, route, type Checks } from './routing';
import { amsterdamWinter as at, item, member, person, profile } from './fixtures.test-util';

const TZ = 'Europe/Amsterdam';
const a = member('a', 'beheerder', ['ouders', 'chauffeur']);
const b = member('b', 'lid', ['ouders', 'keuken']);
const k1 = member('k1', 'kind', ['kinderen', 'keuken']);
const k2 = member('k2', 'kind', ['kinderen']);
const members = [a, b, k1, k2];
const uids = (r: { deliveries: { uid: string }[] }) => r.deliveries.map(d => d.uid).sort();

describe('inQuietHours', () => {
  const qh = { start: '22:00', end: '07:00' };
  it('spans midnight', () => {
    expect(inQuietHours(at('21:59'), TZ, qh)).toBe(false);
    expect(inQuietHours(at('22:00'), TZ, qh)).toBe(true);
    expect(inQuietHours(at('23:30'), TZ, qh)).toBe(true);
    expect(inQuietHours(at('00:15'), TZ, qh)).toBe(true);
    expect(inQuietHours(at('06:59'), TZ, qh)).toBe(true);
    expect(inQuietHours(at('07:00'), TZ, qh)).toBe(false);
  });
  it('handles a same-day range and no quiet hours', () => {
    expect(inQuietHours(at('13:30'), TZ, { start: '13:00', end: '15:00' })).toBe(true);
    expect(inQuietHours(at('15:00'), TZ, { start: '13:00', end: '15:00' })).toBe(false);
    expect(inQuietHours(at('23:00'), TZ, null)).toBe(false);
    expect(inQuietHours(at('23:00'), TZ, { start: '08:00', end: '08:00' })).toBe(false);
  });
  it('uses the group timezone, not UTC', () => {
    // 21:30 UTC = 22:30 in Amsterdam (winter) → quiet; but 21:30 in London is not.
    const t = Date.parse('2030-12-10T21:30:00Z');
    expect(inQuietHours(t, 'Europe/Amsterdam', qh)).toBe(true);
    expect(inQuietHours(t, 'Europe/London', qh)).toBe(false);
  });
});

describe('prefsOf', () => {
  it('fills defaults; null quiet hours means none', () => {
    expect(prefsOf({ notifications: undefined as never }).quietHours).toEqual({ start: '22:00', end: '07:00' });
    expect(prefsOf({ notifications: { enabled: true, mutedMoments: [], quietHours: null } }).quietHours).toBeNull();
  });
});

describe('responsibleFor', () => {
  it('profiles, iedereen and a direct assignee', () => {
    expect(responsibleFor(item('gas', 'vertrek', profile('ouders')), undefined, members).sort()).toEqual(['a', 'b']);
    expect(responsibleFor(item('tas', 'inpakken', profile('iedereen')), undefined, members).sort()).toEqual(['a', 'b', 'k1', 'k2']);
    expect(responsibleFor(item('x', 'vertrek', person('k2')), undefined, members)).toEqual(['k2']);
  });
  it('children only get their own: not keuken items even when in that profile', () => {
    expect(responsibleFor(item('koelkast', 'vertrek', profile('keuken')), undefined, members)).toEqual(['b']);
    expect(responsibleFor(item('mat', 'vertrek', profile('kinderen')), undefined, members).sort()).toEqual(['k1', 'k2']);
  });
  it('a claimed item goes only to the claimer (also a child claiming a parents item)', () => {
    const it1 = item('gas', 'vertrek', profile('ouders'));
    expect(responsibleFor(it1, { done: false, by: null, at: null, claimedBy: 'b' }, members)).toEqual(['b']);
    expect(responsibleFor(it1, { done: false, by: null, at: null, claimedBy: 'k1' }, members)).toEqual(['k1']);
    // claimer no longer a member → back to the assignee
    expect(responsibleFor(it1, { done: false, by: null, at: null, claimedBy: 'gone' }, members).sort()).toEqual(['a', 'b']);
  });
});

describe('route', () => {
  const day = at('10:00');
  const items = [
    item('vignet', 'vooraf-14', profile('ouders')),
    item('tas', 'vooraf-14', profile('iedereen')),
    item('band', 'vooraf-14', profile('chauffeur')),
  ];
  const base = { members, items, checks: {} as Checks, moment: 'vooraf-14' as const, now: day, timezone: TZ };

  it('sends each member only their open items', () => {
    const r = route(base);
    expect(uids(r)).toEqual(['a', 'b', 'k1', 'k2']);
    expect(r.deliveries.find(d => d.uid === 'a')!.items.map(i => i.item.key)).toEqual(['vignet', 'tas', 'band']);
    expect(r.deliveries.find(d => d.uid === 'k1')!.items.map(i => i.item.key)).toEqual(['tas']);
  });
  it('skips done items and members without open items', () => {
    const checks: Checks = { 'vooraf-14:tas': { done: true, by: 'a', at: 1 } };
    expect(uids(route({ ...base, checks }))).toEqual(['a', 'b']);
  });
  it('claimed items reach only the claimer', () => {
    const checks: Checks = { 'vooraf-14:vignet': { done: false, by: null, at: null, claimedBy: 'b' } };
    const r = route({ ...base, items: [items[0]!], checks });
    expect(uids(r)).toEqual(['b']);
  });
  it('respects notifications off and muted moments', () => {
    const ms = [member('a', 'lid', ['ouders'], { enabled: false }), member('b', 'lid', ['ouders'], { mutedMoments: ['vooraf-14'] })];
    expect(uids(route({ ...base, members: ms }))).toEqual([]);
  });
  it('urgent items bypass a muted moment', () => {
    const ms = [member('b', 'lid', ['ouders'], { mutedMoments: ['vertrek'] })];
    const urgent = item('rondje', 'vertrek', profile('ouders'), { urgent: true });
    const normal = item('water', 'vertrek', profile('ouders'));
    const r = route({ ...base, members: ms, items: [urgent, normal], moment: 'vertrek' });
    expect(r.deliveries[0]!.items.map(i => i.item.key)).toEqual(['rondje']);
    expect(r.deliveries[0]!.urgent).toBe(true);
  });
  it('defers non-urgent pushes in quiet hours', () => {
    const r = route({ ...base, now: at('23:00') });
    expect(r.deliveries).toEqual([]);
    expect(r.deferred.sort()).toEqual(['a', 'b', 'k1', 'k2']);
  });
  it('urgent items and departure moments bypass quiet hours', () => {
    const night = at('05:30');
    const urgent = [item('ontdooier', 'aankomst-bestemming', profile('ouders'), { urgent: true })];
    expect(uids(route({ ...base, items: urgent, moment: 'aankomst-bestemming', now: night }))).toEqual(['a', 'b']);
    const dep = [item('water', 'vertrek', profile('chauffeur'))];
    expect(uids(route({ ...base, items: dep, moment: 'vertrek', now: night }))).toEqual(['a']);
  });
  it('a take-back pair open at a departure is urgent', () => {
    const pair = item('ontdooier-terug', 'vertrek-bestemming', profile('ouders'), { pair: true });
    const ms = [member('a', 'lid', ['ouders'], { mutedMoments: ['vertrek-bestemming'] })];
    const r = route({ ...base, members: ms, items: [pair], moment: 'vertrek-bestemming' });
    expect(r.deliveries[0]).toMatchObject({ uid: 'a', urgent: true });
  });
  it('only= limits to the deferred members', () => {
    expect(uids(route({ ...base, only: ['k2'] }))).toEqual(['k2']);
  });
});

describe('parentSummaries', () => {
  const base = { members, checks: {} as Checks, moment: 'vertrek' as const, now: at('09:00'), timezone: TZ };
  it("tells parents what is open for others, never children", () => {
    const items = [item('mat', 'vertrek', profile('kinderen')), item('gas', 'vertrek', profile('ouders')), item('band', 'vertrek', profile('chauffeur'))];
    const r = parentSummaries({ ...base, items });
    expect(uids(r)).toEqual(['a', 'b']);
    expect(r.deliveries.find(d => d.uid === 'a')!.items.map(i => i.item.key)).toEqual(['mat']);
    expect(r.deliveries.find(d => d.uid === 'b')!.items.map(i => i.item.key)).toEqual(['mat', 'band']);
  });
  it('nothing when everything open is their own', () => {
    expect(parentSummaries({ ...base, items: [item('gas', 'vertrek', profile('ouders'))] }).deliveries).toEqual([]);
  });
});

describe('exitAlertRecipients', () => {
  it('responsible members plus parents, ignoring mute; notifications-off still respected', () => {
    const ms = [
      member('a', 'lid', ['ouders'], { mutedMoments: ['vertrek-bestemming'] }),
      member('b', 'lid', ['ouders'], { enabled: false }),
      member('k1', 'kind', ['kinderen']),
      member('k2', 'kind', ['kinderen']),
    ];
    const items = [item('mat-terug', 'vertrek-bestemming', person('k1'), { pair: true })];
    const r = exitAlertRecipients({ members: ms, items, checks: {}, moment: 'vertrek-bestemming' });
    expect(r.map(d => d.uid).sort()).toEqual(['a', 'k1']);
    expect(r.every(d => d.urgent)).toBe(true);
  });
  it('nothing when all is taken back', () => {
    const items = [item('mat-terug', 'vertrek-bestemming', person('k1'), { pair: true })];
    expect(exitAlertRecipients({ members, items, checks: { 'vertrek-bestemming:mat-terug': { done: true, by: 'k1', at: 1 } }, moment: 'vertrek-bestemming' })).toEqual([]);
  });
});

describe('isDuplicateEvent', () => {
  it('within 10 minutes is a duplicate, either direction', () => {
    const t = at('10:00');
    expect(isDuplicateEvent(undefined, t)).toBe(false);
    expect(isDuplicateEvent(t - 9 * 60_000, t)).toBe(true);
    expect(isDuplicateEvent(t + 60_000, t)).toBe(true);
    expect(isDuplicateEvent(t - 11 * 60_000, t)).toBe(false);
  });
});
