import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSession } from '../../app/session';
import { AppBar, Empty, Icon, Note, Page, SectionHeader, Sheet, haptic } from '../../ui';
import { P } from '../../model/paths';
import type { GeoPoint, HeatingMode, SiteFacts, Stop, StopType, Trip, Vehicle } from '../../model/types';
import { DEFAULT_TZ, electricStepsW, electricW, heatingModeOf } from '../../engine';
import { deleteTrip, newId, saveTrip, useTrip, useTrips, useVehicles } from './data';
import { Counter, Field, NumberInput, StickyActions, Switch, TriState } from './components';
import { countryName, countryOptions } from './countries';
import { parseLocation } from './geo';
import { PlaceSearch } from '../places/PlaceSearch';
import { biasFor, osmLink, stopPatchFor } from '../places/photon';
import { defaultSeason, departDefaultsToReturn, fmtLocalDate, newStopId, SEASON_IDS, seasonLabel, tripErrors, withImplicitReturn, withoutImplicitReturn, type TripDraft } from './tripUtils';
import { useT, type Key } from '../../i18n';
import { background } from '../../lib/sync';

const TIMEZONES = ['Europe/Amsterdam', 'Europe/Brussels', 'Europe/Berlin', 'Europe/Vienna', 'Europe/Zurich', 'Europe/Rome', 'Europe/Paris', 'Europe/London', 'Europe/Lisbon', 'Europe/Oslo', 'Europe/Athens'];

function emptyDraft(tz: string): TripDraft {
  return {
    name: '', vehicleId: null, season: defaultSeason(new Date().getMonth() + 1), ski: false, countries: ['NL'],
    people: { adults: 2, children: 0 }, depart: '', returnHome: '', timezone: tz, stops: [],
  };
}

function draftOf(t: Trip): TripDraft {
  return withoutImplicitReturn({
    name: t.name ?? '', vehicleId: t.vehicleId ?? null, season: t.season ?? 'winter', ski: !!t.ski, countries: t.countries ?? [],
    people: t.people ?? { adults: 2, children: 0 }, depart: t.depart ?? '', returnHome: t.returnHome ?? '',
    timezone: t.timezone || DEFAULT_TZ, stops: t.stops ?? [],
  });
}

/** id + aria-invalid for an input, so errors can jump to it and highlight it. */
function fieldProps(field: string, bad: Set<string>) {
  return { id: `f-${field}`, 'aria-invalid': bad.has(field) || undefined };
}

