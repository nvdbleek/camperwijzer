/** Compact "Documenten" link on the trip screen: documents of this trip and its camper (adults only). */
import { Link } from 'react-router-dom';
import { Icon } from '../../ui';
import { useT } from '../../i18n';
import { docsForTrip } from '../../model/documents';
import type { Trip } from '../../model/types';
import { useDocuments, useOfflineDocs } from './hooks';
import { ExpiryBadge } from './parts';
import { useMemo } from 'react';

export function TripDocsCard({ g, trip, adult }: { g: string; trip: Trip; adult: boolean }) {
  const t = useT();
  const all = useDocuments(g, adult);
  const docs = useMemo(() => docsForTrip(all.data, trip), [all.data, trip]);
  const trips = useMemo(() => [trip], [trip]);
  // Keeps the copies of this trip's documents on the device (partial list: removes nothing).
  const offline = useOfflineDocs(g, docs, trips, all.loading || !!all.error, false);
  if (!adult) return null;
  const stored = docs.filter(d => offline.stored(d)).length;
  const worst = docs.map(d => d.expires).filter(Boolean).sort()[0];
  const sub = docs.length
    ? `${t('docs.count', { count: docs.length })}${stored ? ` · ${t('docs.offlineCount', { n: stored })}` : ''}`
    : t('docs.cardHint');
  return (
    <Link to={`/documenten?trip=${encodeURIComponent(trip.id)}`} className="card shop-card doc-card">
      <Icon name="doc" />
      <span className="grow">
        <div className="t">{t('docs.title')}</div>
        <div className="s">{sub}</div>
      </span>
      <ExpiryBadge expires={worst} />
    </Link>
  );
}
