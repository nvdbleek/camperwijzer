import { describe, expect, it } from 'vitest';
import { checkId, momentKey, parseMomentKey } from './index';

describe('momentKey', () => {
  it('round-trips stop and daily moments', () => {
    const ref = { kind: 'dagelijks' as const, stopId: 's2', date: '2026-12-21' };
    expect(momentKey(ref)).toBe('dagelijks@s2@2026-12-21');
    expect(parseMomentKey(momentKey(ref))).toEqual(ref);
    expect(checkId({ kind: 'vertrek' }, 'rondje')).toBe('vertrek:rondje');
  });
});
