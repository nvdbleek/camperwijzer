import type { RouteObject } from 'react-router-dom';
import { VehicleList } from './VehicleList';
import { VehicleEditor } from './VehicleEditor';

/** Routes owned by the vehicle feature. Paths are relative to "/". */
export const vehicleRoutes: RouteObject[] = [
  { path: 'camper', element: <VehicleList /> },
  { path: 'camper/:id', element: <VehicleEditor /> },
];
