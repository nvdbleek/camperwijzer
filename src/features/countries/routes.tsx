import type { RouteObject } from 'react-router-dom';
import { lazyScreen } from '../../ui/lazy';

// Screens (and countries.json) load on first visit, not with the start screen.
const CountryList = lazyScreen(() => import('./screens'), 'CountryList');
const CountryDetail = lazyScreen(() => import('./screens'), 'CountryDetail');

/** Routes owned by the countries feature. Paths are relative to "/". */
export const countryRoutes: RouteObject[] = [
  { path: 'landen', element: <CountryList /> },
  { path: 'landen/:code', element: <CountryDetail /> },
];
