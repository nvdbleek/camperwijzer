import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppBar, Empty, Icon, Note, Page, SectionHeader, Sheet, haptic } from '../../ui';
import { lazyScreen } from '../../ui/lazy';
import { useSession } from '../../app/session';
import { deleteVehicle, newVehicleId, saveVehicle, useIsAdmin, useIsChild, useVehicle } from '../../lib/groupOps';
import type { VehicleEquipment } from '../../model/types';
import { List, NumberRow, SaveBar, SelectRow, SwitchRow, TextRow, errText, savedMsg, useSnack } from '../group/kit';
import {
  BODY_TYPE_LABEL, applyTemplate, cleanVehicle, emptyVehicle, isoDate, markDone, type VehicleDoc, type VehicleExtra, type VehicleTemplate,
} from './helpers';
import { MaintenanceSection, fmtDate } from './MaintenanceSection';
import { BreakdownSection } from './BreakdownSection';
import { TaskSettingsSection } from './TaskSettingsSection';
import { useT, type Key } from '../../i18n';
import { breakdownErrorText, maintLabel } from '../../i18n/domain';
import { localizeEngine } from '../../i18n/format';
import { background, settle } from '../../lib/sync';

// The catalogue is big: picker and note live in their own chunk, loaded only when needed.
const TemplatePicker = lazyScreen(() => import('./TemplatePicker'), 'TemplatePicker');
const TemplateNote = lazyScreen(() => import('./TemplatePicker'), 'TemplateNote', { inline: true });

const HEATING: { value: VehicleEquipment['heating']; label: Key }[] = [
  { value: 'combi-gas', label: 've.heat.gas' },
  { value: 'combi-e', label: 've.heat.e' },
  { value: 'combi-diesel', label: 've.heat.diesel' },
  { value: 'other', label: 've.other' },
];

