import { Link, useParams, useSearchParams, type RouteObject } from 'react-router-dom';
import { AppBar, Empty, Icon, Page, SectionHeader } from '../../ui';
import { COUNTRIES, countryByCode } from '../../data';
import type { Country } from '../../model/types';
import { SourceList } from '../guide/parts';

const byName = (a: Country, b: Country) => a.name.localeCompare(b.name, 'nl');

function CountryCard({ c }: { c: Country }) {
  return (
    <Link className="card" to={`/landen/${c.code}`}>
      <div className="row" style={{ flexWrap: 'nowrap', gap: 16 }}>
        <span className="badge" style={{ flex: 'none', minWidth: 36, justifyContent: 'center' }}>{c.code}</span>
        <div style={{ minWidth: 0 }}>
          <div className="t">{c.name}</div>
          <div className="s" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.toll}</div>
        </div>
      </div>
    </Link>
  );
}

function CountryList() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim().toLowerCase();
  const found = COUNTRIES.filter(c => !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q);
  const groups = [
    { label: 'EU', list: found.filter(c => c.eu).sort(byName) },
    { label: 'Buiten de EU', list: found.filter(c => !c.eu).sort(byName) },
  ];
  return (
    <>
      <AppBar title="Landen" />
      <Page>
        <div className="field" style={{ marginTop: 8 }}>
          <input type="search" inputMode="search" placeholder="Zoek een land" aria-label="Zoek een land"
            value={params.get('q') ?? ''} onChange={e => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} />
        </div>
        {found.length === 0 && <Empty>Geen land gevonden.</Empty>}
        {groups.map(g => g.list.length ? (
          <section key={g.label}>
            <SectionHeader aside={g.list.length}>{g.label}</SectionHeader>
            {g.list.map(c => <CountryCard key={c.code} c={c} />)}
          </section>
        ) : null)}
      </Page>
    </>
  );
}

function Fact({ icon, label, text }: { icon: string; label: string; text?: string }) {
  if (!text) return null;
  return (
    <div className="card" style={{ cursor: 'default' }}>
      <div className="row" style={{ flexWrap: 'nowrap', gap: 14, alignItems: 'flex-start' }}>
        <span style={{ color: 'var(--c-primary)', flex: 'none', display: 'grid' }}><Icon name={icon} /></span>
        <div style={{ minWidth: 0 }}>
          <div className="t">{label}</div>
          <div className="s">{text}</div>
        </div>
      </div>
    </div>
  );
}

function Bullets({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <>
      <SectionHeader>{title}</SectionHeader>
      <ul style={{ paddingLeft: 24, margin: 0 }}>
        {items.map((s, i) => <li key={i} style={{ padding: '6px 0' }}>{s}</li>)}
      </ul>
    </>
  );
}

function CountryDetail() {
  const { code = '' } = useParams();
  const c = countryByCode(code.toUpperCase());
  if (!c) return <><AppBar title="Landen" back="/landen" /><Page><Empty>Dit land staat er (nog) niet in.</Empty></Page></>;
  return (
    <>
      <AppBar title={c.name} back="/landen" />
      <Page>
        <div className="row" style={{ gap: 6, margin: '8px 0 4px' }}>
          <span className="badge">{c.code}</span>
          <span className="badge">{c.eu ? 'EU' : 'Buiten de EU'}</span>
          {c.updated && <span className="badge">bijgewerkt {new Date(c.updated).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
        </div>
        <SectionHeader>Regels</SectionHeader>
        <Fact icon="map" label="Tol en vignet" text={c.toll} />
        <Fact icon="snow" label="Winter" text={c.winter} />
        <Fact icon="sun" label="Verlichting" text={c.lights} />
        <Fact icon="alert" label="Alcohol" text={c.alcohol} />
        <Fact icon="bed" label="Overnachten" text={c.overnight} />
        <Fact icon="shield" label="Noodnummers" text={c.emergency} />
        <Bullets title="Goed om te weten" items={c.extra} />
        <Bullets title="Vooraf regelen" items={c.todo} />
        <Bullets title="Extra in de winter" items={c.winterTodo} />
        <SourceList sources={c.sources} />
      </Page>
    </>
  );
}

/** Routes owned by the countries feature. Paths are relative to "/". */
export const countryRoutes: RouteObject[] = [
  { path: 'landen', element: <CountryList /> },
  { path: 'landen/:code', element: <CountryDetail /> },
];
