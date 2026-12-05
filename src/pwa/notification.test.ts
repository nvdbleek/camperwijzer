import { describe, expect, it } from 'vitest';
import { checkIdForAction, notificationAfterDone, notificationFromData, parseChecks, urlForAction, type NotificationState } from './notification';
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

describe('multi-task pushes', () => {
  const checks = JSON.stringify([{ id: 'vertrek:rondje', t: 'Rondje om de camper' }, { id: 'vertrek:water', t: 'Water ± 20 l' }, { id: 'vertrek:gas', t: 'Gas dicht' }]);
  const push = { title: 'Vertrek over 2 uur: 3 taken voor jou', body: 'Rondje · Water · Gas', url: '/trips/t1/vertrek', tag: 't1_vertrek', checks };

  it('parseChecks ignores bad input', () => {
    expect(parseChecks(undefined)).toEqual([]);
    expect(parseChecks('{nope')).toEqual([]);
    expect(parseChecks('{"id":"x"}')).toEqual([]);
    expect(parseChecks('[{"id":"a","t":"A"},{"id":3},null,{"id":"","t":"x"}]')).toEqual([{ id: 'a', t: 'A' }]);
  });
  it('one tick button per task, as many as the browser allows', () => {
    const n = notificationFromData(push, 2);
    expect(n.options.actions).toEqual([
      { action: 'done:vertrek:rondje', title: '✓ Rondje om de camper' },
      { action: 'done:vertrek:water', title: '✓ Water ± 20 l' },
    ]);
    expect(notificationFromData(push, 4).options.actions).toHaveLength(3);
    expect(notificationFromData(push, 0).options.actions).toHaveLength(1);
    expect((n.options.data as NotificationState).checks).toHaveLength(3);
    expect(n.options.body).toBe('Rondje · Water · Gas');
  });
  it('a single-task push keeps "Openen" + "Klaar" even if checks were sent', () => {
    const n = notificationFromData({ ...push, checkId: 'vertrek:rondje' });
    expect(n.options.actions?.map(a => a.action)).toEqual(['open', 'klaar']);
  });
  it('a tick opens the list with ?done= and re-shows the rest', () => {
    const data = notificationFromData(push, 2).options.data as NotificationState;
    expect(checkIdForAction(data, 'done:vertrek:water')).toBe('vertrek:water');
    expect(checkIdForAction(data, '')).toBeNull();
    expect(urlForAction(data, 'done:vertrek:water')).toBe('/trips/t1/vertrek?done=vertrek%3Awater');
    const next = notificationAfterDone(data, 'vertrek:water', 2)!;
    expect(next.title).toBe(push.title);
    expect(next.options.tag).toBe('t1_vertrek');
    expect(next.options.silent).toBe(true);
    expect(next.options.body).toBe('Nog 2 open: Rondje om de camper · Gas dicht');
    expect(next.options.actions?.map(a => a.action)).toEqual(['done:vertrek:rondje', 'done:vertrek:gas']);
    const last = notificationAfterDone(next.options.data as NotificationState, 'vertrek:rondje', 2)!;
    expect(last.options.actions?.map(a => a.action)).toEqual(['done:vertrek:gas']);
    expect(notificationAfterDone(last.options.data as NotificationState, 'vertrek:gas', 2)).toBeNull();
  });
  it('tasks beyond the list keep the notification, without buttons for them', () => {
    const data = notificationFromData({ ...push, checks: JSON.stringify([{ id: 'a', t: 'A' }]), checksMore: '2' }).options.data as NotificationState;
    const next = notificationAfterDone(data, 'a')!;
    expect(next.options.body).toBe('Nog 2 open. Tik om de lijst te openen.');
    expect(next.options.actions?.map(a => a.action)).toEqual(['open']);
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
