import type { RouteObject } from 'react-router-dom';
import { AppBar, Page, Empty } from '../../ui';

/** Routes owned by the settings feature. Paths are relative to "/". */
export const settingsRoutes: RouteObject[] = [
  { path: 'meer', element: <><AppBar title="Meer" /><Page><Empty>Nog in aanbouw.</Empty></Page></> },
];