export function TripEditor() {
  const { id } = useParams();
  const nav = useNavigate();
  const { groupId: g, group, user } = useSession();
  const t = useT();
  const existing = useTrip(g, id);
  const vehicles = useVehicles(g);
  const [draft, setDraft] = useState<TripDraft | null>(id ? null : emptyDraft(group?.timezone || DEFAULT_TZ));
  // After the first save attempt, errors follow the draft live (they disappear as you fix them).
  const [attempted, setAttempted] = useState(false);
  const [openStop, setOpenStop] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // New trip: "Begin vanaf een eerdere trip" (copy with new dates, CopyTripScreen).
  const earlier = useTrips(id ? null : g);
  const [pickEarlier, setPickEarlier] = useState(false);

  useEffect(() => { if (id && !draft && existing.data) setDraft(draftOf(existing.data)); }, [id, draft, existing.data]);
  // New trip: preselect the first vehicle once vehicles are loaded (only once).
  const autoPicked = useRef(false);
  useEffect(() => {
    if (!id && !autoPicked.current && draft && vehicles.data.length) {
      autoPicked.current = true;
      setDraft(d => d && (d.vehicleId ? d : { ...d, vehicleId: vehicles.data[0].id }));
    }
  }, [id, draft, vehicles.data]);

  if (!g) return null;
  if (id && existing.loading) return <><AppBar title={t('trips.edit')} back /><Page><Empty>{t('common.loading')}</Empty></Page></>;
  if (id && !existing.data) return <><AppBar title={t('trips.edit')} back="/" /><Page><Empty>{t('trips.notFound')}</Empty></Page></>;
  if (!draft) return null;

  const set = (patch: Partial<TripDraft>) => setDraft({ ...draft, ...patch });
  const setStop = (sid: string, patch: Partial<Stop>) => set({ stops: draft.stops.map(s => (s.id === sid ? { ...s, ...patch } : s)) });
  const moveStop = (i: number, d: -1 | 1) => {
    const stops = [...draft.stops];
    [stops[i], stops[i + d]] = [stops[i + d], stops[i]];
    set({ stops });
  };
  const addStop = (type: StopType) => {
    const last = draft.stops[draft.stops.length - 1];
    const sid = newStopId(draft.stops);
    const prev = last?.depart || draft.depart;
    const stop: Stop = { id: sid, type, name: '', arrive: prev ? prev.slice(0, 10) + 'T16:00' : '', depart: '' };
    set({ stops: [...draft.stops, stop] });
    setOpenStop(sid);
  };

  const errors = attempted ? tripErrors(draft) : [];
  const bad = new Set(errors.map(e => e.field));
  const fp = (field: string) => fieldProps(field, bad);

  /** Scroll to a field (opening its stop card first) and focus it. */
  const jumpTo = (field: string) => {
    const stopId = draft.stops.find(s => field.startsWith(`stop-${s.id}-`))?.id;
    if (stopId) setOpenStop(stopId);
    requestAnimationFrame(() => {
      const el = document.getElementById(`f-${field}`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus({ preventScroll: true });
    });
  };

  const save = () => {
    setAttempted(true);
    if (tripErrors(draft).length) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const base = existing.data;
    const ready = withImplicitReturn(draft);
    const trip: Trip = {
      ...ready,
      name: ready.name.trim(),
      id: id ?? newId(P.trips(g)),
      phase: base?.phase ?? { kind: 'voorbereiding' },
      assignments: base?.assignments ?? {},
      // Gas state is set from the trip page; keep the live value (setDoc replaces the whole doc).
      gas: existing.data?.gas,
      created: base?.created ?? Date.now(),
      createdBy: base?.createdBy ?? user?.uid ?? '',
    };
    haptic();
    // Offline-first: the write is queued locally; don't wait for the server.
    background(saveTrip(g, trip), e => alert(t('common.saveFailed', { msg: e.message })));
    nav(`/trips/${trip.id}`, { replace: true });
  };

  const options = countryOptions();
  const vehicle = vehicles.data.find(v => v.id === draft.vehicleId) ?? null;
  const available = options.filter(c => !draft.countries.includes(c.code));

  return (
    <>
      <AppBar title={id ? t('trips.edit') : t('trips.new')} back />
      <Page>
        {errors.length > 0 && (
          <Note kind="bad">
            <ul className="errors">
              {errors.map((e, i) => <li key={i}><button type="button" onClick={() => jumpTo(e.field)}>{e.msg}</button></li>)}
            </ul>
          </Note>
        )}
        {!id && earlier.data.length > 0 && (
          <button type="button" className="btn tonal big" style={{ width: '100%', marginBottom: 12 }} onClick={() => setPickEarlier(true)}>
            <Icon name="copy" />{t('reuse.fromEarlier')}
          </button>
        )}

        <div className="form-card">
          <Field label={t('common.name')}><input {...fp('name')} value={draft.name} onChange={e => set({ name: e.target.value })} placeholder={t('edit.namePh')} autoFocus={!id} /></Field>
          <Field label={t('edit.vehicle')} hint={!vehicles.loading && !vehicles.data.length ? t('edit.noVehicleHint') : undefined}>
            <select value={draft.vehicleId ?? ''} onChange={e => set({ vehicleId: e.target.value || null })}>
              <option value="">{t('edit.noVehicle')}</option>
              {vehicles.data.map(v => <option key={v.id} value={v.id}>{v.name || `${v.make} ${v.model}`}</option>)}
            </select>
          </Field>
          <div className="field">
            <span className="l">{t('edit.season')}</span>
            <div className="chips">
              {SEASON_IDS.map(s => <button type="button" key={s} className="chip" aria-pressed={draft.season === s} onClick={() => set({ season: s })}>{seasonLabel(s)}</button>)}
            </div>
          </div>
          <Switch label={t('edit.ski')} checked={draft.ski} onChange={ski => set({ ski })} />
        </div>

        <SectionHeader>{t('edit.when')}</SectionHeader>
        <div className="form-card">
          <div className="grid2 dates">
            <Field label={t('edit.depart')}><input {...fp('depart')} type="datetime-local" value={draft.depart} onChange={e => set({ depart: e.target.value })} /></Field>
            <Field label={t('edit.return')}><input {...fp('returnHome')} type="datetime-local" value={draft.returnHome} min={draft.depart || undefined} onChange={e => set({ returnHome: e.target.value })} /></Field>
          </div>
          <Field label={t('edit.timezone')} hint={t('edit.timezoneHint')}>
            <input list="tz-list" value={draft.timezone} onChange={e => set({ timezone: e.target.value })} />
            <datalist id="tz-list">{TIMEZONES.map(z => <option key={z} value={z} />)}</datalist>
          </Field>
        </div>

        <SectionHeader>{t('edit.who')}</SectionHeader>
        <div className="form-card">
          <Counter label={t('edit.adults')} value={draft.people.adults} min={1} onChange={adults => set({ people: { ...draft.people, adults } })} />
          <Counter label={t('edit.children')} value={draft.people.children} onChange={children => set({ people: { ...draft.people, children } })} />
        </div>

        <SectionHeader aside={t('edit.inOrder')}>{t('nav.countries')}</SectionHeader>
        <div className="form-card">
          {draft.countries.length > 0 && (
            <ol className="order-list">
              {draft.countries.map((c, i) => (
                <li key={c}>
                  <span className="grow"><b>{i + 1}.</b> {countryName(c)} <span className="muted">({c})</span></span>
                  <button type="button" className="icon-btn" aria-label={t('edit.up')} disabled={i === 0} onClick={() => { const a = [...draft.countries]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; set({ countries: a }); }}>↑</button>
                  <button type="button" className="icon-btn" aria-label={t('edit.down')} disabled={i === draft.countries.length - 1} onClick={() => { const a = [...draft.countries]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; set({ countries: a }); }}>↓</button>
                  <button type="button" className="icon-btn" aria-label={t('edit.removeX', { name: countryName(c) })} onClick={() => set({ countries: draft.countries.filter(x => x !== c) })}><Icon name="close" /></button>
                </li>
              ))}
            </ol>
          )}
          <Field label={t('edit.addCountry')}>
            <select value="" onChange={e => e.target.value && set({ countries: [...draft.countries, e.target.value] })}>
              <option value="">{t('edit.pickCountry')}</option>
              {available.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </Field>
        </div>

        <SectionHeader aside={`${draft.stops.length}`}>{t('edit.stops')}</SectionHeader>
        {draft.stops.length === 0 && <p className="muted" style={{ margin: '0 4px 12px' }}>{t('edit.stopsHint')}</p>}
        {draft.stops.map((s, i) => (
          <StopCard key={s.id} stop={s} index={i} count={draft.stops.length} open={openStop === s.id} countries={options} vehicle={vehicle}
            fp={fp} hasError={[...bad].some(f => f.startsWith(`stop-${s.id}-`))} departOptional={departDefaultsToReturn(draft, s.id)}
            tripCountries={draft.countries} bias={biasFor(draft.stops, i)}
            onToggle={() => setOpenStop(openStop === s.id ? null : s.id)}
            onChange={patch => setStop(s.id, patch)}
            onMove={d => moveStop(i, d)}
            onDelete={() => set({ stops: draft.stops.filter(x => x.id !== s.id) })} />
        ))}
        <div className="row" style={{ marginBottom: 16 }}>
          <button type="button" className="btn tonal big" onClick={() => addStop('tussenstop')}><Icon name="plus" />{t('stop.overnight')}</button>
          <button type="button" className="btn tonal big" onClick={() => addStop('bestemming')}><Icon name="plus" />{t('stop.destination')}</button>
        </div>

        {id && (
          <div style={{ textAlign: 'center', margin: '24px 0' }}>
            <button type="button" className="btn danger" onClick={() => setConfirmDelete(true)}>{t('edit.deleteTrip')}</button>
          </div>
        )}

        <StickyActions>
          <button type="button" className="btn" onClick={() => nav(-1)}>{t('common.cancel')}</button>
          <button type="button" className="btn filled" onClick={save}>{t('common.save')}</button>
        </StickyActions>
      </Page>

      <Sheet open={pickEarlier} onClose={() => setPickEarlier(false)}>
        <h3>{t('reuse.pickTrip')}</h3>
        <p className="muted" style={{ marginTop: -6 }}>{t('reuse.pickTripHint')}</p>
        <ul className="sheet-list">
          {[...earlier.data].sort((a, b) => (b.depart ?? '').localeCompare(a.depart ?? '')).map(x => (
            <li key={x.id}>
              <button type="button" onClick={() => { setPickEarlier(false); nav(`/trips/${x.id}/kopieren`, { replace: true }); }}>
                <Icon name="copy" />{x.name || t('trips.unnamed')}{x.depart ? ` · ${fmtLocalDate(x.depart)} ${x.depart.slice(0, 4)}` : ''}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>

      <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)}>
        <h3>{t('edit.deleteTripQ')}</h3>
        <p className="muted">{t('edit.deleteTripText')}</p>
        <div className="sheet-actions">
          <button className="btn" onClick={() => setConfirmDelete(false)}>{t('common.cancel')}</button>
          <button className="btn filled" style={{ background: 'var(--c-bad)' }} onClick={() => {
            background(deleteTrip(g, id!), e => alert(e.message));
            nav('/', { replace: true });
          }}>{t('common.delete')}</button>
        </div>
      </Sheet>
    </>
  );
}

function StopCard({ stop, index, count, open, countries, vehicle, fp, hasError, departOptional, tripCountries, bias, onToggle, onChange, onMove, onDelete }: {
  stop: Stop; index: number; count: number; open: boolean; countries: { code: string; name: string }[]; vehicle: Vehicle | null;
  /** Field id + error state, by field name. */ fp(field: string): ReturnType<typeof fieldProps>;
  /** A field in this stop has an error (marks the card, also when collapsed). */ hasError: boolean;
  /** Final destination: an empty departure means "at the return-home time". */ departOptional: boolean;
  /** Ranks search results (not sent). */ tripCountries: string[];
  /** Rounded location of the previous stop: search bias (never home). */ bias: GeoPoint | null;
  onToggle(): void; onChange(p: Partial<Stop>): void; onMove(d: -1 | 1): void; onDelete(): void;
}) {
  const t = useT();
  const [locText, setLocText] = useState('');
  const parsed = locText ? parseLocation(locText) : null;
  return (
    <div className={hasError ? 'stop-card has-error' : 'stop-card'}>
      <header onClick={onToggle} role="button" aria-expanded={open}>
        <Icon name={stop.type === 'bestemming' ? 'pin' : 'map'} />
        <div className="grow">
          <div style={{ fontWeight: 500 }}>{stop.name || t('trips.stopN', { n: index + 1 })}</div>
          <div className="hint">{stop.type === 'bestemming' ? t('stop.destination') : t('stop.overnight')}{stop.arrive ? ` · ${stop.arrive.replace('T', ' ')}` : ''}</div>
        </div>
        <button type="button" className="icon-btn" aria-label={t('edit.up')} disabled={index === 0} onClick={e => { e.stopPropagation(); onMove(-1); }}>↑</button>
        <button type="button" className="icon-btn" aria-label={t('edit.down')} disabled={index === count - 1} onClick={e => { e.stopPropagation(); onMove(1); }}>↓</button>
      </header>
      {open && (
        <div className="body">
          <div className="field">
            <span className="l">{t('stop.type')}</span>
            <div className="chips">
              {(['tussenstop', 'bestemming'] as StopType[]).map(k => (
                <button type="button" key={k} className="chip" aria-pressed={stop.type === k} onClick={() => onChange({ type: k })}>{k === 'tussenstop' ? t('stop.overnightOne') : t('stop.destination')}</button>
              ))}
            </div>
          </div>
          <Field label={t('common.name')}><input {...fp(`stop-${stop.id}-name`)} value={stop.name} onChange={e => onChange({ name: e.target.value })} placeholder={t('stop.namePh')} /></Field>
          <div className="grid2">
            <Field label={t('stop.place')}><input value={stop.place ?? ''} onChange={e => onChange({ place: e.target.value || undefined })} /></Field>
            <Field label={t('stop.country')}>
              <select value={stop.country ?? ''} onChange={e => onChange({ country: e.target.value || undefined })}>
                <option value="">—</option>
                {countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid2 dates">
            <Field label={t('stop.arrive')}><input {...fp(`stop-${stop.id}-arrive`)} type="datetime-local" value={stop.arrive} onChange={e => onChange({ arrive: e.target.value })} /></Field>
            <Field label={t('edit.depart')} hint={departOptional ? t('stop.departLastHint') : undefined}>
              <input {...fp(`stop-${stop.id}-depart`)} type="datetime-local" value={stop.depart} min={stop.arrive || undefined} onChange={e => onChange({ depart: e.target.value })} />
            </Field>
          </div>
          <PlaceSearch label={t('place.search')} hint={t('place.stopHint')} bias={bias} countries={tripCountries}
            onPick={p => onChange(stopPatchFor(p, stop, countries.map(c => c.code)))} />
          <div className="place-loc" aria-live="polite">
            <span className="grow">
              <span className="l">{t('stop.location')}: </span>
              {stop.location
                ? <span className="loc-ok"><span>{t('place.coords', { lat: stop.location.lat, lng: stop.location.lng })}</span> · <a href={osmLink(stop.location)} target="_blank" rel="noreferrer">{t('place.viewOnMap')}</a></span>
                : <span className="muted">{t('place.none')} {t('stop.locationHint')}</span>}
            </span>
            {stop.location && <button type="button" className="btn text" onClick={() => { onChange({ location: undefined }); setLocText(''); }}>{t('stop.locationClear')}</button>}
          </div>
          <details className="sub">
            <summary>{t('place.manual')}</summary>
            <Field label={t('stop.location')}>
              <input value={locText} placeholder={t('stop.locationPh')} inputMode="url"
                onChange={e => {
                  setLocText(e.target.value);
                  const p = parseLocation(e.target.value);
                  if (p) { onChange({ location: { ...p, radiusM: stop.location?.radiusM ?? 300 } }); haptic(); }
                }} />
            </Field>
            {locText && !parsed && <p className="hint" style={{ marginTop: -10 }}>{t('stop.locationBad')}</p>}
          </details>

          <details className="sub">
            <summary>{t('stop.site')}</summary>
            <SiteFactsForm site={stop.site ?? {}} onChange={site => onChange({ site })} />
            <HeatingChoice stop={stop} vehicle={vehicle} onChange={heating => onChange({ heating })} />
          </details>

          <div className="sheet-actions">
            <button type="button" className="btn danger" onClick={onDelete}>{t('stop.delete')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function SiteFactsForm({ site, onChange }: { site: SiteFacts; onChange(s: SiteFacts): void }) {
  const set = (p: Partial<SiteFacts>) => onChange({ ...site, ...p });
  const bx = site.bottleExchange;
  const t = useT();
  const [q, setQ] = useState('');
  return (
    <div style={{ paddingTop: 8 }}>
      <Field label={t('site.kind')}>
        <select value={site.kind ?? ''} onChange={e => set({ kind: (e.target.value || undefined) as SiteFacts['kind'] })}>
          <option value="">—</option><option value="camping">{t('site.camping')}</option><option value="camperplaats">{t('site.aire')}</option>
        </select>
      </Field>
      <div className="grid2">
        <Field label={t('site.amps')}><NumberInput value={site.amps} onChange={amps => set({ amps })} placeholder={t('site.ampsPh')} /></Field>
        <Field label={t('site.plug')}>
          <select value={site.plug ?? ''} onChange={e => set({ plug: (e.target.value || undefined) as SiteFacts['plug'] })}>
            <option value="">—</option><option value="cee">{t('site.cee')}</option><option value="schuko">Schuko</option><option value="onbekend">{t('common.unknown')}</option>
          </select>
        </Field>
      </div>
      <TriState label={t('site.metered')} value={site.metered} onChange={metered => set({ metered })} />
      {site.metered && <Field label={t('site.kwh')}><NumberInput value={site.pricePerKwh} onChange={pricePerKwh => set({ pricePerKwh })} /></Field>}
      <TriState label={t('site.water')} value={site.waterAtPitch} onChange={waterAtPitch => set({ waterAtPitch })} />
      <TriState label={t('site.waterWinter')} value={site.waterAtPitchWinter} onChange={waterAtPitchWinter => set({ waterAtPitchWinter })} />
      <TriState label={t('site.drain')} value={site.drainAtPitch} onChange={drainAtPitch => set({ drainAtPitch })} />
      <Field label={t('site.drainNote')}><input value={site.drainNote ?? ''} onChange={e => set({ drainNote: e.target.value || undefined })} placeholder={t('site.drainNotePh')} /></Field>
      <TriState label={t('site.pitchGas')} value={site.pitchGas} onChange={pitchGas => set({ pitchGas })} />
      <div className="field">
        <span className="l">{t('site.exchange')}</span>
        <div className="chips">
          <button type="button" className="chip" aria-pressed={!!bx?.steel} onClick={() => set({ bottleExchange: { steel: !bx?.steel, alu: !!bx?.alu, sizesKg: bx?.sizesKg } })}>{t('gas.steel')}</button>
          <button type="button" className="chip" aria-pressed={!!bx?.alu} onClick={() => set({ bottleExchange: { steel: !!bx?.steel, alu: !bx?.alu, sizesKg: bx?.sizesKg } })}>{t('gas.alu')}</button>
        </div>
      </div>
      {(bx?.steel || bx?.alu) && (
        <Field label={t('site.sizes')}>
          <input inputMode="decimal" defaultValue={bx.sizesKg?.join(', ') ?? ''} onBlur={e => {
            const sizes = e.target.value.split(/[,; ]+/).map(Number).filter(n => n > 0);
            set({ bottleExchange: { ...bx, sizesKg: sizes.length ? sizes : undefined } });
          }} />
        </Field>
      )}
      <Field label={t('site.skiBus')}><input value={site.skiBus ?? ''} onChange={e => set({ skiBus: e.target.value || undefined })} placeholder={t('site.skiBusPh')} /></Field>
      <div className="grid2">
        <Field label={t('site.touristTax')}><NumberInput value={site.touristTaxPerAdultNight} onChange={touristTaxPerAdultNight => set({ touristTaxPerAdultNight })} /></Field>
        <div />
        <Field label={t('site.checkIn')}><input type="time" value={site.checkIn ?? ''} onChange={e => set({ checkIn: e.target.value || undefined })} /></Field>
        <Field label={t('site.checkOut')}><input type="time" value={site.checkOut ?? ''} onChange={e => set({ checkOut: e.target.value || undefined })} /></Field>
      </div>
      <Field label={t('site.notes')}><textarea rows={3} value={site.notes ?? ''} onChange={e => set({ notes: e.target.value || undefined })} /></Field>
      <div className="field">
        <span className="l">{t('site.questions')}</span>
        {(site.questions ?? []).length > 0 && (
          <ul className="order-list">
            {(site.questions ?? []).map((x, i) => (
              <li key={`${i}-${x}`}>
                <span className="grow">{x}</span>
                <button type="button" className="icon-btn" aria-label={t('site.questionDelete')} onClick={() => set({ questions: site.questions!.filter((_, j) => j !== i) })}><Icon name="close" /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input style={{ flex: 1 }} value={q} onChange={e => setQ(e.target.value)} placeholder={t('site.questionNew')}
            onKeyDown={e => { if (e.key === 'Enter' && q.trim()) { e.preventDefault(); set({ questions: [...(site.questions ?? []), q.trim()] }); setQ(''); } }} />
          <button type="button" className="icon-btn" aria-label={t('site.questionAdd')} disabled={!q.trim()} onClick={() => { set({ questions: [...(site.questions ?? []), q.trim()] }); setQ(''); }}><Icon name="plus" /></button>
        </div>
      </div>
    </div>
  );
}

const HEATING: { id: HeatingMode; label: Key }[] = [
  { id: 'gas', label: 'heat.gas' }, { id: 'gas-elektrisch', label: 'heat.gasElectric' }, { id: 'elektrisch', label: 'heat.electric' },
];

/** Heating mode at the stop (only for a Combi E): drives the gas estimate. Unset = derived from the amps. */
function HeatingChoice({ stop, vehicle, onChange }: { stop: Stop; vehicle: Vehicle | null; onChange(h: HeatingMode | undefined): void }) {
  const t = useT();
  if (!electricStepsW(vehicle).length) return null;
  const derived = heatingModeOf({ ...stop, heating: undefined }, vehicle);
  const w = electricW(stop, vehicle);
  return (
    <div className="field">
      <span className="l">{t('heat.title')}</span>
      <div className="chips">
        {HEATING.map(h => (
          <button type="button" key={h.id} className="chip" aria-pressed={(stop.heating ?? derived) === h.id}
            onClick={() => onChange(stop.heating === h.id ? undefined : h.id)}>{t(h.label)}</button>
        ))}
      </div>
      <span className="hint">
        {stop.heating ? t('heat.manual') : t('heat.auto')}
        {` ${w > 0 ? t('heat.upTo', { w }) : t('heat.tooLittle')}`}
        {stop.site?.pitchGas ? ` ${t('heat.grid')}` : ''}
      </span>
    </div>
  );
}
