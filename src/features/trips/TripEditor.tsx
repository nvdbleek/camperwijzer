import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSession } from '../../app/session';
import { AppBar, Empty, Icon, Note, Page, SectionHeader, Sheet, haptic } from '../../ui';
import { P } from '../../model/paths';
import type { HeatingMode, SiteFacts, Stop, StopType, Trip, Vehicle } from '../../model/types';
import { DEFAULT_TZ, electricStepsW, electricW, heatingModeOf } from '../../engine';
import { deleteTrip, newId, saveTrip, useTrip, useVehicles } from './data';
import { Counter, Field, NumberInput, StickyActions, Switch, TriState } from './components';
import { countryName, countryOptions } from './countries';
import { mapsLink, parseLocation } from './geo';
import { defaultSeason, newStopId, SEASONS, validateTrip, type TripDraft } from './tripUtils';

const TIMEZONES = ['Europe/Amsterdam', 'Europe/Brussels', 'Europe/Berlin', 'Europe/Vienna', 'Europe/Zurich', 'Europe/Rome', 'Europe/Paris', 'Europe/London', 'Europe/Lisbon', 'Europe/Oslo', 'Europe/Athens'];

function emptyDraft(tz: string): TripDraft {
  return {
    name: '', vehicleId: null, season: defaultSeason(new Date().getMonth() + 1), ski: false, countries: ['NL'],
    people: { adults: 2, children: 0 }, depart: '', returnHome: '', timezone: tz, stops: [],
  };
}

function draftOf(t: Trip): TripDraft {
  return {
    name: t.name ?? '', vehicleId: t.vehicleId ?? null, season: t.season ?? 'winter', ski: !!t.ski, countries: t.countries ?? [],
    people: t.people ?? { adults: 2, children: 0 }, depart: t.depart ?? '', returnHome: t.returnHome ?? '',
    timezone: t.timezone || DEFAULT_TZ, stops: t.stops ?? [],
  };
}

