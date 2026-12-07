import type { RouteObject } from 'react-router-dom';
import { lazyScreen } from '../../ui/lazy';

const DocumentsScreen = lazyScreen(() => import('./screens'), 'DocumentsScreen');
const DocumentEditor = lazyScreen(() => import('./screens'), 'DocumentEditor');
const DocumentView = lazyScreen(() => import('./screens'), 'DocumentView');

/** Routes owned by the documents feature ("Documenten bij de hand"). Paths are relative to "/". */
export const documentRoutes: RouteObject[] = [
  { path: 'documenten', element: <DocumentsScreen /> },
  { path: 'documenten/nieuw', element: <DocumentEditor key="new" /> },
  { path: 'documenten/:id', element: <DocumentView /> },
  { path: 'documenten/:id/bewerken', element: <DocumentEditor key="edit" /> },
];
