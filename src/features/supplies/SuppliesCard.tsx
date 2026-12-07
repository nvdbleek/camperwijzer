/** Small card on the trip screen while under way: shortcuts to "Voorzieningen in de buurt" per stop. */
import { Link } from 'react-router-dom';
import { Icon, haptic } from '../../ui';
import { useT } from '../../i18n';
import type { Trip } from '../../model/types';

/** Link to the supplies screen; a stop in the link starts the search around that stop. */
export function suppliesLink(tripId: string, opts: { stopId?: string; cat?: string } = {}): string {
  const q = new URLSearchParams({ trip: tripId });
  if (opts.stopId) q.set('stop', opts.stopId);
  if (opts.cat) q.set('cat', opts.cat);
  return `/voorzieningen?${q.toString()}`;
}

export function SuppliesCard({ trip }: { trip: Trip }) {
  const t = useT();
  const stops = trip.stops.filter(s => s.location);
  const current = trip.phase?.kind === 'op-stop' ? trip.phase.stopId : null;
  // Current stop first, then the route order.
  const ordered = current ? [...stops.filter(s => s.id === current), ...stops.filter(s => s.id !== current)] : stops;
  return (
    <section className="form-card" aria-label={t('supplies.title')}>
      <Link to={suppliesLink(trip.id)} className="row" style={{ alignItems: 'center', gap: 8, textDecoration: 'none', color: 'inherit' }} onClick={() => haptic()}>
        <Icon name="map" size={20} /><b style={{ flex: 1 }}>{t('supplies.title')}</b><span aria-hidden="true">›</span>
      </Link>
      <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>{t('supplies.cardHint')}</p>
      {ordered.length > 0 && (
        <div className="chips" style={{ marginTop: 8 }}>
          {ordered.map(s => (
            <Link key={s.id} className="s-chip" to={suppliesLink(trip.id, { stopId: s.id })} aria-label={t('supplies.nearStop', { name: s.name })}>
              <Icon name="pin" size={14} />{s.name}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
