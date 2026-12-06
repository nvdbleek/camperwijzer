import { useMemo, useState } from 'react';
import { Empty, Icon, Page, SectionHeader } from '../../ui';
import { List, Row } from '../group/kit';
import { VEHICLE_CATALOGUE } from './catalogue';
import { groupByMake, searchTemplates, templateSummary, type VehicleTemplate } from './helpers';

/**
 * "Kies je camper": searchable list of predefined vehicles (merk → model) plus "Leeg beginnen".
 * Lives in its own chunk together with the catalogue (loaded with lazyScreen from the editor).
 */
export function TemplatePicker({ onPick, onEmpty, emptyLabel = 'Leeg beginnen' }: {
  onPick(t: VehicleTemplate): void;
  onEmpty(): void;
  emptyLabel?: string;
}) {
  const [q, setQ] = useState('');
  const groups = useMemo(() => groupByMake(searchTemplates(VEHICLE_CATALOGUE, q)), [q]);

  return (
    <Page>
      <p className="muted" style={{ margin: '8px 4px 12px' }}>
        Kies merk en model: we vullen de gegevens van de fabrikant in. Controleer daarna je eigen camper, want uitvoering en opties verschillen.
      </p>
      <div className="field">
        <input type="search" inputMode="search" placeholder="Zoek merk of model, bijv. Carado T338" aria-label="Zoek merk of model"
          value={q} onChange={e => setQ(e.target.value)} />
      </div>
      <button type="button" className="btn tonal" style={{ width: '100%', minHeight: 48, marginBottom: 8 }} onClick={onEmpty}>
        <Icon name="plus" size={18} /> {emptyLabel}
      </button>
      {groups.length === 0 && <Empty>Geen model gevonden. Begin leeg en vul de gegevens zelf in.</Empty>}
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
  const t = VEHICLE_CATALOGUE.find(x => x.id === templateId);
  if (!t) return null;
  const extra = [
    t.heatingLabel && `verwarming ${t.heatingLabel}`,
    t.fridgeLabel && `koelkast ${t.fridgeLabel}`,
    t.batteryLabel && `accu ${t.batteryLabel}`,
  ].filter(Boolean).join(', ');
  return (
    <div className="note" role="note">
      <Icon name="alert" />
      <div>
        Gegevens {t.make} {t.model}, modeljaar {t.modelYear} volgens fabrikant — controleer je eigen camper.
        {extra && <> Standaard: {extra}.</>}
        {t.note && <> {t.note}</>}
        {' '}Wat de fabrikant niet vermeldt, is leeg gelaten of staat op de standaardwaarde.
        {' '}Bron: {t.sources.map((s, i) => (
          <span key={s}>{i > 0 && ', '}<a href={s} target="_blank" rel="noreferrer">{sourceLabel(s)}</a></span>
        ))}
      </div>
    </div>
  );
}

function sourceLabel(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}
