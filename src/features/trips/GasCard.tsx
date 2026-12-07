/** Gas card on the trip page: estimated days left per bottle, the gas grid, and the swap/refill buttons. */
import { useEffect, useMemo, useState } from 'react';
import { useSession } from '../../app/session';
import { Icon, Sheet, haptic } from '../../ui';
import type { Trip, TripGas, Vehicle } from '../../model/types';
import {
  daysUntil, electricW, estimateGas, gasAfterRefill, gasAfterSwap, gasReminderDue, gasState, GAS, type DailyTemps, type GasEstimate,
} from '../../engine';
import { setGas } from './data';
import { Counter } from './components';
import { fmtWhen } from './tripUtils';
import { getLocale, t as tr, useT } from '../../i18n';
import { rich } from '../../i18n/rich';
import { Link } from 'react-router-dom';
import { suppliesLink } from '../supplies/SuppliesCard';
import { background } from '../../lib/sync';

const kg = (x: number) => x.toLocaleString(getLocale(), { maximumFractionDigits: 1 });
const days = (d: number) => {
  const r = d < 10 ? Math.round(d * 2) / 2 : Math.round(d);
  return tr('gas.days', { count: r, n: r.toLocaleString(getLocale()) });
};
const LEVELS = [{ v: 1, l: '' }, { v: 0.75, l: '¾' }, { v: 0.5, l: '½' }, { v: 0.25, l: '¼' }];

export function GasCard({ g, trip, vehicle, tz, temps }: {
  g: string; trip: Trip; vehicle: Vehicle | null; tz: string;
  /** Optional per-day min/max °C (weather); without it the season defaults are used. */
  temps?: DailyTemps;
}) {
  const { me } = useSession();
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5 * 60_000); return () => clearInterval(t); }, []);
  const est = useMemo(() => estimateGas({ trip, vehicle, now, timezone: tz, temps }), [trip, vehicle, now, tz, temps]);
  const [adjust, setAdjust] = useState(false);

  if (!est || !vehicle || trip.phase?.kind === 'thuis') return null;
  const canEdit = me?.role !== 'kind';
  const save = (gas: TripGas) => { haptic(20); background(setGas(g, trip.id, gas), e => alert(t('common.saveFailed', { msg: e.message }))); };
  const m = vehicle.equipment.gasBottles.material;
  const material = m === 'alu' ? t('gas.aluLower') : m === 'staal' ? t('gas.steelLower') : m === 'composiet' ? t('gas.compositeLower') : m;
  const stop = trip.stops.find(s => s.id === est.stopId);

  return (
    <section className="form-card" aria-label={t('gas.title')}>
      <div className="row" style={{ alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <Icon name="flame" size={20} /><b>{t('gas.title')}</b>
        <span className="muted">{est.bottles}× {kg(est.bottleKg)} kg {material}</span>
      </div>

      {est.onGrid && (
        <p style={{ margin: '0 0 8px', fontWeight: 500 }}><Icon name="plug" size={18} /> {stop ? t('gas.gridAt', { name: stop.name }) : t('gas.grid')}</p>
      )}

      <CurrentBottle est={est} now={now} tz={tz} />
      {gasReminderDue(est, now) && (
        <p style={{ margin: '0 0 8px' }}>
          <Link className="btn tonal" style={{ textDecoration: 'none' }}
            to={suppliesLink(trip.id, { cat: 'lpg', stopId: stop?.location ? stop.id : undefined })}>
            <Icon name="flame" size={18} />{t('supplies.lpgNearby')}
          </Link>
        </p>
      )}
      <p style={{ margin: '0 0 8px' }}>
        {rich(t('gas.total', { count: est.bottlesFull, kg: kg(est.totalLeftKg) }))}
        <br /><span className="muted">{est.totalEmptyAt !== null
          ? t('gas.allEmpty', { days: days(daysUntil(est.totalEmptyAt, now)!), when: fmtWhen(est.totalEmptyAt, tz) })
          : t('gas.enough')}</span>
      </p>
      <p className="muted" style={{ margin: '0 0 8px' }}>
        {est.where === 'thuis'
          ? t('gas.need', { kg: kg(est.needKg) })
          : t('gas.useNow', { kg: kg(est.kgPerDayNow), mode: modeLabel(est, stop, vehicle) })}
      </p>

      {canEdit && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="btn tonal" onClick={() => save(gasAfterSwap(trip.gas, vehicle, Date.now()))}><Icon name="swap" size={18} />{t('gas.swapped')}</button>
          <button type="button" className="btn tonal" disabled={est.bottles > 1 && est.bottlesFull >= est.bottles - 1}
            onClick={() => save(gasAfterRefill(trip.gas, vehicle, Date.now()))}><Icon name="plus" size={18} />{t('gas.refilled')}</button>
          <button type="button" className="btn text" onClick={() => setAdjust(true)}>{t('gas.adjust')}</button>
        </div>
      )}

      <details className="sub" style={{ marginTop: 8 }}>
        <summary>{t('gas.howTitle')}</summary>
        <p className="muted">
          {rich(t('gas.how', {
            source: est.tempSource === 'seizoen' ? t('gas.srcSeason') : est.tempSource === 'weer' ? t('gas.srcWeather') : t('gas.srcBoth'),
            steps: GAS.DEFAULT_ELECTRIC_W.join('/'),
          }))}
        </p>
      </details>

      {adjust && <AdjustSheet trip={trip} vehicle={vehicle} tz={tz} onClose={() => setAdjust(false)} onSave={gas => { save(gas); setAdjust(false); }} />}
    </section>
  );
}

