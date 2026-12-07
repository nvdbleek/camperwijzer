import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Trip } from '../../model/types';
import { MemoryRouter } from 'react-router-dom';
import { skiTrip, vehicle } from '../../engine/fixtures';

const role = vi.hoisted(() => ({ value: 'lid' }));
vi.mock('../../app/session', () => ({ useSession: () => ({ me: { role: role.value } }) }));
const setGas = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('./data', () => ({ setGas }));

const { GasCard } = await import('./GasCard');
const TZ = 'Europe/Amsterdam';
const onTrip = (over: Partial<Trip> = {}) => skiTrip({ phase: { kind: 'op-stop', stopId: 's2' }, ...over });
const bottles = (t: Trip) => ({ ...t, stops: t.stops.map(s => ({ ...s, site: { ...s.site, pitchGas: false } })) });

afterEach(() => { cleanup(); setGas.mockClear(); role.value = 'lid'; });

describe('GasCard', () => {
  it('on the gas grid: says the bottles are not used', () => {
    render(<GasCard g="g1" trip={onTrip()} vehicle={vehicle} tz={TZ} />);
    expect(screen.getByText(/Gasnet: flessen worden niet gebruikt/)).toBeTruthy();
    expect(screen.getByText(/Hoe schatten we dit/)).toBeTruthy();
  });

  it('on bottles: estimate per bottle and in total', () => {
    render(<GasCard g="g1" trip={bottles(onTrip())} vehicle={vehicle} tz={TZ} />);
    expect(screen.queryByText(/Gasnet/)).toBeNull();
    expect(screen.getByText('Fles in gebruik:')).toBeTruthy();
    expect(screen.getByText('Totaal:')).toBeTruthy();
    expect(screen.getByText(/Verbruik nu|Nodig voor de trip/)).toBeTruthy();
  });

  it('"Fles gewisseld" writes the swap', () => {
    render(<GasCard g="g1" trip={bottles(onTrip())} vehicle={vehicle} tz={TZ} />);
    fireEvent.click(screen.getByRole('button', { name: /Fles gewisseld/ }));
    expect(setGas).toHaveBeenCalledWith('g1', 't1', expect.objectContaining({ bottlesFull: 0, inUseSince: expect.any(Number) }));
  });

  it('bottle (nearly) empty: shortcut "LPG in de buurt" to the supplies screen', () => {
    const empty = bottles(onTrip({ gas: { bottlesFull: 0, inUseSince: Date.now(), startLevel: 0.005 } }));
    render(<MemoryRouter><GasCard g="g1" trip={empty} vehicle={vehicle} tz={TZ} /></MemoryRouter>);
    const link = screen.getByRole('link', { name: /LPG in de buurt/ });
    expect(link.getAttribute('href')).toMatch(/^\/voorzieningen\?trip=t1&cat=lpg/);
    cleanup();
    render(<GasCard g="g1" trip={bottles(onTrip())} vehicle={vehicle} tz={TZ} />);
    expect(screen.queryByRole('link', { name: /LPG in de buurt/ })).toBeNull();
  });

  it('kids see the estimate but no buttons; nothing after the trip or without a vehicle', () => {
    role.value = 'kind';
    render(<GasCard g="g1" trip={onTrip()} vehicle={vehicle} tz={TZ} />);
    expect(screen.queryByRole('button', { name: /Fles gewisseld/ })).toBeNull();
    cleanup();
    const { container } = render(<GasCard g="g1" trip={onTrip({ phase: { kind: 'thuis' } })} vehicle={vehicle} tz={TZ} />);
    expect(container.innerHTML).toBe('');
    cleanup();
    const r = render(<GasCard g="g1" trip={onTrip()} vehicle={null} tz={TZ} />);
    expect(r.container.innerHTML).toBe('');
  });
});
