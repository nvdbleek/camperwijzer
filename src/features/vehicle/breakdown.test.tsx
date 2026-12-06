import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { VehicleBreakdown } from '../../model/types';
import { BreakdownSection } from './BreakdownSection';

function Harness({ initial }: { initial?: VehicleBreakdown }) {
  const [b, setB] = useState<VehicleBreakdown | undefined>(initial);
  return <BreakdownSection value={b} disabled={false} onChange={setB} />;
}
const input = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;

afterEach(cleanup);

describe('Pechhulp in the vehicle editor', () => {
  it('picking a preset prefills the numbers with the source; editable; membership kept', () => {
    render(<Harness initial={{ provider: 'anders', name: 'Oud', phone: '+31 1 234', membership: 'TEST-0000' }} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Pechhulpdienst' }), { target: { value: 'adac' } });
    expect(input('Nummer vanuit het buitenland').value).toBe('+49 89 22 22 22');
    expect(input('Nummer in eigen land').value).toBe('089 20 20 40 00');
    expect(input('Lid-/polisnummer').value).toBe('TEST-0000');
    expect(screen.getByRole('link', { name: /website van ADAC/ }).getAttribute('href')).toBe('https://www.adac.de/services/pannenhilfe/');
    expect(screen.getByText(/Controleer ze met je eigen pas of polis/)).toBeTruthy();
    fireEvent.change(input('Nummer vanuit het buitenland'), { target: { value: '+49 1 2345' } });
    expect(input('Nummer vanuit het buitenland').value).toBe('+49 1 2345');
  });

  it('"Via mijn autoverzekering" leaves the number empty and asks for the insurer\'s number; "geen" removes it', () => {
    render(<Harness />);
    expect(screen.queryByRole('textbox', { name: 'Nummer vanuit het buitenland' })).toBeNull();
    fireEvent.change(screen.getByRole('combobox', { name: 'Pechhulpdienst' }), { target: { value: 'verzekering' } });
    expect(input('Nummer vanuit het buitenland').value).toBe('');
    expect(screen.getByText(/alarmnummer van je verzekeraar/)).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'Pechhulpdienst' }), { target: { value: '' } });
    expect(screen.queryByRole('textbox', { name: 'Nummer vanuit het buitenland' })).toBeNull();
  });
});
