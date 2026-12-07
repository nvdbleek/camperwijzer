/**
 * "Voorzieningen in de buurt": dump stations, water, LPG, fuel, AdBlue, supermarkets and campsites from
 * OpenStreetMap, around the device location (on tap) or around a stop of a trip. Never around home.
 * Link parameters: ?trip=<id>&stop=<stopId>&cat=lpg,fuel (a stop in the link was tapped, so it searches).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSession } from '../../app/session';
import { AppBar, Icon, Note, Page, haptic } from '../../ui';
import { getLocale, useT, type Key } from '../../i18n';
import { rich } from '../../i18n/rich';
import type { Trip } from '../../model/types';
import { useTrips } from '../trips/data';
import { bucketOf } from '../trips/tripUtils';
import { isNative, openAppSettings } from '../../native';
import {
  DEFAULT_CATS, OverpassError, RADII_KM, SUPPLY_CATS, fetchSupplies, navigateHref, normCats, osmHref, withDistance,
  type Detail, type LatLng, type PlaceAt, type RadiusKm, type SupplyCat,
} from './overpass';
import './supplies.css';

export const CAT_LABEL: Record<SupplyCat, Key> = {
  dump: 'supplies.cat.dump', water: 'supplies.cat.water', lpg: 'supplies.cat.lpg', fuel: 'supplies.cat.fuel',
  adblue: 'supplies.cat.adblue', supermarket: 'supplies.cat.supermarket', camp: 'supplies.cat.camp',
};
const CAT_ICON: Record<SupplyCat, string> = {
  dump: 'toilet', water: 'drop', lpg: 'flame', fuel: 'fuel', adblue: 'drop', supermarket: 'bag', camp: 'trips',
};

/** Category icon; the fuel pump is drawn here (the shared icon set has none). */
export function CatIcon({ cat, size = 20 }: { cat: SupplyCat; size?: number }) {
  if (cat !== 'fuel') return <Icon name={CAT_ICON[cat]} size={size} />;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10M14 8l3 3v7a1.5 1.5 0 0 0 3 0V9l-3-3" />
    </svg>
  );
}

type Origin = { kind: 'gps'; point: LatLng } | { kind: 'stop'; point: LatLng; stopId: string; name: string };
type GpsError = 'denied' | 'failed' | 'unsupported';
type State =
  | { s: 'idle' } | { s: 'loading' }
  | { s: 'done'; places: PlaceAt[] }
  | { s: 'error'; err: OverpassError };

/** Device position on an explicit tap. Android: the WebView asks for (foreground) location itself. */
function currentPosition(): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) { reject(Object.assign(new Error('unsupported'), { code: -1 })); return; }
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      e => reject(e),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 5 * 60_000 },
    );
  });
}

/** Trips that can offer stops: the given one, else the current trip, else the next planned one. */
function pickTrip(trips: Trip[], wanted: string | null, now: number): Trip | null {
  if (wanted) { const t = trips.find(x => x.id === wanted); if (t) return t; }
  const sorted = [...trips].sort((a, b) => a.depart.localeCompare(b.depart));
  return sorted.find(t => bucketOf(t, now) === 'nu') ?? sorted.find(t => bucketOf(t, now) === 'gepland') ?? null;
}

