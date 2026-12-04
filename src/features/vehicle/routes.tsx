import type { RouteObject } from 'react-router-dom';
import { AppBar, Page, Empty } from '../../ui';

/** Routes owned by the vehicle feature. Paths are relative to "/". */
export const vehicleRoutes: RouteObject[] = [
  { path: 'camper', element: <><AppBar title="Camper" /><Page><Empty>Nog in aanbouw.</Empty></Page></> },
];
