import type { RouteObject } from 'react-router-dom';
import { AppBar, Page, Empty } from '../../ui';

/** Routes owned by the guide feature. Paths are relative to "/". */
export const guideRoutes: RouteObject[] = [
  { path: 'gids', element: <><AppBar title="Handleiding" /><Page><Empty>Nog in aanbouw.</Empty></Page></> },
];
