/**
 * "Takenlijst" on the vehicle screen: gear that stays in the camper (Vehicle.fixedGear, left out of the packing
 * list) and one-time tasks already done for this camper (Vehicle.onceDone, with "Opnieuw vragen").
 */
import { SectionHeader } from '../../ui';
import type { OnceDone } from '../../model/types';
import { List, Row, SwitchRow } from '../group/kit';
import { useContent } from '../trips/content';
import { seasonLabel } from '../trips/tripUtils';
import { useT } from '../../i18n';
import { fmtDate } from './MaintenanceSection';
import { isoDate } from './helpers';

export function TaskSettingsSection({ fixedGear, onceDone, disabled, onFixedGear, onAskAgain }: {
  fixedGear: string[];
  /** Live from Firestore (ticks on trips write it), not from the editor draft. */
  onceDone: Record<string, OnceDone>;
  disabled: boolean;
  onFixedGear(keys: string[]): void;
  onAskAgain(key: string): void;
}) {
  const t = useT();
  const content = useContent();
  const fixable = content.filter(i => i.fixable);
  const textOf = (key: string) => content.find(i => i.key === key)?.text.replace(/\s*\{[^}]+\}/g, '') ?? key;
  const once = Object.entries(onceDone).sort((a, b) => b[1].at - a[1].at);
  const chosen = new Set(fixedGear);
  const toggle = (key: string, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(key); else next.delete(key);
    // Keep the content order, so the stored list is stable.
    onFixedGear(fixable.map(i => i.key).filter(k => next.has(k)));
  };

  return (<>
    <SectionHeader>{t('ve.tasks.fixed')}</SectionHeader>
    <p className="muted" style={{ fontSize: 13, margin: '-4px 4px 8px' }}>{t('ve.tasks.fixedHint')}</p>
    <details className="k-details">
      <summary>{t('ve.tasks.fixedCount', { n: chosen.size, total: fixable.length })}</summary>
      <List>
        {fixable.map(i => (
          <SwitchRow key={i.key} title={i.text} sub={i.when?.season ? i.when.season.map(seasonLabel).join(', ') : undefined}
            checked={chosen.has(i.key)} disabled={disabled} onChange={on => toggle(i.key, on)} />
        ))}
      </List>
    </details>

    <SectionHeader>{t('ve.tasks.once')}</SectionHeader>
    <List>
      {once.length === 0 && <Row title={<span className="muted">{t('ve.tasks.onceNone')}</span>} />}
      {once.map(([key, d]) => (
        <Row key={key} title={textOf(key)} sub={t('ve.tasks.onceOn', { date: fmtDate(isoDate(new Date(d.at))) })}
          trail={disabled ? undefined : <button type="button" className="btn text" onClick={() => onAskAgain(key)}>{t('ve.tasks.askAgain')}</button>} />
      ))}
    </List>
  </>);
}
