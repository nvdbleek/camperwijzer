import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../lib/messaging', () => ({ refreshPushToken: vi.fn(async () => {}), onForegroundPush: vi.fn(async () => () => {}) }));
const { PushListener, snackTasks, tripIdOf } = await import('./index');
type Source = NonNullable<Parameters<typeof PushListener>[0]['source']>;
type Cb = Parameters<Source>[0];

afterEach(cleanup);

describe('snackTasks / tripIdOf', () => {
  it('single task → "Klaar"; several → first 3 with a tick', () => {
    expect(snackTasks({ checkId: 'c' })).toEqual([{ id: 'c', t: 'Klaar' }]);
    const checks = JSON.stringify([1, 2, 3, 4].map(i => ({ id: `c${i}`, t: `T${i}` })));
    expect(snackTasks({ checks }).map(t => t.t)).toEqual(['✓ T1', '✓ T2', '✓ T3']);
    expect(snackTasks({})).toEqual([]);
  });
  it('trip id from the app path', () => {
    expect(tripIdOf('/trips/t1/vertrek?x=1')).toBe('t1');
    expect(tripIdOf('/meer')).toBeNull();
  });
});

describe('PushListener', () => {
  it('ticks tasks of a multi-task push from the snackbar', async () => {
    let push: Cb = () => {};
    const onTick = vi.fn(async () => {});
    const source: Source = async cb => { push = cb; return () => {}; };
    render(<PushListener uid="u1" onTick={onTick} source={source} />);
    await act(async () => {});
    act(() => push({
      title: 'Vertrek over 2 uur: 2 taken voor jou', body: 'a · b', url: '/trips/t1/vertrek',
      checks: JSON.stringify([{ id: 'vertrek:a', t: 'Taak A' }, { id: 'vertrek:b', t: 'Taak B' }]),
    }));
    fireEvent.click(screen.getByText('✓ Taak A'));
    expect(onTick).toHaveBeenCalledWith('t1', 'vertrek:a');
    expect(screen.queryByText('✓ Taak A')).toBeNull();
    fireEvent.click(screen.getByText('✓ Taak B'));
    expect(onTick).toHaveBeenCalledWith('t1', 'vertrek:b');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
