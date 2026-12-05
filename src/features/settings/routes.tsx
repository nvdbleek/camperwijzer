import type { RouteObject } from 'react-router-dom';
import { lazyScreen } from '../../ui/lazy';

const MeerPage = lazyScreen(() => import('./MeerPage'), 'MeerPage');
const MeldingenPage = lazyScreen(() => import('./MeldingenPage'), 'MeldingenPage');

export { PushSettingsSlot } from './PushSettingsSlot';

/** Routes owned by the settings feature. Paths are relative to "/". */
export const settingsRoutes: RouteObject[] = [
  { path: 'meer', element: <MeerPage /> },
  { path: 'meer/meldingen', element: <MeldingenPage /> },
];
