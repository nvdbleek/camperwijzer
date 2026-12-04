import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppBar, Empty, Icon, Note, Page, SectionHeader, Sheet, haptic } from '../../ui';
import { useSession } from '../../app/session';
import { deleteVehicle, newVehicleId, saveVehicle, useIsAdmin, useIsChild, useVehicle } from '../../lib/groupOps';
import type { MaintenanceItem, VehicleEquipment } from '../../model/types';
import { List, NumberRow, Row, SaveBar, SelectRow, SwitchRow, TextRow, errText, useSnack } from '../group/kit';
import {
  BODY_TYPE_LABEL, caradoI338Template, cleanVehicle, dueInfo, emptyVehicle, isoDate, markDone, type VehicleDoc, type VehicleExtra,
} from './helpers';
import { DueBadge } from './DueBadge';

const HEATING: { value: VehicleEquipment['heating']; label: string }[] = [
  { value: 'combi-gas', label: 'Truma Combi (gas)' },
  { value: 'combi-e', label: 'Truma Combi E (gas + elektrisch)' },
  { value: 'combi-diesel', label: 'Truma Combi D (diesel)' },
  { value: 'other', label: 'Anders' },
];

/** Editor for one vehicle. Route: camper/:id ("nieuw" = new). */
export function VehicleEditor() {
  const { id = 'nieuw' } = useParams();
  const isNew = id === 'nieuw';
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

  if (!isNew && live.loading) return (<><AppBar title="Camper" back="/camper" /><Page><Empty>Laden…</Empty></Page></>);
  if (!isNew && !live.data) return (<><AppBar title="Camper" back="/camper" /><Page><Empty>Dit voertuig bestaat niet (meer).</Empty></Page></>);
  if (!draft) return null;

  const v = draft;
  const set = (patch: Partial<VehicleDoc>) => setDraft({ ...v, ...patch });
  const eq = (patch: Partial<VehicleEquipment>) => setDraft({ ...v, equipment: { ...v.equipment, ...patch } });
  const setMaint = (i: number, patch: Partial<MaintenanceItem>) => setDraft({ ...v, maintenance: v.maintenance.map((m, j) => (j === i ? { ...m, ...patch } : m)) });
  const dis = !canEdit;

  async function save() {
    if (!v.name.trim() && !v.make.trim()) { show('Geef het voertuig een naam.'); return; }
    setBusy(true);
    try {
      const toSave = { ...v, name: v.name.trim() || `${v.make} ${v.model}`.trim() };
      await saveVehicle(g, toSave);
      setBase(toSave); setDraft(toSave);
      show('Opgeslagen');
      if (isNew) nav(`/camper/${v.id}`, { replace: true });
    } catch (e) { show(errText(e)); }
    setBusy(false);
  }

  async function remove() {
    setBusy(true);
    try { await deleteVehicle(g, v.id); nav('/camper', { replace: true }); } catch (e) { show(errText(e)); setBusy(false); }
  }

  const payloadHint = v.emptyKg && v.massKg ? `Volgens massa − leeg gewicht: ${v.massKg - v.emptyKg} kg` : 'Wat je mag meenemen, inclusief mensen';

  return (<>
    <AppBar title={isNew ? 'Nieuw voertuig' : v.name || 'Camper'} back="/camper"
      actions={admin && !isNew ? <button className="icon-btn" aria-label="Voertuig verwijderen" onClick={() => setConfirmDelete(true)}><Icon name="close" /></button> : undefined} />
    <Page>
      {dis && <Note>{child ? 'Je kunt het voertuig bekijken, maar niet wijzigen.' : 'Alleen een beheerder kan een voertuig toevoegen.'}</Note>}
      {canEdit && (
        <button className="btn tonal" style={{ width: '100%', minHeight: 48, marginBottom: 8 }}
          onClick={() => { haptic(20); setDraft(caradoI338Template(v)); show('Ingevuld met de gegevens van een Carado I338 (2025). Controleer en sla op.'); }}>
          <Icon name="van" size={18} /> Snel invullen: Carado I338 (2025)
        </button>
      )}

      <SectionHeader>Basis</SectionHeader>
      <List>
        <TextRow title="Naam" value={v.name} placeholder="Bijv. onze camper" disabled={dis} onChange={name => set({ name })} />
        <TextRow title="Merk" value={v.make} disabled={dis} onChange={make => set({ make })} />
        <TextRow title="Model" value={v.model} disabled={dis} onChange={model => set({ model })} />
        <NumberRow title="Bouwjaar" value={v.year} min={1950} max={2100} step={1} disabled={dis} onChange={year => set({ year: year ?? 0 })} />
        <SelectRow title="Type" value={v.bodyType ?? ''} disabled={dis}
          options={[{ value: '', label: '—' }, ...Object.entries(BODY_TYPE_LABEL).map(([value, label]) => ({ value, label }))]}
          onChange={b => set({ bodyType: (b || undefined) as VehicleExtra['bodyType'] })} />
        <TextRow title="Basisvoertuig" value={v.chassis ?? ''} placeholder="Bijv. Fiat Ducato" disabled={dis} onChange={chassis => set({ chassis })} />
        <TextRow title="Motor" value={v.engine ?? ''} placeholder="Bijv. 2.2 diesel, 140 pk" disabled={dis} onChange={engine => set({ engine })} />
        <SelectRow title="Brandstof" value={v.fuel} disabled={dis} options={[{ value: 'diesel', label: 'Diesel' }, { value: 'benzine', label: 'Benzine' }]} onChange={fuel => set({ fuel })} />
        <SelectRow title="Versnellingsbak" value={v.gearbox} disabled={dis} options={[{ value: 'handmatig', label: 'Handgeschakeld' }, { value: 'automaat', label: 'Automaat' }]} onChange={gearbox => set({ gearbox })} />
        <NumberRow title="Aantal versnellingen" value={v.gears} min={1} max={12} step={1} disabled={dis} onChange={gears => set({ gears })} />
        <NumberRow icon="scale" title="Toegestane massa" unit="kg" value={v.massKg} min={500} max={10000} step={1} disabled={dis} onChange={massKg => set({ massKg: massKg ?? 0 })} />
        <NumberRow title="Massa rijklaar" sub="Leeg gewicht" unit="kg" value={v.emptyKg} min={500} max={10000} step={1} disabled={dis} onChange={emptyKg => set({ emptyKg })} />
        <NumberRow title="Laadvermogen" sub={payloadHint} unit="kg" value={v.payloadKg} min={0} max={5000} step={1} disabled={dis} onChange={payloadKg => set({ payloadKg })} />
        <NumberRow title="Lengte" unit="m" value={v.lengthM} min={2} max={15} step={0.01} disabled={dis} onChange={lengthM => set({ lengthM })} />
        <NumberRow title="Breedte" unit="m" value={v.widthM} min={1} max={3} step={0.01} disabled={dis} onChange={widthM => set({ widthM })} />
        <NumberRow title="Hoogte" sub="Let op bij tunnels en parkeergarages" unit="m" value={v.heightM} min={1} max={5} step={0.01} disabled={dis} onChange={heightM => set({ heightM })} />
        <SwitchRow icon="bed" title="Hefbed" checked={v.equipment.dropDownBed} disabled={dis} onChange={dropDownBed => eq({ dropDownBed })} />
      </List>

      <SectionHeader>Verwarming & gas</SectionHeader>
      <List>
        <SelectRow icon="flame" title="Verwarming" value={v.equipment.heating} disabled={dis} options={HEATING} onChange={heating => eq({ heating })} />
        {v.equipment.heating === 'combi-e' && (
          <TextRow title="Elektrische standen" value={(v.equipment.heatingElectricW ?? []).join(', ')} placeholder="900, 1800" disabled={dis}
            onChange={t => eq({ heatingElectricW: parseWatts(t) })} />
        )}
        <NumberRow title="Gasflessen" unit="st." value={v.equipment.gasBottles.count} min={0} max={4} step={1} disabled={dis}
          onChange={count => eq({ gasBottles: { ...v.equipment.gasBottles, count: count ?? 0 } })} />
        <NumberRow title="Inhoud per fles" unit="kg" value={v.equipment.gasBottles.kg} min={1} max={33} step={0.5} disabled={dis}
          onChange={kg => eq({ gasBottles: { ...v.equipment.gasBottles, kg: kg ?? 0 } })} />
        <SelectRow title="Soort fles" value={v.equipment.gasBottles.material} disabled={dis}
          options={[{ value: 'staal', label: 'Staal' }, { value: 'alu', label: 'Aluminium' }, { value: 'composiet', label: 'Composiet' }]}
          onChange={material => eq({ gasBottles: { ...v.equipment.gasBottles, material } })} />
        <SwitchRow title="DuoControl" sub="Automatisch omschakelen, crashsensor, gas tijdens het rijden" checked={v.equipment.duoControl} disabled={dis} onChange={duoControl => eq({ duoControl })} />
        <SwitchRow icon="snow" title="EisEx" sub="Verwarming van de gasdrukregelaar" checked={v.equipment.eisEx} disabled={dis} onChange={eisEx => eq({ eisEx })} />
        <SwitchRow title="Externe gasaansluiting" sub="Gas van de plek aansluiten" checked={v.equipment.externalGasInlet} disabled={dis} onChange={externalGasInlet => eq({ externalGasInlet })} />
      </List>

      <SectionHeader>Water & koelen</SectionHeader>
      <List>
        <SelectRow icon="fridge" title="Koelkast" value={v.equipment.fridge} disabled={dis}
          options={[{ value: 'absorber', label: 'Absorptie (gas/12 V/230 V)' }, { value: 'compressor', label: 'Compressor (12 V)' }]} onChange={fridge => eq({ fridge })} />
        <SwitchRow icon="drain" title="Geïsoleerde afvalwatertank" sub="Vorstbestendig, verwarmd of binnen" checked={v.equipment.insulatedWasteTank} disabled={dis} onChange={insulatedWasteTank => eq({ insulatedWasteTank })} />
      </List>

      <SectionHeader>Elektrisch</SectionHeader>
      <List>
        <SelectRow icon="plug" title="Accu" value={v.equipment.battery} disabled={dis}
          options={[{ value: 'agm', label: 'AGM' }, { value: 'gel', label: 'Gel' }, { value: 'lithium', label: 'Lithium (LiFePO4)' }]} onChange={battery => eq({ battery })} />
        <SwitchRow icon="sun" title="Zonnepanelen" checked={v.equipment.solar} disabled={dis} onChange={solar => eq({ solar })} />
        <SwitchRow title="TV / SAT" checked={v.equipment.tvSat} disabled={dis} onChange={tvSat => eq({ tvSat })} />
      </List>

      <SectionHeader>Buiten</SectionHeader>
      <List>
        <SwitchRow icon="awning" title="Luifel" checked={v.equipment.awning} disabled={dis} onChange={awning => eq({ awning })} />
        <SwitchRow title="Fietsendrager" checked={v.equipment.bikeRackMaxKg !== undefined} disabled={dis}
          onChange={on => eq({ bikeRackMaxKg: on ? (v.equipment.bikeRackMaxKg ?? 50) : undefined })} />
        {v.equipment.bikeRackMaxKg !== undefined && (
          <NumberRow title="Max. belasting fietsendrager" unit="kg" value={v.equipment.bikeRackMaxKg} min={0} max={200} step={1} disabled={dis}
            onChange={bikeRackMaxKg => eq({ bikeRackMaxKg: bikeRackMaxKg ?? 0 })} />
        )}
      </List>

      <SectionHeader>Rijden & winter</SectionHeader>
      <List>
        <SwitchRow title="Elektrische parkeerrem" checked={v.equipment.electricParkingBrake} disabled={dis} onChange={electricParkingBrake => eq({ electricParkingBrake })} />
        <SwitchRow icon="snow" title="Banden met 3PMSF" sub="Sneeuwvlok-symbool: geldt als winterband" checked={v.equipment.tyres3pmsf} disabled={dis} onChange={tyres3pmsf => eq({ tyres3pmsf })} />
        <SwitchRow icon="chain" title="Sneeuwkettingen aan boord" checked={v.equipment.snowChains} disabled={dis} onChange={snowChains => eq({ snowChains })} />
      </List>

      <SectionHeader aside="herinnering 30 en 7 dagen vooraf">Onderhoud</SectionHeader>
      <List>
        {v.maintenance.map((m, i) => (
          <MaintenanceRow key={m.key + i} item={m} today={today} disabled={dis}
            onChange={p => setMaint(i, p)} onDone={() => { haptic(20); setMaint(i, markDone(m, today)); }}
            onRemove={['apk', 'gaskeuring', 'dichtheid', 'onderhoud', 'brandblusser'].includes(m.key) ? undefined : () => set({ maintenance: v.maintenance.filter((_, j) => j !== i) })} />
        ))}
        {canEdit && <Row icon="plus" title="Onderhoudspunt toevoegen" onClick={() => set({ maintenance: [...v.maintenance, { key: `eigen-${Date.now().toString(36)}`, label: 'Nieuw onderhoudspunt', due: '', intervalMonths: 12 }] })} />}
      </List>
      <p className="muted" style={{ fontSize: 13, margin: '0 4px' }}>Chassis-, serie- en ordernummers horen niet in de app.</p>
    </Page>

    {canEdit && <SaveBar dirty={dirty} busy={busy} onSave={save} onReset={() => isNew ? nav('/camper') : setDraft(base)} msg={isNew ? 'Nieuw voertuig' : undefined} />}

    <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)}>
      <h2 className="k-sheet-h">Voertuig verwijderen?</h2>
      <p>{v.name || 'Dit voertuig'} en het onderhoud worden verwijderd. Trips met dit voertuig houden hun gegevens, maar zonder uitrusting.</p>
      <div className="k-sheet-actions">
        <button className="btn" onClick={() => setConfirmDelete(false)}>Annuleren</button>
        <button className="btn filled" style={{ background: 'var(--c-bad)' }} disabled={busy} onClick={remove}>Verwijderen</button>
      </div>
    </Sheet>
    {snack}
  </>);
}

