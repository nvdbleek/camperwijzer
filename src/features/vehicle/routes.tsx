import type { RouteObject } from 'react-router-dom';
import { lazyScreen } from '../../ui/lazy';

const VehicleList = lazyScreen(() => import('./VehicleList'), 'VehicleList');
const VehicleEditor = lazyScreen(() => import('./VehicleEditor'), 'VehicleEditor');

/** Routes owned by the vehicle feature. Paths are relative to "/". */
export const vehicleRoutes: RouteObject[] = [
  { path: 'camper', element: <VehicleList /> },
  { path: 'camper/:id', element: <VehicleEditor /> },
];
