// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { BREAKDOWN_PRESETS, PHONE_RE, breakdownError, breakdownName, cleanBreakdown, pickProvider, presetOf, telHref } from './breakdown';

describe('breakdown presets', () => {
  it('have unique slug ids, "verzekering" and "anders" included', () => {
    const ids = BREAKDOWN_PRESETS.map(p => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]{1,40}$/);
    expect(ids).toContain('verzekering');
    expect(ids).toContain('anders');
  });

  it('every prefilled number is valid and has an official https source and a check date', () => {
    for (const p of BREAKDOWN_PRESETS) {
      if (!p.phone && !p.phoneHome) continue;
      expect(p.sources?.length, p.id).toBeGreaterThan(0);
      for (const s of p.sources!) expect(s, p.id).toMatch(/^https:\/\/(www\.)?[a-z0-9.-]+\.(nl|be|de|at)\//);
      expect(p.checked, p.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (p.phone) {
        expect(p.phone, p.id).toMatch(PHONE_RE);
        expect(p.phone, `${p.id}: abroad number in international format`).toMatch(/^\+\d/);
      }
      if (p.phoneHome) expect(p.phoneHome, p.id).toMatch(PHONE_RE);
      expect(p.name.length, p.id).toBeLessThanOrEqual(60);
    }
  });

  it('presets without a verified number have none to prefill', () => {
    expect(presetOf('verzekering')?.phone).toBeUndefined();
    expect(presetOf('anders')?.phone).toBeUndefined();
  });
});

describe('breakdown helpers', () => {
  it('picking a provider prefills name and numbers and keeps membership and note', () => {
    const prev = { provider: 'anwb', name: 'ANWB Alarmcentrale', phone: '+31 70 314 14 14', membership: 'TEST-0000', note: 'Pas in de map' };
    expect(pickProvider(prev, 'adac')).toEqual({
      provider: 'adac', name: 'ADAC', phone: '+49 89 22 22 22', phoneHome: '089 20 20 40 00', membership: 'TEST-0000', note: 'Pas in de map',
    });
    expect(pickProvider(prev, 'verzekering')).toMatchObject({ provider: 'verzekering', phone: '', phoneHome: '' });
    expect(pickProvider(prev, 'anders')).toMatchObject({ provider: 'anders', name: '', phone: '' });
    expect(pickProvider(prev, '')).toBeUndefined();
  });

  it('cleans for Firestore: trims, drops empty optionals, fills the preset name', () => {
    expect(cleanBreakdown({ provider: 'vab', phone: ' +32 3 253 65 65 ', phoneHome: '', membership: '  ', note: '' }))
      .toEqual({ provider: 'vab', name: 'VAB', phone: '+32 3 253 65 65' });
    expect(cleanBreakdown({ provider: 'anders', name: ' Eigen ', phone: '+31 1 234' })).toEqual({ provider: 'anders', name: 'Eigen', phone: '+31 1 234' });
    expect(cleanBreakdown({ provider: '', phone: '' })).toBeUndefined();
    expect(cleanBreakdown(undefined)).toBeUndefined();
  });

  it('validates like firestore.rules', () => {
    expect(breakdownError(undefined)).toBeNull();
    expect(breakdownError({ provider: 'anwb', phone: '+31 70 314 14 14' })).toBeNull();
    expect(breakdownError({ provider: 'verzekering', phone: '' })).toMatch(/Vul het pechhulpnummer in/);
    expect(breakdownError({ provider: 'anders', phone: 'bel mij' })).toMatch(/alleen cijfers/);
    expect(breakdownError({ provider: 'anwb', phone: '+31 70 314 14 14', membership: 'x'.repeat(41) })).toMatch(/40/);
    expect(breakdownError({ provider: 'anwb', phone: '+31 70 314 14 14', note: 'x'.repeat(201) })).toMatch(/200/);
  });

  it('name and tel: link', () => {
    expect(breakdownName({ provider: 'oeamtc' })).toBe('ÖAMTC');
    expect(breakdownName({ provider: 'anders', name: '' })).toBe('Pechhulp');
    expect(telHref('+31 (0)70-314 14 14')).toBe('tel:+310703141414');
    expect(telHref('+31 70 314 14 14')).toBe('tel:+31703141414');
  });
});
