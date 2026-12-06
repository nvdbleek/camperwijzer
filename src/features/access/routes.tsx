import type { RouteObject } from 'react-router-dom';
import { lazyScreen } from '../../ui/lazy';

const AanvragenPage = lazyScreen(() => import('./AanvragenPage'), 'AanvragenPage');

export { AccessProvider, useAccess } from './AccessProvider';
export { PendingShell } from './PendingShell';

/** Routes owned by the access feature (DESIGN §11a). Paths are relative to "/". */
export const accessRoutes: RouteObject[] = [
  { path: 'meer/aanvragen', element: <AanvragenPage /> },
];
