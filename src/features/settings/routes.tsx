import type { RouteObject } from 'react-router-dom';
import { MeerPage } from './MeerPage';
import { MeldingenPage } from './MeldingenPage';

export { PushSettingsSlot } from './PushSettingsSlot';

/** Routes owned by the settings feature. Paths are relative to "/". */
export const settingsRoutes: RouteObject[] = [
  { path: 'meer', element: <MeerPage /> },
  { path: 'meer/meldingen', element: <MeldingenPage /> },
];
