import { describe, expect, it } from 'vitest';
import {
  MAINTENANCE_DEFAULTS, MAINTENANCE_HINTS, dueBeforeReturn, dueInfo, maintenanceLogId, markDone, needsAttention, reminderStage, tripDueText,
} from './maintenance';

const item = (key: string, due: string, intervalMonths = 12) => ({ key, label: key.toUpperCase(), due, intervalMonths });

describe('maintenance defaults', () => {
  it('have unique keys, empty dates and a hint each', () => {
    const keys = MAINTENANCE_DEFAULTS.map(d => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual(expect.arrayContaining(['apk', 'gaskeuring', 'dichtheid', 'onderhoud', 'brandblusser', 'truma', 'banden']));
    for (const d of MAINTENANCE_DEFAULTS) {
      expect(d.due).toBe('');
      expect(MAINTENANCE_HINTS[d.key]).toBeTruthy();
    }
  });
});

describe('status chip', () => {
  const t = '2026-12-05';
  it('te laat / vandaag / binnen 30 dagen / ok', () => {
    expect(dueInfo({ due: '2026-12-01' }, t).chip).toBe('Te laat');
    expect(dueInfo({ due: t }, t).chip).toBe('Vandaag');
    expect(dueInfo({ due: '2027-01-04' }, t).chip).toBe('Binnen 30 dagen');
    expect(dueInfo({ due: '2027-01-05' }, t).chip).toBe('Ok');
    expect(dueInfo({ due: '' }, t).chip).toBe('Datum invullen');
  });
  it('lists only items that need attention, most urgent first', () => {
    const r = needsAttention([item('a', '2027-03-01'), item('b', '2026-12-20'), item('c', '2026-11-01'), item('d', '')], t);
    expect(r.map(x => x.item.key)).toEqual(['c', 'b']);
  });
});

describe('Gedaan', () => {
  it('stores last done and moves the due date by the interval', () => {
    expect(markDone(item('gas', '2026-11-01', 24), '2026-12-05')).toMatchObject({ lastDone: '2026-12-05', due: '2028-12-05' });
  });
});

describe('due before the trip returns', () => {
  it('distinguishes overdue, before departure and during the trip', () => {
    const r = dueBeforeReturn(
      [item('apk', '2026-12-01'), item('gaskeuring', '2026-12-20'), item('hesjes', '2026-12-10'), item('banden', '2027-01-01'), item('x', '')],
      '2026-12-05', '2026-12-18', '2026-12-28',
    );
    expect(r.map(x => [x.item.key, x.when])).toEqual([['apk', 'verlopen'], ['hesjes', 'voor-vertrek'], ['gaskeuring', 'tijdens-reis']]);
    expect(tripDueText(r[2]!)).toBe('GASKEURING verloopt tijdens de reis');
  });
});

describe('reminder stages', () => {
  const t = '2026-12-05';
  it('30 days, 7 days and the due date; nothing far ahead or long overdue', () => {
    expect(reminderStage('2027-01-05', t)).toBeNull();
    expect(reminderStage('2027-01-04', t)).toBe('30d');
    expect(reminderStage('2026-12-13', t)).toBe('30d');
    expect(reminderStage('2026-12-12', t)).toBe('7d');
    expect(reminderStage('2026-12-06', t)).toBe('7d');
    expect(reminderStage(t, t)).toBe('vandaag');
    expect(reminderStage('2026-12-02', t)).toBe('vandaag');
    expect(reminderStage('2026-12-01', t)).toBeNull();
    expect(reminderStage('', t)).toBeNull();
  });
  it('builds a safe log id', () => {
    expect(maintenanceLogId('v1', 'apk', '2027-01-04', '30d')).toBe('onderhoud_v1_apk_2027-01-04_30d');
    expect(maintenanceLogId('v1', 'a/b c', '2027-01-04', '7d')).toBe('onderhoud_v1_a-b-c_2027-01-04_7d');
  });
});
