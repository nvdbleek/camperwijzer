import type { RouteObject } from 'react-router-dom';
import { lazyScreen } from '../../ui/lazy';

const GezinPage = lazyScreen(() => import('./GezinPage'), 'GezinPage');
const ProfilesPage = lazyScreen(() => import('./ProfilesPage'), 'ProfilesPage');
const HomePage = lazyScreen(() => import('./HomePage'), 'HomePage');
const RecurringScreen = lazyScreen(() => import('../trips/RecurringScreen'), 'RecurringScreen');

/** Shown when the signed-in user is not in a group yet: create one or accept an invite. */
export const Onboarding = lazyScreen(() => import('./Onboarding'), 'Onboarding');

/** Routes owned by the group feature. Paths are relative to "/". */
export const groupRoutes: RouteObject[] = [
  { path: 'gezin', element: <GezinPage /> },
  { path: 'gezin/profielen', element: <ProfilesPage /> },
  { path: 'gezin/thuis', element: <HomePage /> },
  { path: 'gezin/vaste-taken', element: <RecurringScreen /> },
];
