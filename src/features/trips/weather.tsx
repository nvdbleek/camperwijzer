/** Weather and road warnings in the trip screens (DESIGN §7.5). Data comes from the Cloud Functions only. */
import { useDoc } from '../../lib/hooks';
import { P } from '../../model/paths';
import type { Trip } from '../../model/types';
import {
  isStopWarning, LEVEL_ORDER, LIVE_ROAD_LINKS, weatherCodeInfo, type DayForecast, type TripWeather, type WarningLevel, type WeatherLeg, type WeatherWarning,
} from '../../model/weather';
import { routeCountries } from '../../engine';
import { Icon } from '../../ui';
import { fmtWhen } from './tripUtils';
import { getLang, t as tr, useI18n, type Key, type Lang } from '../../i18n';
import { fmtShortDate } from '../../i18n/format';
import { useOnline } from '../../lib/sync';

export const useWeather = (g: string | null, t: string | undefined) => useDoc<TripWeather>(g && t ? P.weather(g, t) : null);

const LEVEL_LABEL: Record<WarningLevel, Key> = { info: 'wx.level.info', 'let-op': 'wx.level.letop', gevaar: 'wx.level.gevaar' };
const SOURCE_LABEL: Record<WeatherWarning['source'], Key> = { 'open-meteo': 'wx.src.openMeteo', autobahn: 'wx.src.autobahn', regel: 'wx.src.rule' };

/** Client-side texts of the WMO codes (weatherCodeInfo gives the Dutch text; the icon stays). */
const CODE_TEXT: Record<string, Key> = {
  Onbekend: 'wx.code.unknown', Zonnig: 'wx.code.sunny', 'Licht bewolkt': 'wx.code.partly', Bewolkt: 'wx.code.cloudy',
  Mist: 'wx.code.fog', 'Mist met rijp': 'wx.code.rimeFog', IJzel: 'wx.code.freezingRain', Motregen: 'wx.code.drizzle',
  Regen: 'wx.code.rain', Sneeuw: 'wx.code.snow', Buien: 'wx.code.showers', Onweer: 'wx.code.thunder', Wisselend: 'wx.code.mixed',
};
export const weatherText = (code: number | null | undefined) => {
  const nl = weatherCodeInfo(code).text;
  return CODE_TEXT[nl] ? tr(CODE_TEXT[nl]!) : nl;
};

/** Translated labels of the live road links (by URL); proper names stay as they are. */
const LINK_LABEL: Record<string, Key> = {
  'https://verkehr.autobahn.de/': 'wx.link.autobahn',
  'https://www.tirol.gv.at/verkehr/': 'wx.link.tirol',
  'https://www.rijkswaterstaat.nl/wegen/verkeersinformatie': 'wx.link.rws',
};

/** Server-written text in the active language: `tr[lang]` when the Cloud Functions provided it, else Dutch. */
export function warningText(w: WeatherWarning, lang: Lang = getLang()): { title: string; detail: string } {
  const x = lang !== 'nl' ? w.tr?.[lang] : undefined;
  return { title: x?.title || w.title, detail: x?.detail ?? w.detail };
}
export function legLabel(l: WeatherLeg, lang: Lang = getLang()): string {
  return (lang !== 'nl' ? l.tr?.[lang]?.label : undefined) || l.label;
}

const deg = (n: number | null | undefined) => (n == null ? '–' : `${Math.round(n)}°`);
const cm = (n: number | null | undefined) => (n != null && n >= 0.5 ? `${Math.round(n)} cm` : '');

/** Live road info links for the countries of the route. */
export function roadLinks(trip: Pick<Trip, 'countries' | 'stops'>) {
  const cs = routeCountries(trip as Trip);
  return LIVE_ROAD_LINKS.filter(l => cs.includes(l.country));
}

/**
 * Sorted warnings: worst first, then by day. Identical rule texts (e.g. one per leg) are shown once, on the first day;
 * so are stop warnings with the same title (frost every night of a ski week: the first night, per level).
 */