export function SuppliesScreen() {
  const t = useT();
  const { groupId: g } = useSession();
  const [params, setParams] = useSearchParams();
  const trips = useTrips(g).data;
  const [now] = useState(() => Date.now());
  const trip = useMemo(() => pickTrip(trips, params.get('trip'), now), [trips, params, now]);
  const candidates = useMemo(() => trips.filter(x => bucketOf(x, now) !== 'voorbij'), [trips, now]);
  const stops = (trip?.stops ?? []).filter(s => s.location);

  const initialCats = normCats((params.get('cat') ?? '').split(','));
  const [cats, setCats] = useState<SupplyCat[]>(initialCats.length ? initialCats : DEFAULT_CATS);
  const [radius, setRadius] = useState<RadiusKm>(15);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [gps, setGps] = useState<'idle' | 'locating' | GpsError>('idle');
  const [state, setState] = useState<State>({ s: 'idle' });
  const [attempt, setAttempt] = useState(0);

  // A stop in the link (chip on the trip screen) counts as the tap: select it once the trip is there.
  const linkedStop = params.get('stop');
  const usedLink = useRef(false);
  useEffect(() => {
    if (usedLink.current || !linkedStop || !trip) return;
    const s = trip.stops.find(x => x.id === linkedStop && x.location);
    if (s?.location) { usedLink.current = true; setOrigin({ kind: 'stop', point: s.location, stopId: s.id, name: s.name }); }
  }, [linkedStop, trip]);

  // Search when origin, radius or categories change (all user actions); short debounce for chip taps.
  const catKey = cats.join(',');
  useEffect(() => {
    if (!origin) return;
    const set = normCats(catKey.split(','));
    if (!set.length) { setState({ s: 'done', places: [] }); return; }
    const ctl = new AbortController();
    let live = true;
    setState({ s: 'loading' });
    const timer = setTimeout(() => {
      fetchSupplies(origin.point, radius, set, { signal: ctl.signal })
        .then(places => { if (live) setState({ s: 'done', places: withDistance(places, origin.point, radius) }); })
        .catch(e => { if (live) setState({ s: 'error', err: e instanceof OverpassError ? e : new OverpassError('bad', String(e)) }); });
    }, 300);
    return () => { live = false; clearTimeout(timer); ctl.abort(); };
  }, [origin, radius, catKey, attempt]);

  async function useMyLocation() {
    haptic();
    setGps('locating');
    try {
      const point = await currentPosition();
      setGps('idle');
      setOrigin({ kind: 'gps', point });
    } catch (e) {
      const code = (e as { code?: number }).code;
      setGps(code === 1 ? 'denied' : code === -1 ? 'unsupported' : 'failed');
    }
  }

  const toggleCat = (c: SupplyCat) => { haptic(); setCats(cur => (cur.includes(c) ? cur.filter(x => x !== c) : normCats([...cur, c]))); };
  const where = origin?.kind === 'stop' ? origin.name : t('supplies.aroundMe');

  return (<>
    <AppBar title={t('supplies.title')} back={trip ? `/trips/${trip.id}` : '/meer'} />
    <Page>
      <p className="muted" style={{ marginTop: 0 }}>{t('supplies.intro')}</p>

      <section className="form-card sup-where" aria-label={t('supplies.where')}>
        <div className="sup-label">{t('supplies.where')}</div>
        <div className="chips">
          <button type="button" className="chip" aria-pressed={origin?.kind === 'gps'} disabled={gps === 'locating'} onClick={useMyLocation}>
            <Icon name="pin" size={16} />&nbsp;{gps === 'locating' ? t('supplies.locating') : t('supplies.myLocation')}
          </button>
          {stops.map(s => (
            <button key={s.id} type="button" className="chip" aria-pressed={origin?.kind === 'stop' && origin.stopId === s.id}
              onClick={() => { haptic(); setOrigin({ kind: 'stop', point: s.location!, stopId: s.id, name: s.name }); }}>
              {s.name}
            </button>
          ))}
        </div>
        {candidates.length > 1 && (
          <div className="field sup-trip">
            <label htmlFor="sup-trip">{t('supplies.trip')}</label>
            <select id="sup-trip" value={trip?.id ?? ''} onChange={e => { const next = new URLSearchParams(params); next.set('trip', e.target.value); next.delete('stop'); setParams(next, { replace: true }); }}>
              {candidates.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>
        )}
        {trip && stops.length === 0 && <p className="muted sup-small">{t('supplies.noStops')}</p>}
        {gps === 'denied' && (
          <Note>
            <span>{t('supplies.gps.denied')}{isNative() && <> <button type="button" className="btn text" onClick={() => void openAppSettings()}>{t('supplies.openSettings')}</button></>}</span>
          </Note>
        )}
        {gps === 'failed' && <Note>{t('supplies.gps.failed')}</Note>}
        {gps === 'unsupported' && <Note>{t('supplies.gps.unsupported')}</Note>}

        <div className="sup-label">{t('supplies.radius')}</div>
        <div className="chips">
          {RADII_KM.map(r => (
            <button key={r} type="button" className="chip" aria-pressed={radius === r} onClick={() => { haptic(); setRadius(r); }}>{t('supplies.km', { n: r })}</button>
          ))}
        </div>

        <div className="sup-label">{t('supplies.categories')}</div>
        <div className="chips">
          {SUPPLY_CATS.map(c => (
            <button key={c} type="button" className="chip" aria-pressed={cats.includes(c)} onClick={() => toggleCat(c)}>
              <CatIcon cat={c} size={16} />&nbsp;{t(CAT_LABEL[c])}
            </button>
          ))}
        </div>
        <p className="muted sup-small">{t('supplies.privacy')}</p>
      </section>

      {!origin && <p className="empty">{t('supplies.pickOrigin')}</p>}
      {origin && state.s === 'loading' && <p className="empty" role="status">{t('supplies.searching')}</p>}
      {origin && state.s === 'error' && <ErrorNote err={state.err} onRetry={() => setAttempt(a => a + 1)} />}
      {origin && state.s === 'done' && (
        state.places.length === 0
          ? <p className="empty">{t('supplies.none', { km: radius })}</p>
          : <>
            <h2 className="section-h">{t('supplies.count', { count: state.places.length, where })}</h2>
            {cats.includes('lpg') && state.places.some(p => p.cats.includes('lpg')) && (
              <p className="muted sup-small">{rich(t('supplies.adapter'), { link: c => <Link to="/gids/gas-buitenland">{c}</Link> })}</p>
            )}
            <ul className="sup-list">
              {state.places.map(p => <PlaceItem key={p.id} p={p} />)}
            </ul>
          </>
      )}

      <p className="muted sup-small sup-attrib">
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">{t('supplies.attribution')}</a> · {t('supplies.dataNote')}
      </p>
    </Page>
  </>);
}

function ErrorNote({ err, onRetry }: { err: OverpassError; onRetry(): void }) {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(id); }, []);
  const min = err.retryAt ? Math.max(1, Math.ceil((err.retryAt - now) / 60_000)) : 1;
  const waiting = err.kind === 'busy' && !!err.retryAt && err.retryAt > now;
  const text = err.kind === 'busy' ? t('supplies.err.busy', { count: min }) : err.kind === 'network' ? t('supplies.err.network') : t('supplies.err.bad', { msg: err.message });
  return (
    <Note>
      <span>{text}<br />
        <button type="button" className="btn text" disabled={waiting} onClick={onRetry}>{t('supplies.retry')}</button>
      </span>
    </Note>
  );
}

