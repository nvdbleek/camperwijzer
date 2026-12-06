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
import { AccessProvider, PendingShell, accessRoutes, useAccess } from '../features/access/routes';

const NAV = [
  { to: '/', icon: 'trips', label: 'Trips', end: true },
  { to: '/gids', icon: 'book', label: 'Gids' },
  { to: '/landen', icon: 'globe', label: 'Landen' },
  { to: '/gezin', icon: 'people', label: 'Gezin' },
  { to: '/meer', icon: 'more', label: 'Meer' },
];

function Shell() {
  const s = useSession();
  const access = useAccess();
  const navigate = useNavigate();
  // Native start-up (splash, back button, deep links) must also run on the login screen.
  useEffect(() => { void initNative(path => navigate(path)); }, [navigate]);
  if (s.authLoading) return <Page><Empty>Laden…</Empty></Page>;
  if (!s.user) return <Login />;
  // Approval layer (DESIGN §11a): not approved yet → only the public guide + "nog alleen op uitnodiging".
  if (access.status === 'loading') return <Page><Empty>Laden…</Empty></Page>;
  if (access.status !== 'approved') return <PendingShell />;
  const user = s.user;
  const g = s.groupId;
  // Tick a task straight from the in-app push snackbar (loaded lazily: keeps the trips code out of the shell).
  const tick = async (tripId: string, checkId: string) => {
    if (!g) return;
    const { setCheck } = await import('../features/trips/data');
    await setCheck(g, tripId, checkId, true, { uid: user.uid, name: s.me?.name || user.displayName || 'Iemand' });
  };
  // Wait for users/{uid}: "no group yet" must be certain before onboarding creates a personal group.
  if (!s.groupId && s.groupLoading) return <Page><Empty>Laden…</Empty></Page>;
  if (!s.groupId) return <Onboarding />;
  return (
    <div className="shell">
      <NativeBridge />
      <PermissionNudge />
      <PushListener uid={s.user.uid} onOpen={url => navigate(url)} source={isNative() ? onNativeForegroundPush : undefined} onTick={tick} />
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
        <p className="muted">Log in met je Google-account. Camperwijzer is nog alleen op uitnodiging.</p>
        <button className="btn filled" onClick={() => s.login().catch(e => alert(e.message))}>Inloggen met Google</button>
      </div>
    </Page>
  );
}

const routes: RouteObject[] = [
  {
    path: '/',
    element: <Shell />,
    children: [...tripRoutes, ...guideRoutes, ...countryRoutes, ...groupRoutes, ...vehicleRoutes, ...settingsRoutes, ...accessRoutes],
  },
];

const router = createBrowserRouter(routes, { basename: import.meta.env.BASE_URL });

export default function App() {
  return <SessionProvider><AccessProvider><RouterProvider router={router} /></AccessProvider><UpdateToast /></SessionProvider>;
}
