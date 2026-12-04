import type { RouteObject } from 'react-router-dom';
import './trips.css';
import { TripsList } from './TripsList';
import { TripEditor } from './TripEditor';
import { TripDetail } from './TripDetail';
import { MomentScreen } from './MomentScreen';

/** Routes owned by the trips feature. Paths are relative to "/". */
export const tripRoutes: RouteObject[] = [
  { index: true, element: <TripsList /> },
  { path: 'trips/nieuw', element: <TripEditor key="new" /> },
  { path: 'trips/:id', element: <TripDetail /> },
  { path: 'trips/:id/bewerken', element: <TripEditor key="edit" /> },
  { path: 'trips/:id/:momentKey', element: <MomentScreen /> },
];
