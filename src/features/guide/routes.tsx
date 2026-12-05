import type { RouteObject } from 'react-router-dom';
import { lazyScreen } from '../../ui/lazy';

// Screens (and the large topics.json) load on first visit, not with the start screen.
const GuideList = lazyScreen(() => import('./screens'), 'GuideList');
const TopicDetail = lazyScreen(() => import('./screens'), 'TopicDetail');

/** Routes owned by the guide feature. Paths are relative to "/". */
export const guideRoutes: RouteObject[] = [
  { path: 'gids', element: <GuideList /> },
  { path: 'gids/:id', element: <TopicDetail /> },
];
