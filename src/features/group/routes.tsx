import type { RouteObject } from 'react-router-dom';
import { GezinPage } from './GezinPage';
import { ProfilesPage } from './ProfilesPage';
import { HomePage } from './HomePage';

/** Shown when the signed-in user is not in a group yet: create one or accept an invite. */
export { Onboarding } from './Onboarding';

/** Routes owned by the group feature. Paths are relative to "/". */
export const groupRoutes: RouteObject[] = [
  { path: 'gezin', element: <GezinPage /> },
  { path: 'gezin/profielen', element: <ProfilesPage /> },
  { path: 'gezin/thuis', element: <HomePage /> },
];