function CurrentBottle({ est, now, tz }: { est: GasEstimate; now: number; tz: string }) {
  const t = useT();
  if (est.currentEmpty) {
    return (
      <p style={{ margin: '0 0 8px' }}>
        {rich(est.currentEmptyAt !== null ? t('gas.inUseEmptySince', { when: fmtWhen(est.currentEmptyAt, tz) }) : t('gas.inUseEmpty'))}
        <br /><span className="muted">{rich(t('gas.duoControl'))}</span>
      </p>
    );
  }
  const d = daysUntil(est.currentEmptyAt, now);
  const atRate = est.kgPerDayNow > 0 ? est.currentLeftKg / est.kgPerDayNow : null;
  return (
    <p style={{ margin: '0 0 8px' }}>
      {rich(t('gas.inUseLeft', { kg: kg(est.currentLeftKg) }))}
      <br /><span className="muted">{d !== null
        ? t('gas.emptyAround', { days: days(d), when: fmtWhen(est.currentEmptyAt!, tz) })
        : atRate !== null ? t('gas.lastsRate', { days: days(atRate) }) : t('gas.lasts')}</span>
    </p>
  );
}

function modeLabel(est: GasEstimate, stop: Trip['stops'][number] | undefined, vehicle: Vehicle): string {
  if (est.where === 'onderweg') return tr('gas.modeDriving');
  if (est.onGrid) return tr('gas.modeGrid');
  switch (est.mode) {
    case 'gas-elektrisch': return stop ? tr('gas.modeMixW', { w: electricW(stop, vehicle) }) : tr('gas.modeMix');
    case 'elektrisch': return tr('gas.modeElectric');
    default: return tr('gas.modeGas');
  }
}

function AdjustSheet({ trip, vehicle, tz, onClose, onSave }: {
  trip: Trip; vehicle: Vehicle; tz: string; onClose(): void; onSave(g: TripGas): void;
}) {
  const st = gasState(trip, vehicle, tz)!;
  const t = useT();
  const [full, setFull] = useState(st.bottlesFull);
  const [level, setLevel] = useState(1);
  return (
    <Sheet open onClose={onClose}>
      <h3>{t('gas.adjustTitle')}</h3>
      <p className="muted" style={{ marginTop: -6 }}>{t('gas.adjustHint')}</p>
      <Counter label={t('gas.fullSpares')} value={full} min={0} max={Math.max(0, st.bottles - 1)} onChange={setFull} />
      <div className="field">
        <span className="l">{t('gas.inUse')}</span>
        <div className="chips">
          {LEVELS.map(x => <button type="button" key={x.v} className="chip" aria-pressed={level === x.v} onClick={() => setLevel(x.v)}>{x.l || t('gas.full')}</button>)}
        </div>
      </div>
      <div className="sheet-actions">
        <button className="btn" onClick={onClose}>{t('common.cancel')}</button>
        <button className="btn filled" onClick={() => onSave({ ...trip.gas, bottlesFull: full, inUseSince: Date.now(), startLevel: level })}>{t('common.save')}</button>
      </div>
    </Sheet>
  );
}
