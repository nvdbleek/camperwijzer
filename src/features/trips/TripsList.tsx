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
import { useT, type Key } from '../../i18n';
import { rich } from '../../i18n/rich';

const SECTIONS: { id: TripBucket; title: Key }[] = [
  { id: 'nu', title: 'trips.now' }, { id: 'gepland', title: 'trips.planned' }, { id: 'voorbij', title: 'trips.past' },
];

export function TripsList() {
  const { groupId, me } = useSession();
  const nav = useNavigate();
  const t = useT();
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
      <AppBar title={t('nav.trips')} />
      <Page>
        {active && <BreakdownCard vehicle={activeVehicle} tripName={active.name} docs={!!me && me.role !== 'kind'} />}
        <MaintenanceNote vehicles={vehicles.data} />
        <TripsFamilyNudge />
        {trips.error && <Note kind="bad">{t('trips.loadFailed', { error: trips.error })}</Note>}
        {trips.loading && !trips.data.length && <Empty>{t('common.loading')}</Empty>}
        {!trips.loading && !trips.data.length && !trips.error && (
          <Empty>{rich(t('trips.empty'))}</Empty>
        )}
        {SECTIONS.map(s => groups[s.id].length > 0 && (
          <section key={s.id}>
            <SectionHeader aside={String(groups[s.id].length)}>{t(s.title)}</SectionHeader>
            {groups[s.id].map(x => <TripCard key={x.id} t={x} now={s.id === 'nu'} />)}
          </section>
        ))}
        <div style={{ height: 72 }} />
      </Page>
      <button className="fab" onClick={() => nav('/trips/nieuw')}><Icon name="plus" />{t('trips.new')}</button>
    </>
  );
}

function TripCard({ t, now }: { t: Trip; now: boolean }) {
  const tr = useT();
  const dates = isValidLocal(t.depart) ? `${fmtLocalDate(t.depart)} – ${fmtLocalDate(t.returnHome)} ${t.depart.slice(0, 4)}` : tr('trips.noDate');
  return (
    <Link to={`/trips/${t.id}`} className={`card trip-card ${now ? 'now' : ''}`}>
      <span className={`ic ${t.season}`}><Icon name={t.ski ? 'ski' : t.season === 'winter' ? 'snow' : t.season === 'zomer' ? 'sun' : 'van'} /></span>
      <span className="body">
        <div className="t">{t.name || tr('trips.unnamed')}</div>
        <div className="s">{dates}{now ? ` · ${phaseLabel(t)}` : ''}</div>
        <RouteChips countries={t.countries} />
      </span>
    </Link>
  );
}
