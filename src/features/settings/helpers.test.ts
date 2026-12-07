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

describe('weather notices and 24h clock steps', () => {
  it('three weather switches, half-hour steps', async () => {
    const { WEATHER_NOTICES, CLOCK_STEPS } = await import('./helpers');
    expect(WEATHER_NOTICES.map(n => n.kind)).toEqual(['weer-info', 'weer-alarm', 'weer-plek']);
    // mutedMoments is a list of at most 20 in the Firestore rules: all moments and weather kinds fit.
    expect(MOMENT_LABELS.length + WEATHER_NOTICES.length).toBeLessThanOrEqual(20);
    expect(CLOCK_STEPS).toHaveLength(48);
    expect(CLOCK_STEPS.slice(0, 3)).toEqual(['00:00', '00:30', '01:00']);
    expect(CLOCK_STEPS).toContain('22:00');
    expect(CLOCK_STEPS.at(-1)).toBe('23:30');
  });
});
