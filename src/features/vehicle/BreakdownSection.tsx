/** "Pechhulp" section of the vehicle editor: provider (prefills the numbers), numbers, membership and note. */
import { SectionHeader } from '../../ui';
import type { VehicleBreakdown } from '../../model/types';
import { BREAKDOWN_PRESETS, pickProvider, presetOf } from '../../model/breakdown';
import { List, SelectRow, TextRow } from '../group/kit';
import { fmtDate } from './MaintenanceSection';
import { useT } from '../../i18n';
import { rich } from '../../i18n/rich';
import { presetHint, presetLabel } from '../../i18n/domain';

export function BreakdownSection({ value, disabled, onChange }: {
  value: VehicleBreakdown | undefined; disabled: boolean; onChange(b: VehicleBreakdown | undefined): void;
}) {
  const t = useT();
  const b = value;
  const preset = presetOf(b?.provider);
  const set = (patch: Partial<VehicleBreakdown>) => b && onChange({ ...b, ...patch });

  return (<>
    <SectionHeader>{t('pech.title')}</SectionHeader>
    <List>
      <SelectRow icon="tool" title={t('pech.service')} value={b?.provider ?? ''} disabled={disabled}
        options={[{ value: '', label: t('pech.noneOption') }, ...BREAKDOWN_PRESETS.map(p => ({ value: p.id, label: presetLabel(p) }))]}
        onChange={id => onChange(pickProvider(b, id))} />
      {b && (<>
        {b.provider === 'anders' && (
          <TextRow title={t('common.name')} value={b.name ?? ''} placeholder={t('pech.namePh')} maxLength={60} disabled={disabled} onChange={name => set({ name })} />
        )}
        <TextRow icon="phone" title={t('pech.phoneAbroad')} type="tel" value={b.phone} placeholder="+31 …" maxLength={25} disabled={disabled}
          onChange={phone => set({ phone })} />
        <TextRow title={t('pech.phoneHome')} sub={t('pech.optional')} type="tel" value={b.phoneHome ?? ''} maxLength={25} disabled={disabled}
          onChange={phoneHome => set({ phoneHome })} />
        <TextRow title={t('pech.membership')} sub={t('pech.membershipHint')} value={b.membership ?? ''} maxLength={40} disabled={disabled}
          onChange={membership => set({ membership })} />
        <TextRow title={t('pech.note')} value={b.note ?? ''} placeholder={t('pech.notePh')} maxLength={200} disabled={disabled}
          onChange={note => set({ note })} />
      </>)}
    </List>
    {b && (
      <p className="muted" style={{ fontSize: 13, margin: '0 4px 12px' }}>
        {preset?.phone && preset.sources?.[0] && preset.checked ? (<>
          {rich(t('pech.sourced', { name: preset.name ?? '', date: fmtDate(preset.checked) }), {
            link: c => <a href={preset.sources![0]} target="_blank" rel="noreferrer">{c}</a>,
          })}
          {' '}{presetHint(preset)} {t('pech.checkOwn')}
        </>) : (<>{presetHint(preset)} </>)}
        {' '}{t('pech.onTrip')}
      </p>
    )}
  </>);
}
