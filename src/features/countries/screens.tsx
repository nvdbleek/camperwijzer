import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AppBar, Empty, Icon, Page, SectionHeader } from '../../ui';
import { countriesFor, countryByCodeFor } from '../../data/localized/countries';
import type { Country } from '../../model/types';
import { useI18n } from '../../i18n';

const byName = (locale: string) => (a: Country, b: Country) => a.name.localeCompare(b.name, locale);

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

export function CountryList() {
  const { t, lang, locale } = useI18n();
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim().toLowerCase();
  const found = countriesFor(lang).filter(c => !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q);
  const groups = [
    { label: t('countries.eu'), list: found.filter(c => c.eu).sort(byName(locale)) },
    { label: t('countries.nonEu'), list: found.filter(c => !c.eu).sort(byName(locale)) },
  ];
  return (
    <>
      <AppBar title={t('nav.countries')} />
      <Page>
        <div className="field" style={{ marginTop: 8 }}>
          <input type="search" inputMode="search" placeholder={t('countries.search')} aria-label={t('countries.search')}
            value={params.get('q') ?? ''} onChange={e => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} />
        </div>
        {found.length === 0 && <Empty>{t('countries.none')}</Empty>}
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

export function CountryDetail() {
  const { code = '' } = useParams();
  const { t, lang, locale } = useI18n();
  const c = countryByCodeFor(code.toUpperCase(), lang);
  if (!c) return <><AppBar title={t('nav.countries')} back="/landen" /><Page><Empty>{t('countries.notFound')}</Empty></Page></>;
  return (
    <>
      <AppBar title={c.name} back="/landen" />
      <Page>
        <div className="row" style={{ gap: 6, margin: '8px 0 4px' }}>
          <span className="badge">{c.code}</span>
          <span className="badge">{c.eu ? t('countries.eu') : t('countries.nonEu')}</span>
          {c.updated && <span className="badge">{t('countries.updated', { date: new Date(c.updated).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) })}</span>}
        </div>
        <SectionHeader>{t('countries.rules')}</SectionHeader>
        <Fact icon="map" label={t('countries.toll')} text={c.toll} />
        <Fact icon="snow" label={t('season.winter')} text={c.winter} />
        <Fact icon="sun" label={t('countries.lights')} text={c.lights} />
        <Fact icon="alert" label={t('countries.alcohol')} text={c.alcohol} />
        <Fact icon="bed" label={t('countries.overnight')} text={c.overnight} />
        <Fact icon="shield" label={t('countries.emergency')} text={c.emergency} />
        <Bullets title={t('countries.extra')} items={c.extra} />
        <Bullets title={t('countries.todo')} items={c.todo} />
        <Bullets title={t('countries.winterTodo')} items={c.winterTodo} />
      </Page>
    </>
  );
}
