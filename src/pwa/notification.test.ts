import { describe, expect, it } from 'vitest';
import { notificationFromData, urlForAction } from './notification';
import { isIosSafari } from './install';

describe('notificationFromData', () => {
  it('shows only "Openen" for a multi-item push', () => {
    const n = notificationFromData({ title: 'Vertrek over 2 uur: 4 taken voor jou', body: 'a · b', url: '/trips/t1/vertrek', tag: 't1_vertrek' });
    expect(n.title).toBe('Vertrek over 2 uur: 4 taken voor jou');
    expect(n.options.actions?.map(a => a.action)).toEqual(['open']);
    expect(n.options.requireInteraction).toBe(false);
  });
  it('adds "Klaar" and keeps urgent pushes on screen when one item is concerned', () => {
    const n = notificationFromData({ title: 'x', body: '', url: '/trips/t1/vertrek-bestemming@s2', checkId: 'vertrek-bestemming@s2:slotontdooier-terug', urgent: '1' });
    expect(n.options.actions?.map(a => a.title)).toEqual(['Openen', 'Klaar']);
    expect(n.options.requireInteraction).toBe(true);
  });
});

describe('urlForAction', () => {
  const data = { url: '/trips/t1/vertrek', checkId: 'vertrek:rondje' };
  it('opens the checklist', () => expect(urlForAction(data, '')).toBe('/trips/t1/vertrek'));
  it('"Klaar" adds ?done=<checkId>', () => expect(urlForAction(data, 'klaar')).toBe('/trips/t1/vertrek?done=vertrek%3Arondje'));
  it('appends to an existing query', () => expect(urlForAction({ url: '/x?a=1', checkId: 'c' }, 'klaar')).toBe('/x?a=1&done=c'));
});

describe('isIosSafari', () => {
  it('detects iPhone Safari but not Chrome on iOS or Android', () => {
    expect(isIosSafari('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')).toBe(true);
    expect(isIosSafari('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1')).toBe(false);
    expect(isIosSafari('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36')).toBe(false);
  });
});
