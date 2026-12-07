import { useMemo, useState } from 'react';
import { Empty, Icon, Page, SectionHeader } from '../../ui';
import { List, Row } from '../group/kit';
import { VEHICLE_CATALOGUE } from './catalogue';
import { groupByMake, searchTemplates, templateSummary, type VehicleTemplate } from './helpers';
import { useI18n } from '../../i18n';
import { catalogueText } from './catalogueText';

/**
 * "Kies je camper": searchable list of predefined vehicles (merk → model) plus "Leeg beginnen".
 * Lives in its own chunk together with the catalogue (loaded with lazyScreen from the editor).
 */
export function TemplatePicker({ onPick, onEmpty, emptyLabel }: {
  onPick(t: VehicleTemplate): void;
  onEmpty(): void;
  emptyLabel?: string;
}) {
  const { t, lang } = useI18n();
  const [q, setQ] = useState('');
  const groups = useMemo(() => groupByMake(searchTemplates(VEHICLE_CATALOGUE, q)), [q, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Page>
      <p className="muted" style={{ margin: '8px 4px 12px' }}>
        {t('tpl.intro')}
      </p>
      <div className="field">
        <input type="search" inputMode="search" placeholder={t('tpl.searchPh')} aria-label={t('tpl.searchAria')}
          value={q} onChange={e => setQ(e.target.value)} />
      </div>
      <button type="button" className="btn tonal" style={{ width: '100%', minHeight: 48, marginBottom: 8 }} onClick={onEmpty}>
        <Icon name="plus" size={18} /> {emptyLabel ?? t('ve.startEmpty')}
      </button>
      {groups.length === 0 && <Empty>{t('tpl.none')}</Empty>}
      {groups.map(g => (
        <section key={g.make}>
          <SectionHeader aside={g.items.length}>{g.make}</SectionHeader>
          <List>
            {g.items.map(t => (
              <Row key={t.id} icon="van" title={t.model} sub={templateSummary(t)} onClick={() => onPick(t)} />
            ))}
          </List>
        </section>
      ))}
    </Page>
  );
}

/** Note under a prefilled vehicle: model year and sources of the template. */
export function TemplateNote({ templateId }: { templateId: string }) {
  const { t: tx, lang } = useI18n();
  const t = VEHICLE_CATALOGUE.find(x => x.id === templateId);
  if (!t) return null;
  const c = (s: string) => catalogueText(s, lang);
  const extra = [
    t.heatingLabel && tx('tpl.heating', { x: c(t.heatingLabel) }),
    t.fridgeLabel && tx('tpl.fridge', { x: c(t.fridgeLabel) }),
    t.batteryLabel && tx('tpl.battery', { x: c(t.batteryLabel) }),
  ].filter(Boolean).join(', ');
  return (
    <div className="note" role="note">
      <Icon name="alert" />
      <div>
        {tx('tpl.data', { name: `${t.make} ${t.model}`, year: t.modelYear })}
        {extra && <> {tx('tpl.standard', { list: extra })}</>}
        {t.note && <> {c(t.note)}</>}
        {' '}{tx('tpl.unlisted')}
        {' '}{tx('tpl.source')} {t.sources.map((s, i) => (
          <span key={s}>{i > 0 && ', '}<a href={s} target="_blank" rel="noreferrer">{sourceLabel(s)}</a></span>
        ))}
      </div>
    </div>
  );
}

function sourceLabel(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}
