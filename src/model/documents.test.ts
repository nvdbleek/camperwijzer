import { describe, expect, it } from 'vitest';
import {
  DOC_MAX_BYTES, checkFile, currentTripIds, docFileFor, docFilePath, docsForTrip, expiryState, isHttpsUrl, offlineByDefault, type TravelDoc,
} from './documents';

const d = (x: Partial<TravelDoc>): TravelDoc => ({ id: 'x', title: 'T', type: 'overig', createdBy: 'u', created: 1, by: 'u', at: 1, ...x });

describe('travel documents', () => {
  it('accepts PDF/JPEG/PNG up to 10 MB; the stored name never is the user file name', () => {
    expect(checkFile({ type: 'application/pdf', size: 10 })).toBeNull();
    expect(checkFile({ type: 'image/heic', size: 10 })).toBe('type');
    expect(checkFile({ type: 'image/png', size: DOC_MAX_BYTES + 1 })).toBe('size');
    expect(checkFile({ type: 'image/png', size: 0 })).toBe('empty');
    expect(docFileFor({ type: 'image/jpeg', size: 5 })).toEqual({ name: 'document.jpg', type: 'image/jpeg', size: 5 });
    expect(() => docFileFor({ type: 'text/html', size: 5 })).toThrow();
    expect(docFilePath('g', 'd', 'document.pdf')).toBe('groups/g/documents/d/document.pdf');
  });

  it('expiry: verlopen, binnenkort (30 days), ok, none', () => {
    expect(expiryState('2026-12-06', '2026-12-07')).toBe('verlopen');
    expect(expiryState('2026-12-07', '2026-12-07')).toBe('binnenkort');
    expect(expiryState('2027-01-06', '2026-12-07')).toBe('binnenkort');
    expect(expiryState('2027-01-07', '2026-12-07')).toBe('ok');
    expect(expiryState(undefined, '2026-12-07')).toBe('none');
    expect(expiryState('morgen', '2026-12-07')).toBe('none');
  });

  it('offline by default: camper documents and documents of current/upcoming trips', () => {
    const cur = currentTripIds([{ id: 'past', returnHome: '2026-01-02T18:00' }, { id: 'next', returnHome: '2027-01-02T18:00' }], '2026-12-07');
    expect([...cur]).toEqual(['next']);
    expect(offlineByDefault(d({ type: 'kenteken' }), cur)).toBe(true);
    expect(offlineByDefault(d({ vehicleId: 'v1' }), cur)).toBe(true);
    expect(offlineByDefault(d({ tripId: 'next', type: 'camping' }), cur)).toBe(true);
    expect(offlineByDefault(d({ tripId: 'past', type: 'camping' }), cur)).toBe(false);
    expect(offlineByDefault(d({ type: 'acsi' }), cur)).toBe(false);
  });

  it('documents of a trip: own, its camper and unlinked camper documents', () => {
    const docs = [d({ id: 'a', tripId: 't1' }), d({ id: 'b', tripId: 't2' }), d({ id: 'c', vehicleId: 'v1' }), d({ id: 'e', vehicleId: 'v2' }),
      d({ id: 'f', type: 'pechhulp' }), d({ id: 'g', type: 'acsi' })];
    expect(docsForTrip(docs, { id: 't1', vehicleId: 'v1' }).map(x => x.id)).toEqual(['a', 'c', 'f']);
  });

  it('links must be https', () => {
    expect(isHttpsUrl('https://example.com/form.pdf')).toBe(true);
    expect(isHttpsUrl('http://example.com')).toBe(false);
    expect(isHttpsUrl('javascript:alert(1)')).toBe(false);
  });

  it('the app never creates download URLs (no long-lived public links to documents)', () => {
    const sources = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    expect(Object.entries(sources).filter(([, code]) => code.includes('getDownload' + 'URL')).map(([f]) => f)).toEqual([]);
  });
});
