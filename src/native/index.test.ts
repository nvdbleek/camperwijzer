import { describe, expect, it } from 'vitest';
import { isNative, syncGeofences, tripRegions } from './index';
import type { Trip } from '../model/types';

const trip = {
  id: 't1',
  phase: { kind: 'voorbereiding' },
  stops: [
    { id: 's1', name: 'Camping A', type: 'tussenstop', arrive: '', depart: '', location: { lat: 49, lng: 8 } },
    { id: 's2', name: 'Zonder locatie', type: 'bestemming', arrive: '', depart: '' },
    { id: 's3', name: 'Camping B', type: 'bestemming', arrive: '', depart: '', location: { lat: 47, lng: 11, radiusM: 500 } },
  ],
} as unknown as Trip;

describe('native bridge', () => {
  it('maps home and stops with a location to regions (default 300 m)', () => {
    expect(tripRegions(trip, { lat: 52, lng: 5 })).toEqual([
      { id: 'home', lat: 52, lng: 5, radiusM: 300, name: 'thuis' },
      { id: 's1', lat: 49, lng: 8, radiusM: 300, name: 'Camping A' },
      { id: 's3', lat: 47, lng: 11, radiusM: 500, name: 'Camping B' },
    ]);
    expect(tripRegions(trip, null).map(r => r.id)).toEqual(['s1', 's3']);
  });

  it('is a no-op on the web', async () => {
    expect(isNative()).toBe(false);
    expect(await syncGeofences('g', trip, null)).toBeNull();
  });
});
