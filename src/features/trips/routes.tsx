import type { RouteObject } from 'react-router-dom';
import './trips.css';
import { lazyScreen } from '../../ui/lazy';
import { TripsList } from './TripsList';

// The start screen (TripsList) stays in the main bundle; the other trip screens load on demand.
const TripEditor = lazyScreen(() => import('./TripEditor'), 'TripEditor');
const TripDetail = lazyScreen(() => import('./TripDetail'), 'TripDetail');
const MomentScreen = lazyScreen(() => import('./MomentScreen'), 'MomentScreen');
const ShoppingScreen = lazyScreen(() => import('./ShoppingScreen'), 'ShoppingScreen');
const CopyTripScreen = lazyScreen(() => import('./CopyTripScreen'), 'CopyTripScreen');
const LoadScreen = lazyScreen(() => import('./LoadScreen'), 'LoadScreen');

/** Routes owned by the trips feature. Paths are relative to "/". */
export const tripRoutes: RouteObject[] = [
  { index: true, element: <TripsList /> },
  { path: 'trips/nieuw', element: <TripEditor key="new" /> },
  { path: 'trips/:id', element: <TripDetail /> },
  { path: 'trips/:id/bewerken', element: <TripEditor key="edit" /> },
  { path: 'trips/:id/boodschappen', element: <ShoppingScreen /> },
  { path: 'trips/:id/kopieren', element: <CopyTripScreen /> },
  { path: 'trips/:id/gewicht', element: <LoadScreen /> },
  { path: 'trips/:id/:momentKey', element: <MomentScreen /> },
];
