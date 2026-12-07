import type { RouteObject } from 'react-router-dom';
import { lazyScreen } from '../../ui/lazy';

// Own chunk: the screen and the Overpass client load only when someone opens it.
const SuppliesScreen = lazyScreen(() => import('./SuppliesScreen'), 'SuppliesScreen');

/** Routes owned by the supplies feature. Paths are relative to "/". */
export const suppliesRoutes: RouteObject[] = [
  { path: 'voorzieningen', element: <SuppliesScreen /> },
];