function parseWatts(t: string): number[] | undefined {
  const ws = t.split(/[^\d]+/).filter(Boolean).map(Number).filter(n => n > 0 && n < 10000);
  return ws.length ? ws : undefined;
}

function MaintenanceRow({ item, today, disabled, onChange, onDone, onRemove }: {
  item: MaintenanceItem; today: string; disabled: boolean; onChange(p: Partial<MaintenanceItem>): void; onDone(): void; onRemove?: () => void;
}) {
  const info = dueInfo(item, today);
  const custom = !!onRemove;
  return (
    <div className="k-row k-static" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        {custom && !disabled
          ? <input type="text" aria-label="Naam onderhoudspunt" value={item.label} onChange={e => onChange({ label: e.target.value })} style={{ flex: 1, maxWidth: 'none' }} />
          : <span className="k-t">{item.label}</span>}
        <DueBadge info={info} />
      </div>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <label className="row" style={{ gap: 6, flex: '1 1 auto' }}>
          <span className="k-s">Vóór</span>
          <input type="date" value={item.due} disabled={disabled} onChange={e => onChange({ due: e.target.value })} />
        </label>
        <label className="row" style={{ gap: 6 }}>
          <span className="k-s">elke</span>
          <input type="number" inputMode="numeric" min={1} max={120} step={1} value={item.intervalMonths} disabled={disabled} style={{ width: 70 }}
            aria-label="Interval in maanden" onChange={e => onChange({ intervalMonths: Math.max(1, Number(e.target.value) || 12) })} />
          <span className="k-s">mnd</span>
        </label>
      </div>
      {!disabled && (
        <div className="row">
          <button type="button" className="btn" style={{ minHeight: 40 }} onClick={onDone}>Vandaag gedaan</button>
          {onRemove && <button type="button" className="btn danger" style={{ minHeight: 40 }} onClick={onRemove}>Verwijderen</button>}
        </div>
      )}
    </div>
  );
}
