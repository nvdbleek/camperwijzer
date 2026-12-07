/**
 * "Onderweg letten op": tunnels, mountain passes and low-emission zones at the stops or possibly on the route
 * (src/engine/restrictions.ts, data in src/data/restrictions.json), each with its official source.
 */
import { Icon } from '../../ui';
import type { Trip } from '../../model/types';
import { LEG_BUFFER_KM, type RestrictionMatch } from '../../engine';
import { useT, type Key } from '../../i18n';
import { fmtIsoDate } from '../../i18n/format';

const EXCEEDED: Record<RestrictionMatch['exceeded'][number], Key> = {
  height: 'restrict.tooHigh', width: 'restrict.tooWide', length: 'restrict.tooLong', mass: 'restrict.tooHeavy',
};
const KIND_ICON = { tunnel: 'map', pass: 'trips', zone: 'globe' } as const;

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

export function RestrictionsCard({ trip, matches }: { trip: Trip; matches: RestrictionMatch[] }) {
  const t = useT();
  if (!matches.length) return null;
  const where = (m: RestrictionMatch) => {
    if (m.where === 'stop') return t('restrict.atStop', { stop: trip.stops.find(s => s.id === m.stopId)?.name ?? '' });
    return m.where === 'route' ? t('restrict.onRoute') : t('restrict.inCountry');
  };
  return (
    <section className="form-card restrict-card" aria-label={t('restrict.aria')}>
      <div className="restrict-head"><Icon name="alert" size={20} /><b>{t('restrict.title')}</b></div>
      <ul className="restrict-list">
        {matches.map(m => {
          const r = m.restriction;
          return (
            <li key={r.id} className="restrict-item">
              <div className="restrict-name">
                <Icon name={KIND_ICON[r.kind]} size={18} /><b>{r.name}</b>
              </div>
              <div className="restrict-tags">
                <span className={`restrict-tag${m.where === 'stop' ? ' at-stop' : ''}`}>{where(m)}</span>
                {m.closed && <span className="restrict-tag warn">{t('restrict.closed')}</span>}
                {m.exceeded.map(e => <span key={e} className="restrict-tag warn">{t(EXCEEDED[e])}</span>)}
              </div>
              <p className="restrict-detail">{r.detail}</p>
              <p className="restrict-src muted">
                {r.sources.map((s, i) => (
                  <span key={s.url}>
                    {i > 0 && ' · '}
                    <a href={s.url} target="_blank" rel="noopener noreferrer">{host(s.url)}</a>
                    {' '}({t('restrict.checked', { date: fmtIsoDate(s.checked) })})
                  </span>
                ))}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="restrict-note muted">{t('restrict.disclaimer', { km: LEG_BUFFER_KM })}</p>
    </section>
  );
}
