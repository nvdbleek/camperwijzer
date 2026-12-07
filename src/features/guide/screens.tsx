import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AppBar, Empty, Icon, Note, Page, SectionHeader } from '../../ui';
import { topicByIdFor, topicsFor } from '../../data/localized/topics';
import type { ItemCondition, Topic, TopicCategory } from '../../model/types';
import { plain, Rich, VideoList } from './parts';
import { t as tr, useI18n, type Key } from '../../i18n';

/** Guide categories in display order; `label` is a catalog key. */
export const CATEGORIES: { id: TopicCategory; label: Key }[] = [
  { id: 'basis', label: 'guide.cat.basis' },
  { id: 'voertuig', label: 'guide.cat.voertuig' },
  { id: 'winter', label: 'guide.cat.winter' },
  { id: 'zomer', label: 'guide.cat.zomer' },
  { id: 'reis', label: 'guide.cat.reis' },
  { id: 'veiligheid', label: 'guide.cat.veiligheid' },
];

const VEHICLE_LABEL: Record<string, (v: unknown) => string> = {
  heating: v => (v === 'combi-e' ? 'Combi E' : String(v)),
  duoControl: () => 'DuoControl',
  eisEx: () => 'EisEx',
  'gasBottles.material': v => (v === 'alu' ? tr('cond.gasAlu') : tr('cond.gasOther', { m: String(v) })),
  awning: () => tr('cond.awning'),
  dropDownBed: () => tr('cond.dropDownBed'),
  tvSat: () => 'TV/SAT',
  fridge: v => (v === 'absorber' ? tr('cond.fridgeAbsorber') : tr('cond.fridgeCompressor')),
  battery: v => tr('cond.battery', { type: String(v).toUpperCase() }),
  bikeRackMaxKg: () => tr('cond.bikeRack'),
  gearbox: v => (v === 'automaat' ? tr('cond.automatic') : tr('cond.manual')),
};

/** Short human label for a topic condition, e.g. "Alleen met: Combi E". */
export function conditionLabel(w?: ItemCondition): string | null {
  if (!w) return null;
  const parts: string[] = [];
  for (const [path, values] of Object.entries(w.vehicle ?? {})) {
    const f = VEHICLE_LABEL[path];
    if (!Array.isArray(values)) { parts.push(f ? f(values) : path); continue; }
    parts.push(...values.filter(v => v !== false).map(v => (f ? f(v) : `${path}: ${v}`)));
  }
  if (w.children) parts.push(tr('cond.children'));
  if (w.ski) parts.push(tr('cond.ski'));
  if (w.season?.length) parts.push(w.season.map(s => tr(`cond.season.${s}` as Key)).join('/'));
  return parts.length ? tr('cond.only', { list: parts.join(', ') }) : null;
}

function matches(t: Topic, q: string) {
  if (!q) return true;
  const hay = [t.title, t.sum, t.intro, ...(t.steps ?? []), ...(t.tips ?? []), t.warn ?? ''].map(plain).join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}

function TopicCard({ t }: { t: Topic }) {
  return (
    <Link className="card" to={`/gids/${t.id}`}>
      <div className="row" style={{ flexWrap: 'nowrap', gap: 16 }}>
        <span style={{ color: 'var(--c-primary)', flex: 'none', display: 'grid' }}><Icon name={t.icon} /></span>
        <div style={{ minWidth: 0 }}>
          <div className="t">{t.title}</div>
          <div className="s">{t.sum}</div>
        </div>
      </div>
    </Link>
  );
}

export function GuideList() {
  const { t, lang } = useI18n();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const cat = params.get('cat') as TopicCategory | null;
  const set = (next: { q?: string; cat?: string | null }) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) { if (v) p.set(k, v); else p.delete(k); }
    setParams(p, { replace: true });
  };
  const found = topicsFor(lang).filter(x => matches(x, q) && (!cat || x.cat === cat));

  return (
    <>
      <AppBar title={t('nav.guide')} />
      <Page>
        <div className="field" style={{ marginTop: 8 }}>
          <input type="search" inputMode="search" placeholder={t('guide.search')} aria-label={t('guide.search')}
            value={q} onChange={e => set({ q: e.target.value })} />
        </div>
        <div className="chips" role="group" aria-label={t('guide.category')} style={{ marginBottom: 4 }}>
          {CATEGORIES.map(c => (
            <button key={c.id} type="button" className="chip" aria-pressed={cat === c.id}
              onClick={() => set({ cat: cat === c.id ? null : c.id })}>{t(c.label)}</button>
          ))}
        </div>
        {found.length === 0 && <Empty>{t('guide.nothing', { q })}</Empty>}
        {CATEGORIES.map(c => {
          const list = found.filter(x => x.cat === c.id);
          if (!list.length) return null;
          return (
            <section key={c.id}>
              <SectionHeader aside={list.length}>{t(c.label)}</SectionHeader>
              {list.map(x => <TopicCard key={x.id} t={x} />)}
            </section>
          );
        })}
      </Page>
    </>
  );
}

export function TopicDetail() {
  const { id = '' } = useParams();
  const { t: tx, lang } = useI18n();
  const t = topicByIdFor(id, lang);
  if (!t) return <><AppBar title={tx('nav.guide')} back="/gids" /><Page><Empty>{tx('guide.notFound')}</Empty></Page></>;
  const cond = conditionLabel(t.when);
  const catLabel = CATEGORIES.find(c => c.id === t.cat)?.label;
  return (
    <>
      <AppBar title={t.title} back="/gids" />
      <Page>
        <div className="row" style={{ gap: 6, margin: '8px 0 12px' }}>
          <span className="badge">{catLabel && tx(catLabel)}</span>
          {cond && <span className="badge">{cond}</span>}
        </div>
        <p style={{ marginTop: 0 }}>{t.intro}</p>
        {t.warn && <Note><Rich text={t.warn} /></Note>}
        {t.steps?.length ? (
          <>
            <SectionHeader>{tx('guide.steps')}</SectionHeader>
            <ol style={{ paddingLeft: 24, margin: 0 }}>
              {t.steps.map((s, i) => <li key={i} style={{ padding: '6px 0' }}><Rich text={s} /></li>)}
            </ol>
          </>
        ) : null}
        {t.tips?.length ? (
          <>
            <SectionHeader>{tx('guide.tips')}</SectionHeader>
            <ul style={{ paddingLeft: 24, margin: 0 }}>
              {t.tips.map((s, i) => <li key={i} style={{ padding: '6px 0' }}><Rich text={s} /></li>)}
            </ul>
          </>
        ) : null}
        <VideoList videos={t.videos} />
      </Page>
    </>
  );
}