export function TripEditor() {
  const { id } = useParams();
  const nav = useNavigate();
  const { groupId: g, group, user } = useSession();
  const existing = useTrip(g, id);
  const vehicles = useVehicles(g);
  const [draft, setDraft] = useState<TripDraft | null>(id ? null : emptyDraft(group?.timezone || DEFAULT_TZ));
  const [errors, setErrors] = useState<string[]>([]);
  const [openStop, setOpenStop] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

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
  if (id && existing.loading) return <><AppBar title="Trip bewerken" back /><Page><Empty>Laden…</Empty></Page></>;
  if (id && !existing.data) return <><AppBar title="Trip bewerken" back="/" /><Page><Empty>Deze trip bestaat niet (meer).</Empty></Page></>;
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

  const save = () => {
    const errs = validateTrip(draft);
    setErrors(errs);
    if (errs.length) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const base = existing.data;
    const trip: Trip = {
      ...draft,
      name: draft.name.trim(),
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
    saveTrip(g, trip).catch(e => alert(`Opslaan mislukt: ${e.message}`));
    nav(`/trips/${trip.id}`, { replace: true });
  };

  const options = countryOptions();
  const vehicle = vehicles.data.find(v => v.id === draft.vehicleId) ?? null;
  const available = options.filter(c => !draft.countries.includes(c.code));

  return (
    <>
      <AppBar title={id ? 'Trip bewerken' : 'Nieuwe trip'} back />
      <Page>
        {errors.length > 0 && <Note kind="bad"><ul className="errors">{errors.map(e => <li key={e}>{e}</li>)}</ul></Note>}

        <div className="form-card">
          <Field label="Naam"><input value={draft.name} onChange={e => set({ name: e.target.value })} placeholder="Bv. Skivakantie" autoFocus={!id} /></Field>
          <Field label="Voertuig" hint={!vehicles.loading && !vehicles.data.length ? 'Nog geen voertuig. Voeg er een toe onder Meer › Voertuig; tot dan vallen voertuigspecifieke taken weg.' : undefined}>
            <select value={draft.vehicleId ?? ''} onChange={e => set({ vehicleId: e.target.value || null })}>
              <option value="">Geen voertuig</option>
              {vehicles.data.map(v => <option key={v.id} value={v.id}>{v.name || `${v.make} ${v.model}`}</option>)}
            </select>
          </Field>
          <div className="field">
            <span className="l">Seizoen</span>
            <div className="chips">
              {SEASONS.map(s => <button type="button" key={s.id} className="chip" aria-pressed={draft.season === s.id} onClick={() => set({ season: s.id })}>{s.label}</button>)}
            </div>
          </div>
          <Switch label="Skitrip" checked={draft.ski} onChange={ski => set({ ski })} />
        </div>

        <SectionHeader>Wanneer</SectionHeader>
        <div className="form-card">
          <div className="grid2">
            <Field label="Vertrek"><input type="datetime-local" value={draft.depart} onChange={e => set({ depart: e.target.value })} /></Field>
            <Field label="Terug thuis"><input type="datetime-local" value={draft.returnHome} min={draft.depart || undefined} onChange={e => set({ returnHome: e.target.value })} /></Field>
          </div>
          <Field label="Tijdzone" hint="Alle tijden van deze trip gelden in deze tijdzone.">
            <input list="tz-list" value={draft.timezone} onChange={e => set({ timezone: e.target.value })} />
            <datalist id="tz-list">{TIMEZONES.map(t => <option key={t} value={t} />)}</datalist>
          </Field>
        </div>

        <SectionHeader>Wie</SectionHeader>
        <div className="form-card">
          <Counter label="Volwassenen" value={draft.people.adults} min={1} onChange={adults => set({ people: { ...draft.people, adults } })} />
          <Counter label="Kinderen" value={draft.people.children} onChange={children => set({ people: { ...draft.people, children } })} />
        </div>

        <SectionHeader aside="in rijvolgorde">Landen</SectionHeader>
        <div className="form-card">
          {draft.countries.length > 0 && (
            <ol className="order-list">
              {draft.countries.map((c, i) => (
                <li key={c}>
                  <span className="grow"><b>{i + 1}.</b> {countryName(c)} <span className="muted">({c})</span></span>
                  <button type="button" className="icon-btn" aria-label="Omhoog" disabled={i === 0} onClick={() => { const a = [...draft.countries]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; set({ countries: a }); }}>↑</button>
                  <button type="button" className="icon-btn" aria-label="Omlaag" disabled={i === draft.countries.length - 1} onClick={() => { const a = [...draft.countries]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; set({ countries: a }); }}>↓</button>
                  <button type="button" className="icon-btn" aria-label={`${countryName(c)} verwijderen`} onClick={() => set({ countries: draft.countries.filter(x => x !== c) })}><Icon name="close" /></button>
                </li>
              ))}
            </ol>
          )}
          <Field label="Land toevoegen">
            <select value="" onChange={e => e.target.value && set({ countries: [...draft.countries, e.target.value] })}>
              <option value="">Kies een land…</option>
              {available.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </Field>
        </div>

        <SectionHeader aside={`${draft.stops.length}`}>Stops</SectionHeader>
        {draft.stops.length === 0 && <p className="muted" style={{ margin: '0 4px 12px' }}>Voeg de tussenstops en de bestemming toe, in volgorde.</p>}
        {draft.stops.map((s, i) => (
          <StopCard key={s.id} stop={s} index={i} count={draft.stops.length} open={openStop === s.id} countries={options} vehicle={vehicle}
            onToggle={() => setOpenStop(openStop === s.id ? null : s.id)}
            onChange={patch => setStop(s.id, patch)}
            onMove={d => moveStop(i, d)}
            onDelete={() => set({ stops: draft.stops.filter(x => x.id !== s.id) })} />
        ))}
        <div className="row" style={{ marginBottom: 16 }}>
          <button type="button" className="btn tonal big" onClick={() => addStop('tussenstop')}><Icon name="plus" />Tussenstop</button>
          <button type="button" className="btn tonal big" onClick={() => addStop('bestemming')}><Icon name="plus" />Bestemming</button>
        </div>

        {id && (
          <div style={{ textAlign: 'center', margin: '24px 0' }}>
            <button type="button" className="btn danger" onClick={() => setConfirmDelete(true)}>Trip verwijderen</button>
          </div>
        )}

        <StickyActions>
          <button type="button" className="btn" onClick={() => nav(-1)}>Annuleren</button>
          <button type="button" className="btn filled" onClick={save}>Opslaan</button>
        </StickyActions>
      </Page>

      <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)}>
        <h3>Trip verwijderen?</h3>
        <p className="muted">De trip en de planning verdwijnen voor het hele gezin.</p>
        <div className="sheet-actions">
          <button className="btn" onClick={() => setConfirmDelete(false)}>Annuleren</button>
          <button className="btn filled" style={{ background: 'var(--c-bad)' }} onClick={() => {
            deleteTrip(g, id!).catch(e => alert(e.message));
            nav('/', { replace: true });
          }}>Verwijderen</button>
        </div>
      </Sheet>
    </>
  );
}

