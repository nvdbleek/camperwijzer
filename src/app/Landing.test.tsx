import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const login = vi.fn(async () => { throw new Error('Popup gesloten'); });
vi.mock('./session', () => ({ useSession: () => ({ login }) }));

import { Landing } from './Landing';

describe('Landing (signed out)', () => {
  it('sign-in, invite-only note, public guide links', async () => {
    render(<MemoryRouter><Landing /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Camperwijzer' })).toBeTruthy();
    expect(screen.getByText(/nog alleen op uitnodiging/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Bekijk de gids/ }).getAttribute('href')).toBe('/gids');
    expect(screen.getByRole('link', { name: /Landen/ }).getAttribute('href')).toBe('/landen');
    fireEvent.click(screen.getByRole('button', { name: /Inloggen met Google/ }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Popup gesloten'));
    expect(login).toHaveBeenCalledTimes(1);
  });
});
