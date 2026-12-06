/** "Pechhulp" section of the vehicle editor: provider (prefills the numbers), numbers, membership and note. */
import { SectionHeader } from '../../ui';
import type { VehicleBreakdown } from '../../model/types';
import { BREAKDOWN_PRESETS, pickProvider, presetOf } from '../../model/breakdown';
import { List, SelectRow, TextRow } from '../group/kit';
import { fmtDate } from './MaintenanceSection';

export function BreakdownSection({ value, disabled, onChange }: {
  value: VehicleBreakdown | undefined; disabled: boolean; onChange(b: VehicleBreakdown | undefined): void;
}) {
  const b = value;
  const preset = presetOf(b?.provider);
  const set = (patch: Partial<VehicleBreakdown>) => b && onChange({ ...b, ...patch });

  return (<>
    <SectionHeader>Pechhulp</SectionHeader>
    <List>
      <SelectRow icon="tool" title="Pechhulpdienst" value={b?.provider ?? ''} disabled={disabled}
        options={[{ value: '', label: '— geen —' }, ...BREAKDOWN_PRESETS.map(p => ({ value: p.id, label: p.label }))]}
        onChange={id => onChange(pickProvider(b, id))} />
      {b && (<>
        {b.provider === 'anders' && (
          <TextRow title="Naam" value={b.name ?? ''} placeholder="Bijv. pechhulp van de bank" maxLength={60} disabled={disabled} onChange={name => set({ name })} />
        )}
        <TextRow icon="phone" title="Nummer vanuit het buitenland" type="tel" value={b.phone} placeholder="+31 …" maxLength={25} disabled={disabled}
          onChange={phone => set({ phone })} />
        <TextRow title="Nummer in eigen land" sub="Optioneel" type="tel" value={b.phoneHome ?? ''} maxLength={25} disabled={disabled}
          onChange={phoneHome => set({ phoneHome })} />
        <TextRow title="Lid-/polisnummer" sub="Optioneel, staat op je pas of polis" value={b.membership ?? ''} maxLength={40} disabled={disabled}
          onChange={membership => set({ membership })} />
        <TextRow title="Notitie" value={b.note ?? ''} placeholder="Bijv. pas ligt in het dashboardkastje" maxLength={200} disabled={disabled}
          onChange={note => set({ note })} />
      </>)}
    </List>
    {b && (
      <p className="muted" style={{ fontSize: 13, margin: '0 4px 12px' }}>
        {preset?.phone && preset.sources?.[0] && preset.checked ? (<>
          Nummers ingevuld volgens de <a href={preset.sources[0]} target="_blank" rel="noreferrer">website van {preset.name}</a> (gecontroleerd {fmtDate(preset.checked)}).
          {' '}{preset.hint} Controleer ze met je eigen pas of polis: daar staat wat voor jou geldt.
        </>) : (<>{preset?.hint ?? ''} </>)}
        {' '}Onderweg staat dit bovenaan de trip, klaar om te bellen.
      </p>
    )}
  </>);
}
