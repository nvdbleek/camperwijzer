/** Weather and road warnings in the trip screens (DESIGN §7.5). Data comes from the Cloud Functions only. */
import { useDoc } from '../../lib/hooks';
import { P } from '../../model/paths';
import type { Trip } from '../../model/types';
import {
  LEVEL_ORDER, LIVE_ROAD_LINKS, weatherCodeInfo, type DayForecast, type TripWeather, type WarningLevel, type WeatherWarning,
} from '../../model/weather';
import { routeCountries, shortDate } from '../../engine';
import { Icon } from '../../ui';
import { fmtWhen } from './tripUtils';

export const useWeather = (g: string | null, t: string | undefined) => useDoc<TripWeather>(g && t ? P.weather(g, t) : null);

const LEVEL_LABEL: Record<WarningLevel, string> = { info: 'Info', 'let-op': 'Let op', gevaar: 'Gevaar' };
const SOURCE_LABEL: Record<WeatherWarning['source'], string> = { 'open-meteo': 'Open-Meteo', autobahn: 'Autobahn GmbH', regel: 'Verkeersregel' };

const deg = (n: number | null | undefined) => (n == null ? '–' : `${Math.round(n)}°`);
const cm = (n: number | null | undefined) => (n != null && n >= 0.5 ? `${Math.round(n)} cm` : '');

/** Live road info links for the countries of the route. */
export function roadLinks(trip: Pick<Trip, 'countries' | 'stops'>) {
  const cs = routeCountries(trip as Trip);
  return LIVE_ROAD_LINKS.filter(l => cs.includes(l.country));
}

/** Sorted warnings: worst first, then by day. Identical rule texts (e.g. one per leg) are shown once, on the first day. */
export function sortWarnings(ws: WeatherWarning[]): WeatherWarning[] {
  const sorted = [...ws].sort((a, b) => LEVEL_ORDER[b.level] - LEVEL_ORDER[a.level] || (a.day ?? '').localeCompare(b.day ?? ''));
  const seen = new Set<string>();
  return sorted.filter(w => {
    if (w.source !== 'regel') return true;
    const k = `${w.level}|${w.title}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function WarningList({ warnings, max }: { warnings: WeatherWarning[]; max?: number }) {
  const list = sortWarnings(warnings).slice(0, max ?? warnings.length);
  return (
    <ul className="wx-warnings">
      {list.map(w => (
        <li key={w.id} className={`wx-warn ${w.level}`}>
          <Icon name={w.level === 'info' ? 'info' : 'alert'} size={20} />
          <div className="grow">
            <div className="t"><span className="lvl">{LEVEL_LABEL[w.level]}</span>{w.title}</div>
            {w.detail && <div className="d">{w.detail}</div>}
            <div className="s">
              {w.day ? `${shortDate(w.day)} · ` : ''}{SOURCE_LABEL[w.source]}
              {w.url && <> · <a href={w.url} target="_blank" rel="noreferrer">meer</a></>}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function DayCell({ d }: { d: Pick<DayForecast, 'min' | 'max' | 'snowCm' | 'code'> }) {
  const info = weatherCodeInfo(d.code);
  return (
    <span className="wx-day">
      <Icon name={info.icon} size={18} />
      <span className="sr-only">{info.text}</span>
      <span>{deg(d.min)} / {deg(d.max)}</span>
      {cm(d.snowCm) && <span className="snow"><Icon name="snow" size={14} />{cm(d.snowCm)}</span>}
    </span>
  );
}

export function LiveLinks({ trip }: { trip: Pick<Trip, 'countries' | 'stops'> }) {
  const links = roadLinks(trip);
  if (!links.length) return null;
  return (
    <div className="wx-links">
      <span className="hint">Live wegeninfo:</span>
      {links.map(l => <a key={l.url} className="s-chip" href={l.url} target="_blank" rel="noreferrer">{l.label}</a>)}
    </div>
  );
}

/** Card on the trip screen: warnings, travel days and per-stop days, live links. */
export function WeatherCard({ trip, weather, loading, tz }: { trip: Trip; weather: TripWeather | null; loading: boolean; tz: string }) {
  if (loading) return null;
  const stopName = (id: string | null | undefined) => trip.stops.find(s => s.id === id)?.name ?? '';
  // Unfolded: the stop you are at, else the (first) destination.
  const openStop = trip.phase.kind === 'op-stop' ? trip.phase.stopId : trip.stops.find(s => s.type === 'bestemming')?.id;
  return (
    <section className="wx-card" aria-label="Weer en wegen">
      <h2 className="section-h"><span>Weer en wegen</span>{weather?.fetchedAt ? <small className="muted">bijgewerkt {fmtWhen(weather.fetchedAt, tz)}</small> : null}</h2>
      {!weather && <p className="muted wx-empty">Nog geen weerbericht. Dat komt vanaf 14 dagen voor vertrek (de eerste dagen van de trip) en wordt een paar keer per dag bijgewerkt.</p>}
      {weather?.error && <p className="hint">{weather.error}</p>}
      {weather && weather.warnings.length > 0 && <WarningList warnings={weather.warnings} />}
      {weather && weather.legs.length > 0 && (
        <ul className="wx-rows" aria-label="Reisdagen">
          {weather.legs.map(l => (
            <li key={l.moment}>
              <span className="grow"><b>{shortDate(l.date)}</b> · {l.label}</span>
              <DayCell d={l} />
            </li>
          ))}
        </ul>
      )}
      {weather?.points.filter(p => p.kind === 'stop' && p.days.length > 0).map(p => (
        <details key={p.id} className="sub wx-stop" open={p.stopId === openStop}>
          <summary>{stopName(p.stopId) || p.label}{p.elevation != null ? ` · ± ${Math.round(p.elevation)} m` : ''}</summary>
          <ul className="wx-rows">
            {p.days.map(d => <li key={d.date}><span className="grow">{shortDate(d.date)}</span><DayCell d={d} /></li>)}
          </ul>
        </details>
      ))}
      {weather && <p className="hint">Onderweg = punten op de rechte lijn tussen de stops, op weghoogte begrensd; geen echte route. Weer: Open-Meteo.</p>}
      <LiveLinks trip={trip} />
    </section>
  );
}

/** Compact banner on a travel moment: the warnings for that leg. */
export function WeatherBanner({ warnings, trip }: { warnings: WeatherWarning[]; trip: Pick<Trip, 'countries' | 'stops'> }) {
  const serious = warnings.filter(w => w.level !== 'info');
  if (!serious.length) return null;
  const worst = serious[0]!.level;
  return (
    <div className={`wx-banner ${worst}`} role="note">
      <WarningList warnings={serious} max={3} />
      {serious.length > 3 && <div className="hint">en nog {serious.length - 3}</div>}
      <LiveLinks trip={trip} />
    </div>
  );
}
