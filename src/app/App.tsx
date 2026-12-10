import { useEffect } from 'react';
import { createBrowserRouter, NavLink, Outlet, RouterProvider, useNavigate, type RouteObject } from 'react-router-dom';
import { InstallPrompt, PushListener, UpdateToast } from '../pwa';
import { NativeBridge } from './NativeBridge';
import { PermissionNudge } from '../features/settings/NativePermissions';
import { initNative, isNative, onNativeForegroundPush } from '../native';
import { SessionProvider, useSession } from './session';
import { Landing } from './Landing';
import { Icon, Page, Empty } from '../ui';
import { tripRoutes } from '../features/trips/routes';
import { guideRoutes } from '../features/guide/routes';
import { countryRoutes } from '../features/countries/routes';
import { groupRoutes, Onboarding } from '../features/group/routes';
import { vehicleRoutes } from '../features/vehicle/routes';
import { settingsRoutes } from '../features/settings/routes';
import { suppliesRoutes } from '../features/supplies/routes';
import { documentRoutes } from '../features/documents/routes';
import { AccessProvider, PendingShell, accessRoutes, useAccess } from '../features/access/routes';
import { useT, type Key } from '../i18n';
import { LangSync } from './LangSync';
import { OfflineIndicator } from '../ui/OfflineIndicator';
import { background, track } from '../lib/sync';
import { waitForPendingWrites } from 'firebase/firestore';
import { db } from '../lib/firebase';

const NAV: { to: string; icon: string; label: Key; end?: boolean }[] = [
  { to: '/', icon: 'trips', label: 'nav.trips', end: true },
  { to: '/gids', icon: 'book', label: 'nav.guide' },
  { to: '/landen', icon: 'globe', label: 'nav.countries' },
  { to: '/gezin', icon: 'people', label: 'nav.family' },
  { to: '/meer', icon: 'more', label: 'nav.more' },
];

function Shell() {
  const s = useSession();
  const access = useAccess();
  const navigate = useNavigate();
  const t = useT();
  // Native start-up (splash, back button, deep links) must also run on the login screen.
  useEffect(() => { void initNative(path => navigate(path)); }, [navigate]);
  // Writes queued in an earlier session (app closed while offline) count as pending until the server has them.
  const uid = s.user?.uid;
  useEffect(() => { if (uid) track(waitForPendingWrites(db)).catch(() => undefined); }, [uid]);
  if (s.authLoading) return <Page><Empty>{t('common.loading')}</Empty></Page>;
  // Signed out: welcome screen, with the guide and country pages open to everyone.
  if (!s.user) return <PendingShell home={<Landing />} />;
  // Approval layer (DESIGN §11a): not approved yet → only the public guide + "nog alleen op uitnodiging".
  if (access.status === 'loading') return <Page><Empty>{t('common.loading')}</Empty></Page>;
  if (access.status !== 'approved') return <PendingShell />;
  const user = s.user;
  const g = s.groupId;
  // Tick a task straight from the in-app push snackbar (loaded lazily: keeps the trips code out of the shell).
  const tick = async (tripId: string, checkId: string) => {
    if (!g) return;
    const { setCheck, syncOnceFromPush } = await import('../features/trips/data');
    // Not awaited: offline the server confirmation only comes after reconnecting (Firestore queues the write).
    background(setCheck(g, tripId, checkId, true, { uid: user.uid, name: s.me?.name || user.displayName || t('common.someone') }),
      e => console.warn('Afvinken mislukt', e));
    if (s.me?.role !== 'kind') background(syncOnceFromPush(g, tripId, checkId, user.uid), e => console.warn('Eenmalige taak onthouden mislukt', e));
  };
  // Wait for users/{uid}: "no group yet" must be certain before onboarding creates a personal group.
  if (!s.groupId && s.groupLoading) return <Page><Empty>{t('common.loading')}</Empty></Page>;
  if (!s.groupId) return <Onboarding />;
  return (
    <div className="shell">
      <NativeBridge />
      <LangSync />
      <PermissionNudge />
      <PushListener uid={s.user.uid} onOpen={url => navigate(url)} source={isNative() ? onNativeForegroundPush : undefined} onTick={tick} />
      {!isNative() && <InstallPrompt />}
      <Outlet />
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

const routes: RouteObject[] = [
  {
    path: '/',
    element: <Shell />,
    children: [...tripRoutes, ...guideRoutes, ...countryRoutes, ...groupRoutes, ...vehicleRoutes, ...settingsRoutes, ...accessRoutes, ...suppliesRoutes, ...documentRoutes],
  },
];

const router = createBrowserRouter(routes, { basename: import.meta.env.BASE_URL });

export default function App() {
  return <SessionProvider><AccessProvider><RouterProvider router={router} /></AccessProvider><UpdateToast /><OfflineIndicator /></SessionProvider>;
}
