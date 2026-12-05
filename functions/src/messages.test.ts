import { describe, expect, it } from 'vitest';
import type { MomentRef, Trip } from '../../src/model/types';
import { CHECKS_MAX, CHECKS_MAX_BYTES, CHECK_TEXT_MAX, encodeChecks, exitMessage, firstMessage, reminderMessage, shortText } from './messages';
import { item, profile } from './fixtures.test-util';

const trip: Pick<Trip, 'id' | 'stops'> = { id: 't1', stops: [] };
const ref: MomentRef = { kind: 'vertrek' };
const items = (n: number, text = (i: number) => `Taak ${i}`) =>
  Array.from({ length: n }, (_, i) => item(`k${i}`, 'vertrek', profile('chauffeur'), { text: text(i) }));
const bytes = (s: string) => new TextEncoder().encode(s).length;
const parse = (s?: string) => JSON.parse(s ?? '[]') as { id: string; t: string }[];

describe('shortText', () => {
  it('keeps short texts and squashes whitespace', () => expect(shortText('  Water  ± 20 l ')).toBe('Water ± 20 l'));
  it('cuts long texts to the limit with an ellipsis', () => {
    const s = shortText('Slotontdooier onder de camper vandaan halen en terug in het handschoenenkastje leggen');
    expect(Array.from(s).length).toBeLessThanOrEqual(CHECK_TEXT_MAX);
    expect(s.endsWith('…')).toBe(true);
    expect(s.startsWith('Slotontdooier onder de camper')).toBe(true);
  });
  it('does not split emoji', () => {
    const s = shortText('🚐'.repeat(50), 5);
    expect(s).toBe('🚐🚐🚐🚐…');
  });
});

describe('encodeChecks', () => {
  it('nothing for 0 or 1 task (single tasks use checkId)', () => {
    expect(encodeChecks([])).toEqual({});
    expect(encodeChecks(items(1))).toEqual({});
  });
  it('lists id and short text for 2+ tasks', () => {
    const r = encodeChecks(items(2));
    expect(parse(r.checks)).toEqual([{ id: 'vertrek:k0', t: 'Taak 0' }, { id: 'vertrek:k1', t: 'Taak 1' }]);
    expect(r.checksMore).toBeUndefined();
  });
  it(`caps at ${CHECKS_MAX} tasks and says how many are left out`, () => {
    const r = encodeChecks(items(12));
    expect(parse(r.checks)).toHaveLength(CHECKS_MAX);
    expect(r.checksMore).toBe(String(12 - CHECKS_MAX));
  });
  it('stays within the byte budget with long ids and multi-byte texts', () => {
    const long = Array.from({ length: 10 }, (_, i) =>
      item(`${'x'.repeat(150)}${i}`, 'vertrek-bestemming', profile('ouders'), { text: 'Ä€🚐'.repeat(30) }));
    const r = encodeChecks(long);
    expect(bytes(r.checks!)).toBeLessThanOrEqual(CHECKS_MAX_BYTES);
    const list = parse(r.checks);
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThan(CHECKS_MAX);
    expect(Number(r.checksMore)).toBe(10 - list.length);
    list.forEach(c => expect(Array.from(c.t).length).toBeLessThanOrEqual(CHECK_TEXT_MAX));
  });
});

describe('messages carry the task list', () => {
  it('first/reminder: checks for several tasks, checkId for one', () => {
    const many = firstMessage(trip, ref, items(3), false);
    expect(many.checkId).toBeUndefined();
    expect(parse(many.checks).map(c => c.id)).toEqual(['vertrek:k0', 'vertrek:k1', 'vertrek:k2']);
    const one = reminderMessage(trip, ref, items(1), false);
    expect(one.checkId).toBe('vertrek:k0');
    expect(one.checks).toBeUndefined();
  });
  it('exit message with several forgotten items lists them too', () => {
    const m = exitMessage(trip, ref, items(2));
    expect(parse(m.checks)).toHaveLength(2);
  });
  it('the whole data payload stays well under the 4 KB FCM limit', () => {
    const m = firstMessage(trip, ref, items(30, i => `${'Heel lange taakomschrijving '.repeat(4)}${i}`), true);
    const data = { ...m, groupId: 'g'.repeat(28) };
    const size = Object.entries(data).reduce((n, [k, v]) => n + bytes(k) + bytes(String(v)), 0);
    expect(size).toBeLessThan(3000);
  });
});
