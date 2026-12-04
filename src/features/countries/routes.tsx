import type { RouteObject } from 'react-router-dom';
import { AppBar, Page, Empty } from '../../ui';

/** Routes owned by the countries feature. Paths are relative to "/". */
export const countryRoutes: RouteObject[] = [
  { path: 'landen', element: <><AppBar title="Landen" /><Page><Empty>Nog in aanbouw.</Empty></Page></> },
];
