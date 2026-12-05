/** Gas card on the trip page: estimated days left per bottle, the gas grid, and the swap/refill buttons. */
import { useEffect, useMemo, useState } from 'react';
import { useSession } from '../../app/session';
import { Icon, Sheet, haptic } from '../../ui';
import type { Trip, TripGas, Vehicle } from '../../model/types';
import {
  daysUntil, electricW, estimateGas, gasAfterRefill, gasAfterSwap, gasState, GAS, type DailyTemps, type GasEstimate,
} from '../../engine';
import { setGas } from './data';
import { Counter } from './components';
import { fmtWhen } from './tripUtils';

const kg = (x: number) => x.toLocaleString('nl-NL', { maximumFractionDigits: 1 });
const days = (d: number) => {
  const r = d < 10 ? Math.round(d * 2) / 2 : Math.round(d);
  return `${r.toLocaleString('nl-NL')} ${r === 1 ? 'dag' : 'dagen'}`;
};
const LEVELS = [{ v: 1, l: 'Vol' }, { v: 0.75, l: '¾' }, { v: 0.5, l: '½' }, { v: 0.25, l: '¼' }];

export function GasCard({ g, trip, vehicle, tz, temps }: {
  g: string; trip: Trip; vehicle: Vehicle | null; tz: string;
  /** Optional per-day min/max °C (weather); without it the season defaults are used. */
  temps?: DailyTemps;
}) {
  const { me } = useSession();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5 * 60_000); return () => clearInterval(t); }, []);
  const est = useMemo(() => estimateGas({ trip, vehicle, now, timezone: tz, temps }), [trip, vehicle, now, tz, temps]);
  const [adjust, setAdjust] = useState(false);

  if (!est || !vehicle || trip.phase?.kind === 'thuis') return null;
  const canEdit = me?.role !== 'kind';
  const save = (gas: TripGas) => { haptic(20); setGas(g, trip.id, gas).catch(e => alert(`Opslaan mislukt: ${e.message}`)); };
  const material = vehicle.equipment.gasBottles.material === 'alu' ? 'aluminium' : vehicle.equipment.gasBottles.material;
  const stop = trip.stops.find(s => s.id === est.stopId);

  return (
    <section className="form-card" aria-label="Gas">
      <div className="row" style={{ alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <Icon name="flame" size={20} /><b>Gas</b>
        <span className="muted">{est.bottles}× {kg(est.bottleKg)} kg {material}</span>
      </div>

      {est.onGrid && (
        <p style={{ margin: '0 0 8px', fontWeight: 500 }}><Icon name="plug" size={18} /> Gasnet: flessen worden niet gebruikt{stop ? ` (${stop.name})` : ''}.</p>
      )}

      <CurrentBottle est={est} now={now} tz={tz} />
      <p style={{ margin: '0 0 8px' }}>
        <b>Totaal:</b> {est.bottlesFull} volle reservefles{est.bottlesFull === 1 ? '' : 'sen'} · nog ≈ {kg(est.totalLeftKg)} kg
        <br /><span className="muted">{est.totalEmptyAt !== null
          ? `≈ ${days(daysUntil(est.totalEmptyAt, now)!)}: alles leeg rond ${fmtWhen(est.totalEmptyAt, tz)}`
          : 'Genoeg tot het einde van de trip.'}</span>
      </p>
      <p className="muted" style={{ margin: '0 0 8px' }}>
        {est.where === 'thuis'
          ? `Nodig voor de trip: ≈ ${kg(est.needKg)} kg.`
          : `Verbruik nu: ≈ ${kg(est.kgPerDayNow)} kg/dag (${modeLabel(est, stop, vehicle)}).`}
      </p>

      {canEdit && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="btn tonal" onClick={() => save(gasAfterSwap(trip.gas, vehicle, Date.now()))}><Icon name="swap" size={18} />Fles gewisseld</button>
          <button type="button" className="btn tonal" disabled={est.bottles > 1 && est.bottlesFull >= est.bottles - 1}
            onClick={() => save(gasAfterRefill(trip.gas, vehicle, Date.now()))}><Icon name="plus" size={18} />Fles bijgevuld/omgeruild</button>
          <button type="button" className="btn text" onClick={() => setAdjust(true)}>Aanpassen</button>
        </div>
      )}

      <details className="sub" style={{ marginTop: 8 }}>
        <summary>Hoe schatten we dit?</summary>
        <p className="muted">
          Een schatting, geen meting. Per uur rekenen we met de buitentemperatuur ({est.tempSource === 'seizoen' ? 'seizoensgemiddelde' : est.tempSource === 'weer' ? 'weersverwachting' : 'weersverwachting en seizoensgemiddelde'};
          in de Alpen in de winter −5 tot +3 °C). Op gas alleen kost verwarmen ≈ 1–1,5 kg per dag bij zacht weer, 2–3 kg rond 0 °C en 3–4,5 kg bij −10 °C.
          Elektrisch stoken (Combi E, {GAS.DEFAULT_ELECTRIC_W.join('/')} W naargelang de ampère) vangt een groot deel op; gas vult alleen aan wat de stroom niet haalt.
          Koken en warm water ≈ 0,1–0,2 kg per dag; de koelkast gebruikt alleen gas op een plek zonder stroom.
          Aangesloten op het gasnet van de camping: de flessen worden daar niet gebruikt.
          De stookwijze per stop en het gasnet stel je in bij de stop (Trip bewerken › Campinggegevens).
          Tik <i>Fles gewisseld</i> als je overschakelt, dan begint de teller opnieuw.
        </p>
      </details>

      {adjust && <AdjustSheet trip={trip} vehicle={vehicle} tz={tz} onClose={() => setAdjust(false)} onSave={gas => { save(gas); setAdjust(false); }} />}
    </section>
  );
}

