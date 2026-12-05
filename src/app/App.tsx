import { useEffect } from 'react';
import { createBrowserRouter, NavLink, Outlet, RouterProvider, useNavigate, type RouteObject } from 'react-router-dom';
import { InstallPrompt, PushListener, UpdateToast } from '../pwa';
import { NativeBridge } from './NativeBridge';
import { PermissionNudge } from '../features/settings/NativePermissions';
import { initNative, isNative, onNativeForegroundPush } from '../native';
import { SessionProvider, useSession } from './session';
import { Icon, Page, Empty } from '../ui';
import { tripRoutes } from '../features/trips/routes';
import { guideRoutes } from '../features/guide/routes';
import { countryRoutes } from '../features/countries/routes';
import { groupRoutes, Onboarding } from '../features/group/routes';
import { vehicleRoutes } from '../features/vehicle/routes';
import { settingsRoutes } from '../features/settings/routes';

const NAV = [
  { to: '/', icon: 'trips', label: 'Trips', end: true },
  { to: '/gids', icon: 'book', label: 'Gids' },
  { to: '/landen', icon: 'globe', label: 'Landen' },
  { to: '/gezin', icon: 'people', label: 'Gezin' },
  { to: '/meer', icon: 'more', label: 'Meer' },
];

function Shell() {
  const s = useSession();
  const navigate = useNavigate();
  // Native start-up (splash, back button, deep links) must also run on the login screen.
  useEffect(() => { void initNative(path => navigate(path)); }, [navigate]);
  if (s.authLoading) return <Page><Empty>Laden…</Empty></Page>;
  if (!s.user) return <Login />;
  if (!s.groupId) return <Onboarding />;
  return (
    <div className="shell">
      <NativeBridge />
      <PermissionNudge />
      <PushListener uid={s.user.uid} onOpen={url => navigate(url)} source={isNative() ? onNativeForegroundPush : undefined} />
      {!isNative() && <InstallPrompt />}
      <Outlet />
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

function Login() {
  const s = useSession();
  return (
    <Page>
      <div style={{ textAlign: 'center', paddingTop: '18vh' }}>
        <Icon name="van" size={64} />
        <h1 style={{ fontWeight: 500 }}>Camperwijzer</h1>
        <p className="muted">Log in met je @bleeken.eu-account.</p>
        <button className="btn filled" onClick={() => s.login().catch(e => alert(e.message))}>Inloggen met Google</button>
      </div>
    </Page>
  );
}

const routes: RouteObject[] = [
  {
    path: '/',
    element: <Shell />,
    children: [...tripRoutes, ...guideRoutes, ...countryRoutes, ...groupRoutes, ...vehicleRoutes, ...settingsRoutes],
  },
];

const router = createBrowserRouter(routes, { basename: import.meta.env.BASE_URL });

export default function App() {
  return <SessionProvider><RouterProvider router={router} /><UpdateToast /></SessionProvider>;
}
