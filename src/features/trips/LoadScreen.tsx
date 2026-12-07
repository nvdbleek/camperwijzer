/**
 * "Gewicht en laadvermogen": weight calculator per trip (DESIGN §5.7). The plan is shared by the family in
 * trips/{id}/load/plan; the calculation is src/engine/load.ts.
 */
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSession } from '../../app/session';
import { AppBar, Empty, Icon, Note, Page, SectionHeader } from '../../ui';
import type { TripLoad } from '../../model/types';
import { clampLoad, computeLoad, LOAD, LOAD_PRESETS, resolveLoad, type LoadAdvice, type LoadLineId, type LoadResult } from '../../engine/load';
import { deleteLoad, saveLoad, useLoadPlan, useTrip, useVehicle } from './data';
import { List, NumberRow, Row, SaveBar, Segmented, errText, savedMsg, useSnack } from '../group/kit';
import { fmtKg, loadSummary } from './LoadCard';
import { useT, type Key } from '../../i18n';
import { rich } from '../../i18n/rich';
import { settle } from '../../lib/sync';

const FUEL = [25, 50, 75, 100];
const LINE_LABEL: Record<LoadLineId, Key> = {
  base: 'load.line.base', fitted: 'load.line.fitted', people: 'load.line.people', water: 'load.line.water', fuel: 'load.line.fuel',
  gas: 'load.line.gas', bikes: 'load.line.bikes', luggage: 'load.line.luggage', gear: 'load.line.gear', extras: 'load.line.extras',
};
const PRESET_LABEL: Record<(typeof LOAD_PRESETS)[number]['id'], Key> = {
  ski: 'load.preset.ski', chains: 'load.preset.chains', ramps: 'load.preset.ramps', awning: 'load.preset.awning', bbq: 'load.preset.bbq', kids: 'load.preset.kids',
};
const STATUS_LABEL: Record<LoadResult['status'], Key> = {
  ok: 'load.status.ok', krap: 'load.status.tight', 'te-zwaar': 'load.status.over', onbekend: 'load.status.unknown',
};
const signed = (kg: number) => `${kg > 0 ? '+' : kg < 0 ? '−' : ''}${fmtKg(Math.abs(kg))} kg`;