function StopCard({ stop, index, count, open, countries, vehicle, onToggle, onChange, onMove, onDelete }: {
  stop: Stop; index: number; count: number; open: boolean; countries: { code: string; name: string }[]; vehicle: Vehicle | null;
  onToggle(): void; onChange(p: Partial<Stop>): void; onMove(d: -1 | 1): void; onDelete(): void;
}) {
  const [locText, setLocText] = useState('');
  const parsed = locText ? parseLocation(locText) : null;
  return (
    <div className="stop-card">
      <header onClick={onToggle} role="button" aria-expanded={open}>
        <Icon name={stop.type === 'bestemming' ? 'pin' : 'map'} />
        <div className="grow">
          <div style={{ fontWeight: 500 }}>{stop.name || `Stop ${index + 1}`}</div>
          <div className="hint">{stop.type === 'bestemming' ? 'Bestemming' : 'Tussenstop'}{stop.arrive ? ` · ${stop.arrive.replace('T', ' ')}` : ''}</div>
        </div>
        <button type="button" className="icon-btn" aria-label="Omhoog" disabled={index === 0} onClick={e => { e.stopPropagation(); onMove(-1); }}>↑</button>
        <button type="button" className="icon-btn" aria-label="Omlaag" disabled={index === count - 1} onClick={e => { e.stopPropagation(); onMove(1); }}>↓</button>
      </header>
      {open && (
        <div className="body">
          <div className="field">
            <span className="l">Type</span>
            <div className="chips">
              {(['tussenstop', 'bestemming'] as StopType[]).map(t => (
                <button type="button" key={t} className="chip" aria-pressed={stop.type === t} onClick={() => onChange({ type: t })}>{t === 'tussenstop' ? 'Tussenstop (1 nacht)' : 'Bestemming'}</button>
              ))}
            </div>
          </div>
          <Field label="Naam"><input value={stop.name} onChange={e => onChange({ name: e.target.value })} placeholder="Naam van de camping of camperplaats" /></Field>
          <div className="grid2">
            <Field label="Plaats"><input value={stop.place ?? ''} onChange={e => onChange({ place: e.target.value || undefined })} /></Field>
            <Field label="Land">
              <select value={stop.country ?? ''} onChange={e => onChange({ country: e.target.value || undefined })}>
                <option value="">—</option>
                {countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Aankomst"><input type="datetime-local" value={stop.arrive} onChange={e => onChange({ arrive: e.target.value })} /></Field>
            <Field label="Vertrek"><input type="datetime-local" value={stop.depart} min={stop.arrive || undefined} onChange={e => onChange({ depart: e.target.value })} /></Field>
          </div>
          <Field label="Locatie" hint={stop.location
            ? <span className="loc-ok">Ingesteld: {stop.location.lat}, {stop.location.lng} · <a href={mapsLink(stop.location)} target="_blank" rel="noreferrer">bekijk op kaart</a></span>
            : 'Nodig voor automatische aankomst- en vertrekmeldingen (fase 2).'}>
            <input value={locText} placeholder="Plak Google Maps-link of coördinaten" inputMode="url"
              onChange={e => {
                setLocText(e.target.value);
                const p = parseLocation(e.target.value);
                if (p) { onChange({ location: { ...p, radiusM: stop.location?.radiusM ?? 300 } }); haptic(); }
              }} />
          </Field>
          {locText && !parsed && <p className="hint" style={{ marginTop: -10 }}>Niet herkend. Korte links (maps.app.goo.gl) eerst openen en de volledige link of de coördinaten kopiëren.</p>}
          {stop.location && <button type="button" className="btn text" onClick={() => { onChange({ location: undefined }); setLocText(''); }}>Locatie wissen</button>}

          <details className="sub">
            <summary>Campinggegevens</summary>
            <SiteFactsForm site={stop.site ?? {}} onChange={site => onChange({ site })} />
            <HeatingChoice stop={stop} vehicle={vehicle} onChange={heating => onChange({ heating })} />
          </details>

          <div className="sheet-actions">
            <button type="button" className="btn danger" onClick={onDelete}>Stop verwijderen</button>
          </div>
        </div>
      )}
    </div>
  );
}

function SiteFactsForm({ site, onChange }: { site: SiteFacts; onChange(s: SiteFacts): void }) {
  const set = (p: Partial<SiteFacts>) => onChange({ ...site, ...p });
  const bx = site.bottleExchange;
  const [q, setQ] = useState('');
  return (
    <div style={{ paddingTop: 8 }}>
      <Field label="Soort plek">
        <select value={site.kind ?? ''} onChange={e => set({ kind: (e.target.value || undefined) as SiteFacts['kind'] })}>
          <option value="">—</option><option value="camping">Camping</option><option value="camperplaats">Camperplaats</option>
        </select>
      </Field>
      <div className="grid2">
        <Field label="Stroom (ampère, 0 = geen)"><NumberInput value={site.amps} onChange={amps => set({ amps })} placeholder="bv. 10" /></Field>
        <Field label="Stekker">
          <select value={site.plug ?? ''} onChange={e => set({ plug: (e.target.value || undefined) as SiteFacts['plug'] })}>
            <option value="">—</option><option value="cee">CEE (blauw)</option><option value="schuko">Schuko</option><option value="onbekend">Onbekend</option>
          </select>
        </Field>
      </div>
      <TriState label="Stroom bemeterd" value={site.metered} onChange={metered => set({ metered })} />
      {site.metered && <Field label="Prijs per kWh (€)"><NumberInput value={site.pricePerKwh} onChange={pricePerKwh => set({ pricePerKwh })} /></Field>}
      <TriState label="Water op de plek" value={site.waterAtPitch} onChange={waterAtPitch => set({ waterAtPitch })} />
      <TriState label="Water op de plek in de winter" value={site.waterAtPitchWinter} onChange={waterAtPitchWinter => set({ waterAtPitchWinter })} />
      <TriState label="Afvalwater op de plek" value={site.drainAtPitch} onChange={drainAtPitch => set({ drainAtPitch })} />
      <Field label="Afvalwater: toelichting"><input value={site.drainNote ?? ''} onChange={e => set({ drainNote: e.target.value || undefined })} placeholder="bv. alleen in bepaalde zones" /></Field>
      <TriState label="Aangesloten op gasnet (gas op de plek)" value={site.pitchGas} onChange={pitchGas => set({ pitchGas })} />
      <div className="field">
        <span className="l">Gasflessen ruilen</span>
        <div className="chips">
          <button type="button" className="chip" aria-pressed={!!bx?.steel} onClick={() => set({ bottleExchange: { steel: !bx?.steel, alu: !!bx?.alu, sizesKg: bx?.sizesKg } })}>Staal</button>
          <button type="button" className="chip" aria-pressed={!!bx?.alu} onClick={() => set({ bottleExchange: { steel: !!bx?.steel, alu: !bx?.alu, sizesKg: bx?.sizesKg } })}>Aluminium</button>
        </div>
      </div>
      {(bx?.steel || bx?.alu) && (
        <Field label="Maten (kg, komma-gescheiden)">
          <input inputMode="decimal" defaultValue={bx.sizesKg?.join(', ') ?? ''} onBlur={e => {
            const sizes = e.target.value.split(/[,; ]+/).map(Number).filter(n => n > 0);
            set({ bottleExchange: { ...bx, sizesKg: sizes.length ? sizes : undefined } });
          }} />
        </Field>
      )}
      <Field label="Skibus"><input value={site.skiBus ?? ''} onChange={e => set({ skiBus: e.target.value || undefined })} placeholder="bv. halte bij de ingang, gratis met gastenkaart" /></Field>
      <div className="grid2">
        <Field label="Toeristenbelasting (€/volw./nacht)"><NumberInput value={site.touristTaxPerAdultNight} onChange={touristTaxPerAdultNight => set({ touristTaxPerAdultNight })} /></Field>
        <div />
        <Field label="Inchecken vanaf"><input type="time" value={site.checkIn ?? ''} onChange={e => set({ checkIn: e.target.value || undefined })} /></Field>
        <Field label="Uitchecken vóór"><input type="time" value={site.checkOut ?? ''} onChange={e => set({ checkOut: e.target.value || undefined })} /></Field>
      </div>
      <Field label="Notities"><textarea rows={3} value={site.notes ?? ''} onChange={e => set({ notes: e.target.value || undefined })} /></Field>
      <div className="field">
        <span className="l">Vragen aan de camping</span>
        {(site.questions ?? []).length > 0 && (
          <ul className="order-list">
            {(site.questions ?? []).map((x, i) => (
              <li key={`${i}-${x}`}>
                <span className="grow">{x}</span>
                <button type="button" className="icon-btn" aria-label="Vraag verwijderen" onClick={() => set({ questions: site.questions!.filter((_, j) => j !== i) })}><Icon name="close" /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input style={{ flex: 1 }} value={q} onChange={e => setQ(e.target.value)} placeholder="Nieuwe vraag"
            onKeyDown={e => { if (e.key === 'Enter' && q.trim()) { e.preventDefault(); set({ questions: [...(site.questions ?? []), q.trim()] }); setQ(''); } }} />
          <button type="button" className="icon-btn" aria-label="Vraag toevoegen" disabled={!q.trim()} onClick={() => { set({ questions: [...(site.questions ?? []), q.trim()] }); setQ(''); }}><Icon name="plus" /></button>
        </div>
      </div>
    </div>
  );
}

const HEATING: { id: HeatingMode; label: string }[] = [
  { id: 'gas', label: 'Gas' }, { id: 'gas-elektrisch', label: 'Gas + elektrisch' }, { id: 'elektrisch', label: 'Elektrisch' },
];

/** Heating mode at the stop (only for a Combi E): drives the gas estimate. Unset = derived from the amps. */
function HeatingChoice({ stop, vehicle, onChange }: { stop: Stop; vehicle: Vehicle | null; onChange(h: HeatingMode | undefined): void }) {
  if (!electricStepsW(vehicle).length) return null;
  const derived = heatingModeOf({ ...stop, heating: undefined }, vehicle);
  const w = electricW(stop, vehicle);
  return (
    <div className="field">
      <span className="l">Stoken op deze stop</span>
      <div className="chips">
        {HEATING.map(h => (
          <button type="button" key={h.id} className="chip" aria-pressed={(stop.heating ?? derived) === h.id}
            onClick={() => onChange(stop.heating === h.id ? undefined : h.id)}>{h.label}</button>
        ))}
      </div>
      <span className="hint">
        {stop.heating ? 'Zelf gekozen; tik nogmaals om het automatisch te laten bepalen.' : 'Automatisch op basis van de ampère.'}
        {w > 0 ? ` Elektrisch tot ${w} W.` : ' Te weinig stroom om elektrisch te stoken.'}
        {stop.site?.pitchGas ? ' Op het gasnet gaan de flessen hier niet open.' : ''}
      </span>
    </div>
  );
}
