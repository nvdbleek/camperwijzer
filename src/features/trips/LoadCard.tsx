/** Weight card on the trip page and the weight note before departure (calculator: LoadScreen). */
import { Link } from 'react-router-dom';
import { Icon, Note } from '../../ui';
import type { Trip, Vehicle } from '../../model/types';
import { computeLoad, type LoadResult } from '../../engine/load';
import { getLocale, t as tr, useT } from '../../i18n';
import { useLoadPlan } from './data';

export const fmtKg = (x: number) => Math.round(x).toLocaleString(getLocale());

/** "3.420 / 3.500 kg · 80 kg te zwaar" or "… · 80 kg over" (left). */
export function loadSummary(r: LoadResult): string {
  if (r.totalKg === null || r.leftKg === null) return tr('load.cardUnknown');
  const head = tr('load.ofMax', { total: fmtKg(r.totalKg), max: fmtKg(r.maxKg) });
  const tail = r.leftKg < 0 ? tr('load.over', { kg: fmtKg(-r.leftKg) }) : tr('load.left', { kg: fmtKg(r.leftKg) });
  return `${head} · ${tail}`;
}

export function LoadCard({ g, trip, vehicle }: { g: string; trip: Trip; vehicle: Vehicle | null }) {
  const t = useT();
  const plan = useLoadPlan(g, trip.id).data;
  if (!vehicle) return null;
  const r = computeLoad(trip, vehicle, plan);
  const pill = r.status === 'te-zwaar' ? t('load.status.over') : r.status === 'krap' ? t('load.status.tight')
    : r.status === 'ok' ? t('load.status.ok') : null;
  const extra = r.rack.status === 'te-zwaar' ? ` · ${t('load.rackOverShort')}` : '';
  return (
    <Link to={`/trips/${trip.id}/gewicht`} className="card shop-card">
      <Icon name="scale" />
      <span className="grow">
        <div className="t">{t('load.cardTitle')}{plan ? '' : ` · ${t('load.estimate')}`}</div>
        <div className="s">{loadSummary(r)}{extra}</div>
      </span>
      {pill && <span className={`progress-pill load-${r.status}`}>{pill}</span>}
    </Link>
  );
}

/** Before departure (packing/leaving moments): a note when the plan is tight/over or the carrier is overloaded. */
export function LoadNote({ g, trip, vehicle }: { g: string; trip: Trip; vehicle: Vehicle | null }) {
  const t = useT();
  const plan = useLoadPlan(g, trip.id).data;
  if (!vehicle || (trip.phase?.kind && trip.phase.kind !== 'voorbereiding')) return null;
  const r = computeLoad(trip, vehicle, plan);
  const bad = r.status === 'te-zwaar' || r.rack.status === 'te-zwaar';
  if (!bad && r.status !== 'krap') return null;
  const parts = [r.status === 'te-zwaar' || r.status === 'krap' ? `${t('load.cardTitle')}: ${loadSummary(r)}` : '',
    r.rack.status === 'te-zwaar' ? t('load.rackOver', { kg: fmtKg(r.rack.kg), max: fmtKg(r.rack.maxKg ?? 0) }) : ''].filter(Boolean);
  return (
    <Note kind={bad ? 'bad' : 'warn'}>
      <span>{parts.join('. ')}. <Link to={`/trips/${trip.id}/gewicht`}>{t('load.open')}</Link></span>
    </Note>
  );
}