export function LoadScreen() {
  const { id } = useParams();
  const { groupId: g, user, me } = useSession();
  const t = useT();
  const trip = useTrip(g, id);
  const vehicle = useVehicle(g, trip.data?.vehicleId);
  const plan = useLoadPlan(g, id);
  const [draft, setDraft] = useState<TripLoad | null>(null);
  const [busy, setBusy] = useState(false);
  const [snack, show] = useSnack();

  if (!g || !id) return null;
  const back = `/trips/${id}`;
  const title = t('load.title');
  if (trip.loading || (trip.data?.vehicleId && vehicle.loading) || plan.loading) {
    return <><AppBar title={title} back={back} /><Page><Empty>{t('common.loading')}</Empty></Page></>;
  }
  if (!trip.data) return <><AppBar title={title} back={back} /><Page><Empty>{t('trips.notFound')}</Empty></Page></>;
  const v = vehicle.data;
  if (!v) {
    return (<><AppBar title={title} back={back} /><Page>
      <Note>{rich(t('load.noVehicle'), { link: c => <Link to={`/trips/${id}/bewerken`}>{c}</Link> })}</Note>
    </Page></>);
  }

  const tr = trip.data;
  const canEdit = me?.role !== 'kind';
  const cur = draft ?? resolveLoad(tr, v, plan.data);
  const r = computeLoad(tr, v, cur);
  const set = (p: Partial<TripLoad>) => setDraft({ ...cur, ...p });
  const num = (k: keyof TripLoad) => (x: number | undefined) => set({ [k]: x ?? 0 });
  const extras = cur.extras ?? [];
  const setExtra = (i: number, p: Partial<{ label: string; kg: number }>) => set({ extras: extras.map((e, j) => (j === i ? { ...e, ...p } : e)) });
  const lineKg = (lid: LoadLineId) => r.lines.find(l => l.id === lid)?.kg ?? 0;
  const dis = !canEdit;

  const save = async () => {
    if (!draft || !user) return;
    setBusy(true);
    try {
      const res = await settle(saveLoad(g, id, clampLoad(draft), user.uid), e => show(errText(e)));
      setDraft(null);
      show(savedMsg(res, t('common.saved')));
    } catch (e) { show(errText(e)); } finally { setBusy(false); }
  };
  const resetDefaults = async () => {
    setDraft(null);
    try { show(savedMsg(await settle(deleteLoad(g, id), e => show(errText(e))), t('load.resetDone'))); } catch (e) { show(errText(e)); }
  };

  const pct = r.totalKg !== null && r.maxKg ? Math.min(100, Math.round((r.totalKg / r.maxKg) * 100)) : 0;

  return (<>
    <AppBar title={title} back={back} />
    <Page>
      <section className={`form-card load-summary load-${r.status}`} aria-label={t('load.summaryAria')}>
        <div className="row" style={{ alignItems: 'center', gap: 8 }}>
          <Icon name="scale" size={20} />
          <b className="grow" style={{ flex: 1 }}>{loadSummary(r)}</b>
          <span className={`progress-pill load-${r.status}`}>{t(STATUS_LABEL[r.status])}</span>
        </div>
        {r.totalKg !== null && (
          <div className="progress load-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${pct}%` }} /></div>
        )}
        <p className="muted" style={{ margin: '4px 0 0' }}>
          {r.status === 'te-zwaar' ? t('load.statusOver') : r.status === 'krap' ? t('load.statusTight') : r.status === 'ok' ? t('load.statusOk') : t('load.statusUnknown')}
        </p>
        {!plan.data && <p className="muted" style={{ margin: '4px 0 0' }}>{t('load.notSaved')}</p>}
        <details className="sub" style={{ marginTop: 8 }}>
          <summary>{t('load.breakdown')}</summary>
          <ul className="load-lines">
            {r.lines.map(l => <li key={l.id}><span>{t(LINE_LABEL[l.id])}</span><span>{l.id === 'base' ? `${fmtKg(l.kg)} kg` : signed(l.kg)}</span></li>)}
            {r.totalKg !== null && <li className="total"><span>{t('load.total')}</span><span>{fmtKg(r.totalKg)} kg</span></li>}
          </ul>
        </details>
      </section>

      {r.status === 'onbekend' && <Note>{rich(t('load.noBase'), { link: c => <Link to={`/camper/${v.id}`}>{c}</Link> })}</Note>}
      {r.rack.status === 'te-zwaar' && <Note kind="bad">{t('load.rackOver', { kg: fmtKg(r.rack.kg), max: fmtKg(r.rack.maxKg ?? 0) })}</Note>}
      {r.rack.status === 'onbekend' && <Note>{rich(t('load.rackUnknown'), { link: c => <Link to={`/camper/${v.id}`}>{c}</Link> })}</Note>}
      {r.seatsOver && <Note kind="bad">{t('load.seatsOver', { n: r.persons, seats: v.seats ?? 0 })}</Note>}

      {r.advice.length > 0 && (<>
        <SectionHeader>{t('load.adviceTitle')}</SectionHeader>
        <ul className="load-advice">{r.advice.map(a => <li key={a.id}>{rich(adviceText(a, t))}</li>)}</ul>
        <p className="muted">{rich(t('load.legal'))}</p>
      </>)}

      <SectionHeader>{t('load.secVehicle')}</SectionHeader>
      <List>
        <Row title={t('load.base')} sub={t('load.baseSub')} trail={r.totalKg === null ? '—' : `${fmtKg(lineKg('base'))} kg`} />
        <Row title={t('load.max')} sub={v.massKg > LOAD.LICENCE_B_KG ? t('load.maxSubC1') : t('load.maxSub')} trail={`${fmtKg(v.massKg)} kg`} />
        <NumberRow title={t('load.fitted')} sub={t('load.fittedSub')} unit="kg" value={cur.fittedKg} min={0} max={5000} step={1} disabled={dis} onChange={num('fittedKg')} />
      </List>

      <SectionHeader>{t('load.secPeople')}</SectionHeader>
      <List>
        <NumberRow title={t('load.adultKg', { count: tr.people.adults })} sub={t('load.driverIncluded')} unit="kg" value={cur.adultKg} min={0} max={250} step={1} disabled={dis} onChange={num('adultKg')} />
        {tr.people.children > 0 && (
          <NumberRow title={t('load.childKg', { count: tr.people.children })} unit="kg" value={cur.childKg} min={0} max={150} step={1} disabled={dis} onChange={num('childKg')} />
        )}
      </List>

      <SectionHeader>{t('load.secSupplies')}</SectionHeader>
      <List>
        <NumberRow icon="drop" title={t('load.water')} sub={t('load.waterSub', { l: LOAD.RUNNING_WATER_L })} unit="L" value={cur.waterL} min={0} max={v.freshWaterL ?? 2000} step={5} disabled={dis}
          onChange={x => set({ waterL: Math.min(x ?? 0, v.freshWaterL ?? 2000) })} />
        <div className="k-row k-static">
          <span className="k-main"><span className="k-t">{t('load.fuel')}</span><span className="k-s" style={{ display: 'block' }}>{t('load.fuelSub', { kg: signed(lineKg('fuel')) })}</span></span>
          {dis ? <span className="k-trail">{cur.fuelPct} %</span>
            : <Segmented label={t('load.fuel')} value={String(cur.fuelPct)} options={FUEL.map(p => ({ value: String(p), label: p === 100 ? t('load.fuelFull') : `${p} %` }))}
              onChange={p => set({ fuelPct: Number(p) })} />}
        </div>
        <NumberRow title={t('load.tank')} unit="L" value={cur.tankL} min={0} max={500} step={1} disabled={dis} onChange={num('tankL')} />
        <NumberRow icon="flame" title={t('load.bottles')} sub={t('load.bottlesSub')} unit={t('load.pcs')} value={cur.bottles} min={0} max={10} step={1} disabled={dis}
          onChange={x => set({ bottles: Math.round(x ?? 0) })} />
        <NumberRow title={t('load.bottleKg')} sub={t('load.bottleKgSub')} unit="kg" value={cur.bottleKg} min={0} max={100} step={0.5} disabled={dis} onChange={num('bottleKg')} />
      </List>

      <SectionHeader>{t('load.secBikes')}</SectionHeader>
      <List>
        <NumberRow title={t('load.bikes')} sub={v.equipment.bikeRackMaxKg ? t('load.rackMax', { kg: v.equipment.bikeRackMaxKg }) : undefined} unit={t('load.pcs')}
          value={cur.bikes} min={0} max={8} step={1} disabled={dis} onChange={x => set({ bikes: Math.round(x ?? 0) })} />
        {(cur.bikes ?? 0) > 0 && (<>
          <NumberRow title={t('load.bikeKg')} sub={t('load.bikeKgSub')} unit="kg" value={cur.bikeKg} min={0} max={100} step={1} disabled={dis} onChange={num('bikeKg')} />
          <NumberRow title={t('load.carrierKg')} sub={t('load.carrierKgSub')} unit="kg" value={cur.carrierKg} min={0} max={100} step={1} disabled={dis} onChange={num('carrierKg')} />
          <Row title={t('load.rackLoad')} trail={`${fmtKg(r.rack.kg)}${r.rack.maxKg ? ` / ${fmtKg(r.rack.maxKg)}` : ''} kg`} />
        </>)}
      </List>

      <SectionHeader>{t('load.secLuggage')}</SectionHeader>
      <List>
        <NumberRow title={t('load.luggage')} sub={t('load.luggageSub')} unit="kg" value={cur.luggageKg} min={0} max={200} step={1} disabled={dis} onChange={num('luggageKg')} />
        <NumberRow title={t('load.gear')} sub={t('load.gearSub')} unit="kg" value={cur.gearKg} min={0} max={2000} step={1} disabled={dis} onChange={num('gearKg')} />
        {extras.map((e, i) => (
          <div className="k-row k-static load-extra" key={i}>
            <input type="text" aria-label={t('load.extraLabel')} value={e.label} maxLength={40} placeholder={t('load.extraPh')} disabled={dis}
              onChange={ev => setExtra(i, { label: ev.target.value })} />
            <input type="number" inputMode="decimal" aria-label={t('load.extraKg', { label: e.label })} value={e.kg} min={0} max={500} step="any" disabled={dis}
              onChange={ev => setExtra(i, { kg: Number(ev.target.value.replace(',', '.')) || 0 })} />
            <span className="k-unit">kg</span>
            {!dis && <button type="button" className="icon-btn" aria-label={t('load.extraRemove', { label: e.label })} onClick={() => set({ extras: extras.filter((_, j) => j !== i) })}><Icon name="close" size={18} /></button>}
          </div>
        ))}
      </List>
      {!dis && extras.length < LOAD.MAX_EXTRAS && (
        <div className="chips" style={{ margin: '8px 0 4px' }} aria-label={t('load.addLine')}>
          {LOAD_PRESETS.map(p => {
            const kg = 'perPerson' in p && p.perPerson ? p.kg * Math.max(1, r.persons) : p.kg;
            const label = t(PRESET_LABEL[p.id]);
            return (
              <button type="button" key={p.id} className="chip" disabled={extras.some(e => e.label === label)}
                onClick={() => set({ extras: [...extras, { label, kg }] })}>+ {label} ({fmtKg(kg)} kg)</button>
            );
          })}
          <button type="button" className="chip" onClick={() => set({ extras: [...extras, { label: '', kg: 0 }] })}>+ {t('load.ownLine')}</button>
        </div>
      )}
      {!dis && extras.length >= LOAD.MAX_EXTRAS && <p className="muted">{t('load.maxLines', { n: LOAD.MAX_EXTRAS })}</p>}

      <details className="sub" style={{ marginTop: 16 }}>
        <summary>{t('load.howTitle')}</summary>
        <p className="muted">{rich(t('load.how'))}</p>
        <p className="muted">{rich(t('load.axles'))}</p>
        <p className="muted">{rich(t('load.legal'))}</p>
        <p className="muted">{t('load.sources')}</p>
      </details>
      <p style={{ marginTop: 12 }}>
        <Link to="/gids/gewicht" className="btn tonal" style={{ textDecoration: 'none' }}><Icon name="scale" size={18} />{t('load.guide')}</Link>
        {canEdit && plan.data && <button type="button" className="btn text" onClick={resetDefaults}>{t('load.reset')}</button>}
      </p>
    </Page>
    {canEdit && <SaveBar dirty={draft !== null} busy={busy} onSave={save} onReset={() => setDraft(null)} />}
    {snack}
  </>);
}

function adviceText(a: LoadAdvice, t: ReturnType<typeof useT>): string {
  const kg = a.saveKg !== undefined ? fmtKg(a.saveKg) : '';
  switch (a.id) {
    case 'water': return t('load.adv.water', { l: LOAD.RUNNING_WATER_L, kg });
    case 'gas': return t('load.adv.gas', { kg });
    case 'steel': return t('load.adv.steel', { kg });
    case 'bikes': return t('load.adv.bikes', { kg });
    case 'extras': return t('load.adv.extras');
    case 'forward': return t('load.adv.forward');
    case 'weighbridge': return t('load.adv.weighbridge');
  }
}
