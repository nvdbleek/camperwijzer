/**
 * App shell for signed-in users that are not approved yet (DESIGN §11a): the guide and the country pages are
 * public, everything else shows the "nog alleen op uitnodiging" screen.
 */
import type { ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Icon } from '../../ui';
import { lazyScreen } from '../../ui/lazy';

const PendingPage = lazyScreen(() => import('./PendingPage'), 'PendingPage');

/** Paths a pending user may open: purely static content, no family data. */
export function isPublicPath(pathname: string): boolean {
  return /^\/(gids|landen)(\/|$)/.test(pathname);
}

const NAV = [
  { to: '/', icon: 'van', label: 'Start', end: true },
  { to: '/gids', icon: 'book', label: 'Gids' },
  { to: '/landen', icon: 'globe', label: 'Landen' },
];

/** Also used signed out, with the welcome screen as `home` instead of the pending page. */
export function PendingShell({ home }: { home?: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <div className="shell">
      {isPublicPath(pathname) ? <Outlet /> : home ?? <PendingPage />}
      <nav className="navbar" aria-label="Hoofdmenu">
        {NAV.map(n => (
          <NavLink key={n.to} to={n.to} end={n.end}>
            <span className="pill"><Icon name={n.icon} /></span>{n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
