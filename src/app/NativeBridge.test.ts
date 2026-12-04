import { describe, expect, it } from 'vitest';
import { activeTrip } from './NativeBridge';
import type { Trip } from '../model/types';

const t = (id: string, depart: string, kind: Trip['phase']['kind']) => ({ id, depart, phase: { kind } } as unknown as Trip);

describe('activeTrip', () => {
  it('prefers a trip under way, else the next unfinished one', () => {
    expect(activeTrip([t('a', '2030-01-05T08:00', 'voorbereiding'), t('b', '2030-01-01T08:00', 'op-stop')])?.id).toBe('b');
    expect(activeTrip([t('a', '2030-02-05T08:00', 'voorbereiding'), t('c', '2030-01-05T08:00', 'voorbereiding'), t('d', '2029-01-01T08:00', 'thuis')])?.id).toBe('c');
    expect(activeTrip([t('d', '2029-01-01T08:00', 'thuis')])).toBeNull();
  });
});
