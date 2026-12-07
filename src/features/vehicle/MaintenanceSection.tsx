import { SectionHeader } from '../../ui';
import type { MaintenanceItem } from '../../model/types';
import { List, Row } from '../group/kit';
import { MAINTENANCE_DEFAULTS, MAINTENANCE_HINTS, dueInfo } from './helpers';
import { DueBadge } from './DueBadge';
import { getLocale, useT } from '../../i18n';
import { dueLabel, maintHint, maintLabel } from '../../i18n/domain';

export const fmtDate = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(getLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
};

/**
 * "Onderhoud" on the vehicle screen (DESIGN §4): each item with due date, status chip, interval,
 * "Gedaan" (last done = today, due + interval) and delete. Edits go to the draft; "Gedaan" is handled
 * by the caller (saved at once for an existing vehicle).
 */
export function MaintenanceSection({ items, today, disabled, onChange, onDone }: {
  items: MaintenanceItem[]; today: string; disabled: boolean;
  onChange(items: MaintenanceItem[]): void; onDone(key: string): void;
}) {
  const t = useT();
  const set = (i: number, p: Partial<MaintenanceItem>) => onChange(items.map((m, j) => (j === i ? { ...m, ...p } : m)));
  const missing = MAINTENANCE_DEFAULTS.filter(d => !items.some(m => m.key === d.key));
  return (<>
    <SectionHeader aside={t('ve.m.aside')}>{t('maint.title')}</SectionHeader>
    <List>
      {items.map((m, i) => (
        <MaintenanceRow key={m.key} item={m} today={today} disabled={disabled}
          onChange={p => set(i, p)} onDone={() => onDone(m.key)} onRemove={() => onChange(items.filter((_, j) => j !== i))} />
      ))}
      {!disabled && (
        <Row icon="plus" title={t('ve.m.add')}
          onClick={() => onChange([...items, { key: `eigen-${Date.now().toString(36)}`, label: t('ve.m.newItem'), due: '', intervalMonths: 12 }])} />
      )}
      {!disabled && missing.length > 0 && (
        <Row icon="plus" title={t('ve.m.addDefaults')} sub={missing.map(maintLabel).join(', ')}
          onClick={() => onChange([...items, ...missing.map(d => ({ ...d }))])} />
      )}
    </List>
  </>);
}

function MaintenanceRow({ item, today, disabled, onChange, onDone, onRemove }: {
  item: MaintenanceItem; today: string; disabled: boolean; onChange(p: Partial<MaintenanceItem>): void; onDone(): void; onRemove(): void;
}) {
  const t = useT();
  const info = dueInfo(item, today);
  const hint = MAINTENANCE_HINTS[item.key] ? maintHint(item.key) : undefined;
  const label = maintLabel(item);
  const status = [info.days !== null ? `${dueLabel(info)} (${fmtDate(item.due)})` : '', item.lastDone ? t('ve.m.lastDone', { date: fmtDate(item.lastDone) }) : '']
    .filter(Boolean).join(' · ');
  return (
    <div className="k-row k-static" role="group" aria-label={label} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        {disabled
          ? <span className="k-t">{label}</span>
          : <input type="text" aria-label={t('ve.m.nameAria')} value={label} maxLength={80} onChange={e => onChange({ label: e.target.value })} style={{ flex: 1, maxWidth: 'none' }} />}
        <DueBadge info={info} />
      </div>
      {status && <span className="k-s">{status}</span>}
      {hint && <span className="k-s muted">{hint}</span>}
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <label className="row" style={{ gap: 6, flex: '1 1 auto' }}>
          <span className="k-s">{t('ve.m.before')}</span>
          <input type="date" aria-label={t('ve.m.dueAria', { label })} value={item.due} disabled={disabled} onChange={e => onChange({ due: e.target.value })} />
        </label>
        <label className="row" style={{ gap: 6 }}>
          <span className="k-s">{t('ve.m.every')}</span>
          <input type="number" inputMode="numeric" min={1} max={240} step={1} value={item.intervalMonths} disabled={disabled} style={{ width: 70 }}
            aria-label={t('ve.m.intervalAria')} onChange={e => onChange({ intervalMonths: Math.max(1, Number(e.target.value) || 12) })} />
          <span className="k-s">{t('ve.m.months')}</span>
        </label>
      </div>
      {!disabled && (
        <div className="row">
          <button type="button" className="btn" style={{ minHeight: 40 }} onClick={onDone}>{t('ve.m.done')}</button>
          <button type="button" className="btn danger" style={{ minHeight: 40 }} onClick={onRemove}>{t('common.delete')}</button>
        </div>
      )}
    </div>
  );
}
