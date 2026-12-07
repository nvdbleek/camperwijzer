/**
 * App shell for signed-in users that are not approved yet (DESIGN §11a): the guide and the country pages are
 * public, everything else shows the "nog alleen op uitnodiging" screen.
 */
import type { ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Icon } from '../../ui';
import { lazyScreen } from '../../ui/lazy';
import { useT, type Key } from '../../i18n';

const PendingPage = lazyScreen(() => import('./PendingPage'), 'PendingPage');

/** Paths a pending user may open: purely static content, no family data. */
export function isPublicPath(pathname: string): boolean {
  return /^\/(gids|landen)(\/|$)/.test(pathname);
}

const NAV: { to: string; icon: string; label: Key; end?: boolean }[] = [
  { to: '/', icon: 'van', label: 'nav.start', end: true },
  { to: '/gids', icon: 'book', label: 'nav.guide' },
  { to: '/landen', icon: 'globe', label: 'nav.countries' },
];

/** Also used signed out, with the welcome screen as `home` instead of the pending page. */
export function PendingShell({ home }: { home?: ReactNode }) {
  const { pathname } = useLocation();
  const t = useT();
  return (
    <div className="shell">
      {isPublicPath(pathname) ? <Outlet /> : home ?? <PendingPage />}
      <nav className="navbar" aria-label={t('nav.main')}>
        {NAV.map(n => (
          <NavLink key={n.to} to={n.to} end={n.end}>
            <span className="pill"><Icon name={n.icon} /></span>{t(n.label)}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