function CurrentBottle({ est, now, tz }: { est: GasEstimate; now: number; tz: string }) {
  if (est.currentEmpty) {
    return (
      <p style={{ margin: '0 0 8px' }}>
        <b>Fles in gebruik:</b> waarschijnlijk leeg{est.currentEmptyAt !== null ? ` sinds ${fmtWhen(est.currentEmptyAt, tz)}` : ''}.
        <br /><span className="muted">De DuoControl schakelt over op de reservefles. Gewisseld? Tik op <i>Fles gewisseld</i>.</span>
      </p>
    );
  }
  const d = daysUntil(est.currentEmptyAt, now);
  const atRate = est.kgPerDayNow > 0 ? est.currentLeftKg / est.kgPerDayNow : null;
  return (
    <p style={{ margin: '0 0 8px' }}>
      <b>Fles in gebruik:</b> nog ≈ {kg(est.currentLeftKg)} kg
      <br /><span className="muted">{d !== null
        ? `≈ ${days(d)}: leeg rond ${fmtWhen(est.currentEmptyAt!, tz)}`
        : `Gaat tot het einde van de trip mee${atRate !== null ? ` (≈ ${days(atRate)} bij het huidige verbruik)` : ''}.`}</span>
    </p>
  );
}

function modeLabel(est: GasEstimate, stop: Trip['stops'][number] | undefined, vehicle: Vehicle): string {
  if (est.where === 'onderweg') return 'onderweg';
  if (est.onGrid) return 'gasnet';
  switch (est.mode) {
    case 'gas-elektrisch': return `gas + elektrisch ${stop ? electricW(stop, vehicle) : ''} W`.replace('  ', ' ');
    case 'elektrisch': return 'elektrisch stoken';
    default: return 'stoken op gas';
  }
}

function AdjustSheet({ trip, vehicle, tz, onClose, onSave }: {
  trip: Trip; vehicle: Vehicle; tz: string; onClose(): void; onSave(g: TripGas): void;
}) {
  const st = gasState(trip, vehicle, tz)!;
  const [full, setFull] = useState(st.bottlesFull);
  const [level, setLevel] = useState(1);
  return (
    <Sheet open onClose={onClose}>
      <h3>Gasflessen nu</h3>
      <p className="muted" style={{ marginTop: -6 }}>Zet hoe het er nu voor staat; de schatting rekent vanaf nu verder.</p>
      <Counter label="Volle reserveflessen" value={full} min={0} max={Math.max(0, st.bottles - 1)} onChange={setFull} />
      <div className="field">
        <span className="l">Fles in gebruik</span>
        <div className="chips">
          {LEVELS.map(x => <button type="button" key={x.v} className="chip" aria-pressed={level === x.v} onClick={() => setLevel(x.v)}>{x.l}</button>)}
        </div>
      </div>
      <div className="sheet-actions">
        <button className="btn" onClick={onClose}>Annuleren</button>
        <button className="btn filled" onClick={() => onSave({ ...trip.gas, bottlesFull: full, inUseSince: Date.now(), startLevel: level })}>Opslaan</button>
      </div>
    </Sheet>
  );
}