/** Editor for one vehicle. Route: camper/:id ("nieuw" = new). */
export function VehicleEditor() {
  const { id = 'nieuw' } = useParams();
  const isNew = id === 'nieuw';
  const t = useT();
  const g = useSession().groupId!;
  const admin = useIsAdmin();
  const child = useIsChild();
  const canEdit = isNew ? admin : !child;
  const nav = useNavigate();
  const live = useVehicle(isNew ? null : id);
  const [snack, show] = useSnack();
  const [base, setBase] = useState<VehicleDoc | null>(null);
  const [draft, setDraft] = useState<VehicleDoc | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // A new vehicle starts with the model picker ("Kies je camper"); an existing one can open it from the form.
  const [picking, setPicking] = useState(isNew);
  const today = isoDate(new Date());

  // Take the stored vehicle as starting point once (and again after each save); never overwrite edits in progress.
  useEffect(() => {
    if (isNew) { if (!base) { const v = emptyVehicle(newVehicleId(g)); setBase(v); setDraft(v); } return; }
    if (live.data && (!base || base.id !== live.data.id)) {
      const v = { ...emptyVehicle(live.data.id), ...live.data, equipment: { ...emptyVehicle('').equipment, ...live.data.equipment } };
      setBase(v); setDraft(v);
    }
  }, [isNew, live.data, base, g]);

  const dirty = useMemo(() => !!draft && !!base && (isNew || JSON.stringify(cleanVehicle(draft)) !== JSON.stringify(cleanVehicle(base))), [draft, base, isNew]);

  if (!isNew && live.loading) return (<><AppBar title={t('ve.camper')} back="/camper" /><Page><Empty>{t('common.loading')}</Empty></Page></>);
  if (!isNew && !live.data) return (<><AppBar title={t('ve.camper')} back="/camper" /><Page><Empty>{t('ve.notFound')}</Empty></Page></>);
  if (!draft) return null;

  const v = draft;
  const set = (patch: Partial<VehicleDoc>) => setDraft({ ...v, ...patch });
  const eq = (patch: Partial<VehicleEquipment>) => setDraft({ ...v, equipment: { ...v.equipment, ...patch } });
  const dis = !canEdit;

  async function save() {
    if (!v.name.trim() && !v.make.trim()) { show(t('ve.nameRequired')); return; }
    const pechErr = breakdownErrorText(v.breakdown);
    if (pechErr) { show(pechErr); return; }
    setBusy(true);
    try {
      // onceDone is written by ticks on trips: keep the live value, never the copy taken when the form opened.
      const toSave = { ...v, name: v.name.trim() || `${v.make} ${v.model}`.trim(), onceDone: live.data?.onceDone };
      const r = await settle(saveVehicle(g, toSave), e => show(errText(e)));
      setBase(toSave); setDraft(toSave);
      show(savedMsg(r, t('common.saved')));
      if (isNew) nav(`/camper/${v.id}`, { replace: true });
    } catch (e) { show(errText(e)); }
    setBusy(false);
  }

  /** "Gedaan": for a stored vehicle saved at once (only this item; other edits stay in the draft). */
  function done(key: string) {
    haptic(20);
    const mark = (x: VehicleDoc): VehicleDoc => ({ ...x, maintenance: x.maintenance.map(m => (m.key === key ? markDone(m, today) : m)) });
    const next = mark(v);
    setDraft(next);
    const item = next.maintenance.find(m => m.key === key);
    if (isNew || !base || !base.maintenance.some(m => m.key === key)) return;
    const stored = mark(base);
    setBase(stored);
    // Shown at once: offline the server confirmation only comes after reconnecting (the write is queued).
    background(saveVehicle(g, stored), e => show(errText(e)));
    show(t('ve.doneSaved', { label: item ? maintLabel(item) : t('maint.title'), date: item ? fmtDate(item.due) : '' }));
  }

  /** "Opnieuw vragen": the one-time task comes back on trips (saved at once, like "Gedaan"). */
  function askAgain(key: string) {
    if (isNew || !base) return;
    haptic();
    const onceDone = { ...live.data?.onceDone };
    delete onceDone[key];
    const stored = { ...base, onceDone };
    setBase(stored);
    setDraft({ ...v, onceDone });
    background(saveVehicle(g, stored), e => show(errText(e)));
  }

  async function remove() {
    setBusy(true);
    try { await settle(deleteVehicle(g, v.id), e => show(errText(e))); nav('/camper', { replace: true }); } catch (e) { show(errText(e)); setBusy(false); }
  }

  function pick(tpl: VehicleTemplate) {
    haptic(20);
    const next = applyTemplate(v, tpl);
    setDraft(next.engine ? { ...next, engine: localizeEngine(next.engine) } : next);
    setPicking(false);
    show(t('ve.filled', { name: `${tpl.make} ${tpl.model}`, year: tpl.modelYear }));
  }

  if (picking && canEdit) {
    return (<>
      <AppBar title={t('ve.pick')} back={isNew ? '/camper' : undefined}
        actions={isNew ? undefined : <button className="icon-btn" aria-label={t('common.close')} onClick={() => setPicking(false)}><Icon name="close" /></button>} />
      <TemplatePicker onPick={pick} onEmpty={() => setPicking(false)} emptyLabel={isNew ? t('ve.startEmpty') : t('ve.backNoModel')} />
      {snack}
    </>);
  }

  const payloadHint = v.emptyKg && v.massKg ? t('ve.payloadCalc', { kg: v.massKg - v.emptyKg }) : t('ve.payloadHint');

  return (<>
    <AppBar title={isNew ? t('ve.new') : v.name || t('ve.camper')} back="/camper"
      actions={admin && !isNew ? <button className="icon-btn" aria-label={t('ve.deleteAria')} onClick={() => setConfirmDelete(true)}><Icon name="close" /></button> : undefined} />
    <Page>
      {dis && <Note>{child ? t('ve.childView') : t('ve.adminOnly')}</Note>}
      {canEdit && (
        <button className="btn tonal" style={{ width: '100%', minHeight: 48, marginBottom: 8 }} onClick={() => { haptic(); setPicking(true); }}>
          <Icon name="van" size={18} /> Kies model uit de lijst
        </button>
      )}
      {v.templateId && <TemplateNote templateId={v.templateId} />}

      <SectionHeader>{t('ve.basics')}</SectionHeader>
      <List>
        <TextRow title={t('common.name')} value={v.name} placeholder={t('ve.namePh')} disabled={dis} onChange={name => set({ name })} />
        <TextRow title={t('ve.make')} value={v.make} disabled={dis} onChange={make => set({ make })} />
        <TextRow title={t('ve.model')} value={v.model} disabled={dis} onChange={model => set({ model })} />
        <NumberRow title={t('ve.year')} value={v.year} min={1950} max={2100} step={1} disabled={dis} onChange={year => set({ year: year ?? 0 })} />
        <SelectRow title={t('ve.type')} value={v.bodyType ?? ''} disabled={dis}
          options={[{ value: '', label: '—' }, ...Object.entries(BODY_TYPE_LABEL).map(([value, label]) => ({ value, label: t(label) }))]}
          onChange={b => set({ bodyType: (b || undefined) as VehicleExtra['bodyType'] })} />
        <TextRow title={t('ve.chassis')} value={v.chassis ?? ''} placeholder={t('ve.chassisPh')} disabled={dis} onChange={chassis => set({ chassis })} />
        <TextRow title={t('ve.engine')} value={v.engine ?? ''} placeholder={t('ve.enginePh')} disabled={dis} onChange={engine => set({ engine })} />
        <SelectRow title={t('ve.fuel')} value={v.fuel} disabled={dis} options={[{ value: 'diesel', label: t('ve.diesel') }, { value: 'benzine', label: t('ve.petrol') }]} onChange={fuel => set({ fuel })} />
        <SelectRow title={t('ve.gearbox')} value={v.gearbox} disabled={dis} options={[{ value: 'handmatig', label: t('ve.manual') }, { value: 'automaat', label: t('ve.automatic') }]} onChange={gearbox => set({ gearbox })} />
        <NumberRow title={t('ve.gears')} value={v.gears} min={1} max={12} step={1} disabled={dis} onChange={gears => set({ gears })} />
        <NumberRow icon="scale" title={t('ve.mass')} unit="kg" value={v.massKg} min={500} max={10000} step={1} disabled={dis} onChange={massKg => set({ massKg: massKg ?? 0 })} />
        <NumberRow title={t('ve.emptyMass')} sub={t('ve.emptyWeight')} unit="kg" value={v.emptyKg} min={500} max={10000} step={1} disabled={dis} onChange={emptyKg => set({ emptyKg })} />
        <NumberRow title={t('ve.payload')} sub={payloadHint} unit="kg" value={v.payloadKg} min={0} max={5000} step={1} disabled={dis} onChange={payloadKg => set({ payloadKg })} />
        <NumberRow title={t('ve.length')} unit="m" value={v.lengthM} min={2} max={15} step={0.01} disabled={dis} onChange={lengthM => set({ lengthM })} />
        <NumberRow title={t('ve.width')} unit="m" value={v.widthM} min={1} max={3} step={0.01} disabled={dis} onChange={widthM => set({ widthM })} />
        <NumberRow title={t('ve.height')} sub={t('ve.heightHint')} unit="m" value={v.heightM} min={1} max={5} step={0.01} disabled={dis} onChange={heightM => set({ heightM })} />
        <NumberRow title={t('ve.seats')} sub={t('ve.seatsHint')} value={v.seats} min={1} max={12} step={1} disabled={dis} onChange={seats => set({ seats })} />
        <NumberRow title={t('ve.berths')} value={v.berths} min={0} max={12} step={1} disabled={dis} onChange={berths => set({ berths })} />
        <SwitchRow icon="bed" title={t('ve.dropDownBed')} checked={v.equipment.dropDownBed} disabled={dis} onChange={dropDownBed => eq({ dropDownBed })} />
      </List>

      <SectionHeader>{t('ve.heatingGas')}</SectionHeader>
      <List>
        <SelectRow icon="flame" title={t('ve.heating')} value={v.equipment.heating} disabled={dis} options={HEATING.map(h => ({ value: h.value, label: t(h.label) }))} onChange={heating => eq({ heating })} />
        {v.equipment.heating === 'combi-e' && (
          <TextRow title={t('ve.electricSteps')} value={(v.equipment.heatingElectricW ?? []).join(', ')} placeholder="900, 1800" disabled={dis}
            onChange={t => eq({ heatingElectricW: parseWatts(t) })} />
        )}
        <NumberRow title={t('ve.bottles')} unit="st." value={v.equipment.gasBottles.count} min={0} max={4} step={1} disabled={dis}
          onChange={count => eq({ gasBottles: { ...v.equipment.gasBottles, count: count ?? 0 } })} />
        <NumberRow title={t('ve.bottleKg')} unit="kg" value={v.equipment.gasBottles.kg} min={1} max={33} step={0.5} disabled={dis}
          onChange={kg => eq({ gasBottles: { ...v.equipment.gasBottles, kg: kg ?? 0 } })} />
        <SelectRow title={t('ve.bottleType')} value={v.equipment.gasBottles.material} disabled={dis}
          options={[{ value: 'staal', label: t('gas.steel') }, { value: 'alu', label: t('gas.alu') }, { value: 'composiet', label: t('ve.composite') }]}
          onChange={material => eq({ gasBottles: { ...v.equipment.gasBottles, material } })} />
        <SwitchRow title="DuoControl" sub={t('ve.duoHint')} checked={v.equipment.duoControl} disabled={dis} onChange={duoControl => eq({ duoControl })} />
        <SwitchRow icon="snow" title="EisEx" sub={t('ve.eisExHint')} checked={v.equipment.eisEx} disabled={dis} onChange={eisEx => eq({ eisEx })} />
        <SwitchRow title={t('ve.gasInlet')} sub={t('ve.gasInletHint')} checked={v.equipment.externalGasInlet} disabled={dis} onChange={externalGasInlet => eq({ externalGasInlet })} />
      </List>

      <SectionHeader>{t('ve.waterCooling')}</SectionHeader>
      <List>
        <NumberRow icon="drain" title={t('ve.fresh')} unit="l" value={v.freshWaterL} min={0} max={2000} step={1} disabled={dis} onChange={freshWaterL => set({ freshWaterL })} />
        <NumberRow title={t('ve.waste')} unit="l" value={v.wasteWaterL} min={0} max={2000} step={1} disabled={dis} onChange={wasteWaterL => set({ wasteWaterL })} />
        <SelectRow icon="fridge" title={t('ve.fridge')} value={v.equipment.fridge} disabled={dis}
          options={[{ value: 'absorber', label: t('ve.fridgeAbs') }, { value: 'compressor', label: t('ve.fridgeComp') }]} onChange={fridge => eq({ fridge })} />
        <SwitchRow icon="drain" title={t('ve.insulatedWaste')} sub={t('ve.insulatedWasteHint')} checked={v.equipment.insulatedWasteTank} disabled={dis} onChange={insulatedWasteTank => eq({ insulatedWasteTank })} />
      </List>

      <SectionHeader>{t('ve.electric')}</SectionHeader>
      <List>
        <SelectRow icon="plug" title={t('ve.battery')} value={v.equipment.battery} disabled={dis}
          options={[{ value: 'agm', label: 'AGM' }, { value: 'gel', label: 'Gel' }, { value: 'lithium', label: t('ve.lithium') }]} onChange={battery => eq({ battery })} />
        <SwitchRow icon="sun" title={t('ve.solar')} checked={v.equipment.solar} disabled={dis} onChange={solar => eq({ solar })} />
        <SwitchRow title="TV / SAT" checked={v.equipment.tvSat} disabled={dis} onChange={tvSat => eq({ tvSat })} />
      </List>

      <SectionHeader>{t('ve.outside')}</SectionHeader>
      <List>
        <SwitchRow icon="awning" title={t('ve.awning')} checked={v.equipment.awning} disabled={dis} onChange={awning => eq({ awning })} />
        <SwitchRow title={t('ve.bikeRack')} checked={v.equipment.bikeRackMaxKg !== undefined} disabled={dis}
          onChange={on => eq({ bikeRackMaxKg: on ? (v.equipment.bikeRackMaxKg ?? 50) : undefined })} />
        {v.equipment.bikeRackMaxKg !== undefined && (
          <NumberRow title={t('ve.bikeRackMax')} unit="kg" value={v.equipment.bikeRackMaxKg} min={0} max={200} step={1} disabled={dis}
            onChange={bikeRackMaxKg => eq({ bikeRackMaxKg: bikeRackMaxKg ?? 0 })} />
        )}
      </List>

      <SectionHeader>{t('ve.drivingWinter')}</SectionHeader>
      <List>
        <SwitchRow title={t('ve.epb')} checked={v.equipment.electricParkingBrake} disabled={dis} onChange={electricParkingBrake => eq({ electricParkingBrake })} />
        <SwitchRow icon="snow" title={t('ve.tyres')} sub={t('ve.tyresHint')} checked={v.equipment.tyres3pmsf} disabled={dis} onChange={tyres3pmsf => eq({ tyres3pmsf })} />
        <SwitchRow icon="chain" title={t('ve.chains')} checked={v.equipment.snowChains} disabled={dis} onChange={snowChains => eq({ snowChains })} />
      </List>

      <BreakdownSection value={v.breakdown} disabled={dis} onChange={breakdown => set({ breakdown })} />

      <MaintenanceSection items={v.maintenance} today={today} disabled={dis}
        onChange={maintenance => set({ maintenance })} onDone={done} />

      <TaskSettingsSection fixedGear={v.fixedGear ?? []} onceDone={live.data?.onceDone ?? {}} disabled={dis}
        onFixedGear={fixedGear => set({ fixedGear })} onAskAgain={askAgain} />
      <p className="muted" style={{ fontSize: 13, margin: '0 4px' }}>{t('ve.noNumbers')}</p>
    </Page>

    {canEdit && <SaveBar dirty={dirty} busy={busy} onSave={save} onReset={() => isNew ? nav('/camper') : setDraft(base)} msg={isNew ? t('ve.new') : undefined} />}

    <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)}>
      <h2 className="k-sheet-h">{t('ve.deleteQ')}</h2>
      <p>{t('ve.deleteText', { name: v.name || t('ve.thisVehicle') })}</p>
      <div className="k-sheet-actions">
        <button className="btn" onClick={() => setConfirmDelete(false)}>{t('common.cancel')}</button>
        <button className="btn filled" style={{ background: 'var(--c-bad)' }} disabled={busy} onClick={remove}>{t('common.delete')}</button>
      </div>
    </Sheet>
    {snack}
  </>);
}

function parseWatts(t: string): number[] | undefined {
  const ws = t.split(/[^\d]+/).filter(Boolean).map(Number).filter(n => n > 0 && n < 10000);
  return ws.length ? ws : undefined;
}
