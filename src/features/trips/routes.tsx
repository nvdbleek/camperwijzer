import type { RouteObject } from 'react-router-dom';
import { AppBar, Page, Empty } from '../../ui';

/** Routes owned by the trips feature. Paths are relative to "/". */
export const tripRoutes: RouteObject[] = [
  { index: true, element: <><AppBar title="Trips" /><Page><Empty>Nog in aanbouw.</Empty></Page></> },
];
