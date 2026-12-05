/** Maintenance hints outside the vehicle screen (DESIGN §4): a one-line note on the trips list and before a trip. */
import { Link } from 'react-router-dom';
import { Note } from '../../ui';
import type { Trip, Vehicle } from '../../model/types';
import { dueBeforeReturn, isoDate, needsAttention, tripDueText } from '../../model/maintenance';

/** One line on the trips list: overdue or soon-due items of all vehicles, linking to the vehicle. */
export function MaintenanceNote({ vehicles, today = isoDate(new Date()) }: { vehicles: Vehicle[]; today?: string }) {
  const due = vehicles.flatMap(v => needsAttention(v.maintenance ?? [], today).map(x => ({ ...x, vehicleId: v.id })));
  if (!due.length) return null;
  due.sort((a, b) => a.info.days! - b.info.days!);
  const late = due.some(x => x.info.state === 'verlopen');
  const ids = new Set(due.map(x => x.vehicleId));
  const to = ids.size === 1 ? `/camper/${due[0]!.vehicleId}` : '/camper';
  const text = due.map(x => `${x.item.label} ${x.info.state === 'verlopen' ? 'te laat' : x.info.state === 'vandaag' ? 'vandaag' : `over ${x.info.days} d`}`).join(' · ');
  return (
    <Link to={to} style={{ textDecoration: 'none', color: 'inherit', display: 'block' }} aria-label={`Onderhoud: ${text}`}>
      <Note kind={late ? 'bad' : 'warn'}>
        <span style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><b>Onderhoud:</b> {text} ›</span>
      </Note>
    </Link>
  );
}

/** Before departure: items that expire before the trip is back ("Gaskeuring verloopt tijdens de reis"). */
export function TripMaintenanceNote({ trip, vehicle, today = isoDate(new Date()) }: { trip: Trip; vehicle: Vehicle | null; today?: string }) {
  if (!vehicle || (trip.phase?.kind && trip.phase.kind !== 'voorbereiding')) return null;
  const due = dueBeforeReturn(vehicle.maintenance ?? [], today, trip.depart.slice(0, 10), trip.returnHome.slice(0, 10));
  if (!due.length) return null;
  return (
    <Note kind={due.some(x => x.when !== 'tijdens-reis') ? 'bad' : 'warn'}>
      {due.map(tripDueText).join('. ')}. <Link to={`/camper/${vehicle.id}`}>Naar onderhoud</Link>
    </Note>
  );
}
