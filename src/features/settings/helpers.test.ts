import { describe, expect, it } from 'vitest';
import { MOMENT_LABELS, isClock, normalizePrefs, quietSummary } from './helpers';

describe('notification settings', () => {
  it('defaults to enabled with quiet hours 22:00–07:00', () => {
    expect(normalizePrefs(undefined)).toEqual({ enabled: true, mutedMoments: [], quietHours: { start: '22:00', end: '07:00' } });
    expect(normalizePrefs({ enabled: false, quietHours: null })).toEqual({ enabled: false, mutedMoments: [], quietHours: null });
  });
  it('validates clock times', () => {
    expect(isClock('07:00')).toBe(true);
    expect(isClock('23:59')).toBe(true);
    expect(isClock('24:00')).toBe(false);
    expect(isClock('7:00')).toBe(false);
  });
  it('summarises quiet hours across midnight', () => {
    expect(quietSummary({ start: '22:00', end: '07:00' })).toBe('22:00 – 07:00 (9 uur)');
    expect(quietSummary({ start: '13:00', end: '14:30' })).toBe('13:00 – 14:30 (1 u 30 min)');
    expect(quietSummary(null)).toBe('Uit');
  });
  it('has a unique Dutch label for each moment', () => {
    expect(new Set(MOMENT_LABELS.map(m => m.kind)).size).toBe(11);
  });
});
