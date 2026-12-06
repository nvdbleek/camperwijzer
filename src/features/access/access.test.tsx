/** Approval layer: pending users see the public guide and the "nog alleen op uitnodiging" screen only. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../app/session', () => ({
  useSession: () => ({
    user: { uid: 'u1', email: 'nieuw@example.com', displayName: 'Nieuw', emailVerified: true },
    groupId: null, group: null, me: null, logout: vi.fn(),
  }),
}));
vi.mock('../../lib/groupOps', () => ({
  findMyInvites: async () => [],
  acceptInvite: vi.fn(),
}));

const { PendingShell, isPublicPath } = await import('./PendingShell');

afterEach(cleanup);

function at(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<PendingShell />}>
          <Route index element={<p>Trips</p>} />
          <Route path="gids" element={<p>Gidsinhoud</p>} />
          <Route path="landen/:code" element={<p>Landinhoud</p>} />
          <Route path="gezin" element={<p>Gezinsgegevens</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('pending users', () => {
  it('only the guide and country pages are public', () => {
    expect(isPublicPath('/gids')).toBe(true);
    expect(isPublicPath('/gids/gas')).toBe(true);
    expect(isPublicPath('/landen/AT')).toBe(true);
    expect(isPublicPath('/')).toBe(false);
    expect(isPublicPath('/gidsen')).toBe(false);
    expect(isPublicPath('/gezin')).toBe(false);
    expect(isPublicPath('/trips/t1')).toBe(false);
  });

  it('see the guide', async () => {
    at('/gids');
    expect(await screen.findByText('Gidsinhoud')).toBeTruthy();
    at('/landen/AT');
    expect(await screen.findByText('Landinhoud')).toBeTruthy();
  });

  it('see the invite-only screen instead of family data', async () => {
    at('/gezin');
    expect(await screen.findByText('Camperwijzer is nog alleen op uitnodiging')).toBeTruthy();
    expect(screen.queryByText('Gezinsgegevens')).toBeNull();
    at('/');
    expect(screen.queryByText('Trips')).toBeNull();
  });
});