export function sortWarnings(ws: WeatherWarning[]): WeatherWarning[] {
  const sorted = [...ws].sort((a, b) => LEVEL_ORDER[b.level] - LEVEL_ORDER[a.level] || (a.day ?? '').localeCompare(b.day ?? ''));
  const seen = new Set<string>();
  return sorted.filter(w => {
    if (w.source !== 'regel' && !isStopWarning(w)) return true;
    const k = `${w.level}|${w.title}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function WarningList({ warnings, max }: { warnings: WeatherWarning[]; max?: number }) {
  const { t, lang } = useI18n();
  const list = sortWarnings(warnings).slice(0, max ?? warnings.length);
  return (
    <ul className="wx-warnings">
      {list.map(w => {
        const x = warningText(w, lang);
        return (
        <li key={w.id} className={`wx-warn ${w.level}`}>
          <Icon name={w.level === 'info' ? 'info' : 'alert'} size={20} />
          <div className="grow">
            <div className="t"><span className="lvl">{t(LEVEL_LABEL[w.level])}</span>{x.title}</div>
            {x.detail && <div className="d">{x.detail}</div>}
            <div className="s">
              {w.day ? `${fmtShortDate(w.day)} · ` : ''}{t(SOURCE_LABEL[w.source])}
              {w.url && <> · <a href={w.url} target="_blank" rel="noreferrer">{t('wx.more')}</a></>}
            </div>
          </div>
        </li>
        );
      })}
    </ul>
  );
}

function DayCell({ d }: { d: Pick<DayForecast, 'min' | 'max' | 'snowCm' | 'code'> }) {
  useI18n();
  const info = weatherCodeInfo(d.code);
  return (
    <span className="wx-day">
      <Icon name={info.icon} size={18} />
      <span className="sr-only">{weatherText(d.code)}</span>
      <span>{deg(d.min)} / {deg(d.max)}</span>
      {cm(d.snowCm) && <span className="snow"><Icon name="snow" size={14} />{cm(d.snowCm)}</span>}
    </span>
  );
}

export function LiveLinks({ trip }: { trip: Pick<Trip, 'countries' | 'stops'> }) {
  const { t } = useI18n();
  const links = roadLinks(trip);
  if (!links.length) return null;
  return (
    <div className="wx-links">
      <span className="hint">{t('wx.live')}</span>
      {links.map(l => <a key={l.url} className="s-chip" href={l.url} target="_blank" rel="noreferrer">{LINK_LABEL[l.url] ? t(LINK_LABEL[l.url]!) : l.label}</a>)}
    </div>
  );
}

/** Card on the trip screen: warnings, travel days and per-stop days, live links. */
export function WeatherCard({ trip, weather, loading, tz }: { trip: Trip; weather: TripWeather | null; loading: boolean; tz: string }) {
  const { t, lang } = useI18n();
  // The forecast is fetched by the server (Cloud Function) and read from Firestore: offline it is the cached copy.
  const online = useOnline();
  if (loading) return null;
  const stopName = (id: string | null | undefined) => trip.stops.find(s => s.id === id)?.name ?? '';
  // Unfolded: the stop you are at, else the (first) destination.
  const openStop = trip.phase.kind === 'op-stop' ? trip.phase.stopId : trip.stops.find(s => s.type === 'bestemming')?.id;
  return (
    <section className="wx-card" aria-label={t('wx.title')}>
      <h2 className="section-h"><span>{t('wx.title')}</span>{weather?.fetchedAt ? <small className="muted">{t('wx.updated', { when: fmtWhen(weather.fetchedAt, tz) })}</small> : null}</h2>
      {!weather && <p className="muted wx-empty">{t('wx.none')}</p>}
      {weather?.error && <p className="hint">{weather.error}</p>}
      {weather && !online && <p className="hint">{t('offline.weather')}</p>}
      {weather && weather.warnings.length > 0 && <WarningList warnings={weather.warnings} />}
      {weather && weather.legs.length > 0 && (
        <ul className="wx-rows" aria-label={t('wx.travelDays')}>
          {weather.legs.map(l => (
            <li key={l.moment}>
              <span className="grow"><b>{fmtShortDate(l.date)}</b> · {legLabel(l, lang)}</span>
              <DayCell d={l} />
            </li>
          ))}
        </ul>
      )}
      {weather?.points.filter(p => p.kind === 'stop' && p.days.length > 0).map(p => (
        <details key={p.id} className="sub wx-stop" open={p.stopId === openStop}>
          <summary>{stopName(p.stopId) || p.label}{p.elevation != null ? ` · ± ${Math.round(p.elevation)} m` : ''}</summary>
          <ul className="wx-rows">
            {p.days.map(d => <li key={d.date}><span className="grow">{fmtShortDate(d.date)}</span><DayCell d={d} /></li>)}
          </ul>
        </details>
      ))}
      {weather && <p className="hint">{t('wx.method')}</p>}
      <LiveLinks trip={trip} />
    </section>
  );
}

/** Compact banner on a travel moment: the warnings for that leg. */
export function WeatherBanner({ warnings, trip }: { warnings: WeatherWarning[]; trip: Pick<Trip, 'countries' | 'stops'> }) {
  const { t } = useI18n();
  const serious = warnings.filter(w => w.level !== 'info');
  if (!serious.length) return null;
  const worst = serious[0]!.level;
  return (
    <div className={`wx-banner ${worst}`} role="note">
      <WarningList warnings={serious} max={3} />
      {serious.length > 3 && <div className="hint">{t('wx.andMore', { n: serious.length - 3 })}</div>}
      <LiveLinks trip={trip} />
    </div>
  );
}
