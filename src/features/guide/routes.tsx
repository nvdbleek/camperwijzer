import { Link, useParams, useSearchParams, type RouteObject } from 'react-router-dom';
import { AppBar, Empty, Icon, Note, Page, SectionHeader } from '../../ui';
import { TOPICS, topicById } from '../../data';
import type { ItemCondition, Topic, TopicCategory } from '../../model/types';
import { plain, Rich, SourceList, VideoList } from './parts';

export const CATEGORIES: { id: TopicCategory; label: string }[] = [
  { id: 'basis', label: 'Basis' },
  { id: 'voertuig', label: 'Voertuig' },
  { id: 'winter', label: 'Winter' },
  { id: 'zomer', label: 'Zomer' },
  { id: 'reis', label: 'Reis' },
  { id: 'veiligheid', label: 'Veiligheid' },
];

const VEHICLE_LABEL: Record<string, (v: unknown) => string> = {
  heating: v => (v === 'combi-e' ? 'Combi E' : String(v)),
  duoControl: () => 'DuoControl',
  eisEx: () => 'EisEx',
  'gasBottles.material': v => (v === 'alu' ? 'aluminium gasflessen' : `${v} gasflessen`),
  awning: () => 'luifel',
  dropDownBed: () => 'hefbed',
  tvSat: () => 'TV/SAT',
  fridge: v => (v === 'absorber' ? 'absorberkoelkast' : 'compressorkoelkast'),
  battery: v => `${String(v).toUpperCase()}-accu`,
};

/** Short human label for a topic condition, e.g. "Alleen met: Combi E". */
export function conditionLabel(w?: ItemCondition): string | null {
  if (!w) return null;
  const parts: string[] = [];
  for (const [path, values] of Object.entries(w.vehicle ?? {})) {
    const f = VEHICLE_LABEL[path];
    parts.push(...values.filter(v => v !== false).map(v => (f ? f(v) : `${path}: ${v}`)));
  }
  if (w.children) parts.push('kinderen');
  if (w.ski) parts.push('skitrip');
  if (w.season?.length) parts.push(w.season.join('/'));
  return parts.length ? `Alleen bij ${parts.join(', ')}` : null;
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

function GuideList() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const cat = params.get('cat') as TopicCategory | null;
  const set = (next: { q?: string; cat?: string | null }) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) { if (v) p.set(k, v); else p.delete(k); }
    setParams(p, { replace: true });
  };
  const found = TOPICS.filter(t => matches(t, q) && (!cat || t.cat === cat));

  return (
    <>
      <AppBar title="Gids" />
      <Page>
        <div className="field" style={{ marginTop: 8 }}>
          <input type="search" inputMode="search" placeholder="Zoeken in de gids" aria-label="Zoeken in de gids"
            value={q} onChange={e => set({ q: e.target.value })} />
        </div>
        <div className="chips" role="group" aria-label="Categorie" style={{ marginBottom: 4 }}>
          {CATEGORIES.map(c => (
            <button key={c.id} type="button" className="chip" aria-pressed={cat === c.id}
              onClick={() => set({ cat: cat === c.id ? null : c.id })}>{c.label}</button>
          ))}
        </div>
        {found.length === 0 && <Empty>Niets gevonden voor “{q}”.</Empty>}
        {CATEGORIES.map(c => {
          const list = found.filter(t => t.cat === c.id);
          if (!list.length) return null;
          return (
            <section key={c.id}>
              <SectionHeader aside={list.length}>{c.label}</SectionHeader>
              {list.map(t => <TopicCard key={t.id} t={t} />)}
            </section>
          );
        })}
      </Page>
    </>
  );
}

function TopicDetail() {
  const { id = '' } = useParams();
  const t = topicById(id);
  if (!t) return <><AppBar title="Gids" back="/gids" /><Page><Empty>Dit onderwerp bestaat niet (meer).</Empty></Page></>;
  const cond = conditionLabel(t.when);
  const checked = t.sources?.some(s => s.checked);
  return (
    <>
      <AppBar title={t.title} back="/gids" />
      <Page>
        <div className="row" style={{ gap: 6, margin: '8px 0 12px' }}>
          <span className="badge">{CATEGORIES.find(c => c.id === t.cat)?.label}</span>
          {checked && <span className="badge" style={{ background: 'var(--c-primary-container)', color: 'var(--c-on-primary-container)' }}>gecontroleerd</span>}
          {t.sources?.some(s => s.kind === 'correctie') && <span className="badge" style={{ background: 'var(--c-warn-bg)' }}>correctie</span>}
          {cond && <span className="badge">{cond}</span>}
        </div>
        <p style={{ marginTop: 0 }}>{t.intro}</p>
        {t.warn && <Note><Rich text={t.warn} /></Note>}
        {t.steps?.length ? (
          <>
            <SectionHeader>Stappen</SectionHeader>
            <ol style={{ paddingLeft: 24, margin: 0 }}>
              {t.steps.map((s, i) => <li key={i} style={{ padding: '6px 0' }}><Rich text={s} /></li>)}
            </ol>
          </>
        ) : null}
        {t.tips?.length ? (
          <>
            <SectionHeader>Tips</SectionHeader>
            <ul style={{ paddingLeft: 24, margin: 0 }}>
              {t.tips.map((s, i) => <li key={i} style={{ padding: '6px 0' }}><Rich text={s} /></li>)}
            </ul>
          </>
        ) : null}
        <VideoList videos={t.videos} />
        <SourceList sources={t.sources} />
      </Page>
    </>
  );
}

/** Routes owned by the guide feature. Paths are relative to "/". */
export const guideRoutes: RouteObject[] = [
  { path: 'gids', element: <GuideList /> },
  { path: 'gids/:id', element: <TopicDetail /> },
];