export function fmtDistance(km: number): string {
  if (km < 1) return `${Math.max(10, Math.round(km * 100) * 10).toLocaleString(getLocale())} m`;
  return `${km.toLocaleString(getLocale(), { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;
}

function detailText(d: Detail, t: ReturnType<typeof useT>): string {
  switch (d.k) {
    case 'brand': return d.v;
    case 'hours': return t('supplies.d.hours', { v: d.v });
    case 'seasonal': return t('supplies.d.seasonal', { v: d.v === 'yes' ? t('supplies.d.seasonalYes') : d.v });
    case 'fee': return d.v ? t('supplies.d.feeAmount', { v: d.v }) : t('supplies.d.fee');
    default: return t(`supplies.d.${d.k}` as Key);
  }
}

function PlaceItem({ p }: { p: PlaceAt }) {
  const t = useT();
  const main = p.cats[0];
  const native = isNative();
  const label = p.name ?? t(CAT_LABEL[main]);
  return (
    <li className="sup-item">
      <span className="sup-ic" aria-hidden="true"><CatIcon cat={main} /></span>
      <div className="sup-body">
        <div className="sup-top">
          <b className="sup-name">{label}</b>
          <span className="sup-km">{fmtDistance(p.km)}</span>
        </div>
        <div className="muted sup-small">{p.cats.map(c => t(CAT_LABEL[c])).join(' · ')}</div>
        {p.details.length > 0 && (
          <div className="sup-details">{p.details.map((d, i) => <span key={i} className={`badge${d.k === 'hours' ? ' sup-hours' : ''}`}>{detailText(d, t)}</span>)}</div>
        )}
        <div className="sup-actions">
          <a className="btn tonal" href={navigateHref(p, native, p.name)} target={native ? undefined : '_blank'} rel="noreferrer" onClick={() => haptic()}>
            <Icon name="map" size={18} />{t('supplies.navigate')}
          </a>
          <a className="btn text" href={osmHref(p)} target="_blank" rel="noreferrer">{t('supplies.onMap')}</a>
        </div>
      </div>
    </li>
  );
}
