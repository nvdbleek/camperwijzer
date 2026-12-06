import { Link, useNavigate } from 'react-router-dom';
import { useSession } from '../../app/session';
import { AppBar, Empty, Icon, Note, Page, SectionHeader } from '../../ui';
import type { Trip } from '../../model/types';
import { isValidLocal } from '../../engine';
import { useTrips, useVehicles } from './data';
import { MaintenanceNote } from './maintenance';
import { TripsFamilyNudge } from '../group/onboarding/FamilyNudge';
import { RouteChips } from './components';
import { bucketOf, fmtLocalDate, isUnderway, phaseLabel, type TripBucket } from './tripUtils';
import { BreakdownCard } from './BreakdownCard';

const SECTIONS: { id: TripBucket; title: string }[] = [
  { id: 'nu', title: 'Nu' }, { id: 'gepland', title: 'Gepland' }, { id: 'voorbij', title: 'Voorbij' },
];

export function TripsList() {
  const { groupId } = useSession();
  const nav = useNavigate();
  const trips = useTrips(groupId);
  const vehicles = useVehicles(groupId);
  const now = Date.now();
  const groups: Record<TripBucket, Trip[]> = { nu: [], gepland: [], voorbij: [] };
  for (const t of trips.data) groups[bucketOf(t, now)].push(t);
  groups.nu.sort((a, b) => a.depart.localeCompare(b.depart));
  groups.gepland.sort((a, b) => a.depart.localeCompare(b.depart));
  groups.voorbij.sort((a, b) => b.depart.localeCompare(a.depart));
  // The trip under way (earliest departure first) gets the "Pech onderweg?" card on top.
  const active = groups.nu.find(t => isUnderway(t, now));
  const activeVehicle = active ? vehicles.data.find(v => v.id === active.vehicleId) ?? null : null;

  return (
    <>
      <AppBar title="Trips" />
      <Page>
        {active && <BreakdownCard vehicle={activeVehicle} tripName={active.name} />}
        <MaintenanceNote vehicles={vehicles.data} />
        <TripsFamilyNudge />
        {trips.error && <Note kind="bad">Trips laden lukt niet ({trips.error}).</Note>}
        {trips.loading && !trips.data.length && <Empty>Laden…</Empty>}
        {!trips.loading && !trips.data.length && !trips.error && (
          <Empty>Nog geen trips.<br />Tik op <b>Nieuwe trip</b> om te beginnen.</Empty>
        )}
        {SECTIONS.map(s => groups[s.id].length > 0 && (
          <section key={s.id}>
            <SectionHeader aside={String(groups[s.id].length)}>{s.title}</SectionHeader>
            {groups[s.id].map(t => <TripCard key={t.id} t={t} now={s.id === 'nu'} />)}
          </section>
        ))}
        <div style={{ height: 72 }} />
      </Page>
      <button className="fab" onClick={() => nav('/trips/nieuw')}><Icon name="plus" />Nieuwe trip</button>
    </>
  );
}

function TripCard({ t, now }: { t: Trip; now: boolean }) {
  const dates = isValidLocal(t.depart) ? `${fmtLocalDate(t.depart)} – ${fmtLocalDate(t.returnHome)} ${t.depart.slice(0, 4)}` : 'Geen datum';
  return (
    <Link to={`/trips/${t.id}`} className={`card trip-card ${now ? 'now' : ''}`}>
      <span className={`ic ${t.season}`}><Icon name={t.ski ? 'ski' : t.season === 'winter' ? 'snow' : t.season === 'zomer' ? 'sun' : 'van'} /></span>
      <span className="body">
        <div className="t">{t.name || 'Naamloze trip'}</div>
        <div className="s">{dates}{now ? ` · ${phaseLabel(t)}` : ''}</div>
        <RouteChips countries={t.countries} />
      </span>
    </Link>
  );
}
