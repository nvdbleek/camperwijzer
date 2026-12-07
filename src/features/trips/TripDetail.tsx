import { useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSession } from '../../app/session';
import { AppBar, Empty, Icon, Note, Page, Sheet, haptic } from '../../ui';
import type { MomentRef, Trip } from '../../model/types';
import { currentMoment, momentKey, PRE_TRIP_KINDS, scheduleByKey, tripTimezone } from '../../engine';
import { useT } from '../../i18n';
import { momentTitle } from '../../i18n/format';
import { rich } from '../../i18n/rich';
import { setPhase } from './data';
import { ProgressPill, RouteChips, StickyActions } from './components';
import { countryName } from './countries';
import { allPhases, fmtLocalDate, fmtWhen, isUnderway, nextPhaseStep, phaseLabel, samePhase } from './tripUtils';
import { BreakdownCard } from './BreakdownCard';
import { useTripModel } from './useTripModel';
import { GasCard } from './GasCard';
import { LoadCard } from './LoadCard';
import { tempsFromWeather } from '../../engine/gas';
import { WeatherCard } from './weather';
import { RestrictionsCard } from './RestrictionsCard';
import { ShoppingCard } from './ShoppingCard';
import { TripDocsCard } from '../documents/TripDocsCard';
import { TripMaintenanceNote } from './maintenance';
import { SuppliesCard } from '../supplies/SuppliesCard';
import { background } from '../../lib/sync';

export function TripDetail() {
  const { id } = useParams();
  const { groupId: g, group, user, me } = useSession();
  const t = useT();
  const m = useTripModel(g, id, group?.timezone);
  const [phaseSheet, setPhaseSheet] = useState(false);
  const [now] = useState(() => Date.now());
  // Forecast temperatures feed the gas estimate (falls back to season defaults without weather).
  const gasTemps = useMemo(() => (m.trip ? tempsFromWeather(m.trip, m.weather) : undefined), [m.trip, m.weather]);

  if (!g) return null;
  if (m.loading) return <><AppBar title={t('trips.trip')} back="/" /><Page><Empty>{t('common.loading')}</Empty></Page></>;
  if (!m.trip) return <><AppBar title={t('trips.trip')} back="/" /><Page><Empty>{m.error ? t('trips.loadError', { error: m.error }) : t('trips.notFound')}</Empty></Page></>;
  const trip = m.trip;
  const tz = tripTimezone(trip, group);
  const byKey = scheduleByKey(m.sched);
  const current = currentMoment(trip, now);
  const currentKey = current ? momentKey(current) : '';
  const step = nextPhaseStep(trip);

  const go = (phase: Trip['phase'], event: { stopId: string; kind: 'enter' | 'exit' } | null) => {
    haptic(20);
    // Not awaited: offline Firestore queues the write and the phase shows at once (DESIGN §8).
    background(setPhase(g, trip, phase, event, user?.uid ?? null), e => alert(t('common.saveFailed', { msg: e.message })));
  };

  // Group the timeline: preparation, each stop, home.
  const groups: { key: string; title: ReactNode; refs: MomentRef[] }[] = [];
  for (const ref of m.moments) {
    const gk = PRE_TRIP_KINDS.includes(ref.kind) ? 'pre' : ref.stopId ?? 'home';
    let grp = groups.find(x => x.key === gk);
    if (!grp) {
      const stop = trip.stops.find(s => s.id === ref.stopId);
      const title = gk === 'pre' ? <><Icon name="bag" size={18} />{t('phase.prep')}</>
        : stop ? <><Icon name={stop.type === 'bestemming' ? 'pin' : 'map'} size={18} />{stop.name}{stop.country ? ` · ${countryName(stop.country)}` : ''}</>
          : <><Icon name="van" size={18} />{t('trips.home')}</>;
      grp = { key: gk, title, refs: [] };
      groups.push(grp);
    }
    grp.refs.push(ref);
  }

  return (
    <>
      <AppBar title={trip.name || t('trips.trip')} back="/" actions={<>
        {me?.role !== 'kind' && <Link to={`/trips/${trip.id}/kopieren`} className="icon-btn" aria-label={t('reuse.copy')} style={{ color: 'inherit' }}><Icon name="copy" /></Link>}
        <Link to={`/trips/${trip.id}/bewerken`} className="icon-btn" aria-label={t('trips.edit')} style={{ color: 'inherit' }}><Icon name="edit" /></Link>
      </>} />
      <Page>
        {isUnderway(trip, now) && <BreakdownCard vehicle={m.input?.vehicle ?? null} docs={!!me && me.role !== 'kind'} />}
        <div className="trip-hero">
          <span className="phase"><Icon name="trips" size={16} />{phaseLabel(trip)}</span>
          <div className="dates">
            {fmtLocalDate(trip.depart)} – {fmtLocalDate(trip.returnHome)} · {t('trips.adultsShort', { count: trip.people.adults })}{trip.people.children ? `, ${t('trips.childrenShort', { count: trip.people.children })}` : ''}
            {trip.ski ? ` · ${t('trips.ski')}` : ''}
          </div>
          <RouteChips countries={trip.countries} />
          {current && (
            <Link to={`/trips/${trip.id}/${currentKey}`} className="btn filled big" style={{ marginTop: 14, width: '100%', textDecoration: 'none' }}>
              {t('trips.nowMoment', { moment: momentTitle(current, trip) })}
            </Link>
          )}
        </div>
        {!trip.vehicleId && <Note>{rich(t('trips.noVehicle'), { link: c => <Link to={`/trips/${trip.id}/bewerken`}>{c}</Link> })}</Note>}
        {m.vehicleMissing && <Note>{t('trips.vehicleMissing')}</Note>}
        {trip.stops.length === 0 && <Note>{rich(t('trips.noStops'), { link: c => <Link to={`/trips/${trip.id}/bewerken`}>{c}</Link> })}</Note>}

        <TripMaintenanceNote trip={trip} vehicle={m.input?.vehicle ?? null} />
        <GasCard g={g} trip={trip} vehicle={m.input?.vehicle ?? null} tz={tz} temps={gasTemps} />
        <LoadCard g={g} trip={trip} vehicle={m.input?.vehicle ?? null} />
        <WeatherCard trip={trip} weather={m.weather} loading={m.weatherLoading} tz={tz} />
        <RestrictionsCard trip={trip} matches={m.restrictions} />
        <ShoppingCard g={g} tripId={trip.id} />
        <TripDocsCard g={g} trip={trip} adult={!!me && me.role !== 'kind'} />
        {isUnderway(trip, now) && <SuppliesCard trip={trip} />}

        <ol className="timeline" aria-label={t('trips.timeline')}>
          {groups.map(grp => (
            <TimelineGroup key={grp.key} title={grp.title}>
              {grp.refs.map(ref => {
                const k = momentKey(ref);
                const s = byKey.get(k);
                const list = m.listFor(ref);
                const done = list.filter(l => m.checkMap[l.checkId]?.done).length;
                const isCurrent = k === currentKey;
                const cls = [isCurrent && 'current', list.length > 0 && done === list.length && 'complete', s && s.at < now && 'past'].filter(Boolean).join(' ');
                return (
                  <li key={k} className={cls} aria-current={isCurrent ? 'step' : undefined}>
                    <span className="dot" />
                    <Link to={`/trips/${trip.id}/${k}`} className="tl-item">
                      <span className="grow">
                        <div className="t">{momentTitle(ref, trip)}</div>
                        <div className="s">{s ? fmtWhen(s.at, tz) : t('trips.noTime')}</div>
                      </span>
                      <ProgressPill done={done} total={list.length} />
                    </Link>
                  </li>
                );
              })}
            </TimelineGroup>
          ))}
        </ol>

        <StickyActions>
          <button type="button" className="btn" onClick={() => setPhaseSheet(true)}>{t('trips.changePhase')}</button>
          {step && <button type="button" className="btn filled" onClick={() => go(step.phase, step.event)}>{step.label}</button>}
        </StickyActions>
      </Page>

      <Sheet open={phaseSheet} onClose={() => setPhaseSheet(false)}>
        <h3>{t('trips.whereAreYou')}</h3>
        <p className="muted" style={{ marginTop: -6 }}>{t('trips.whereHint')}</p>
        <ul className="sheet-list">
          {allPhases(trip).map(p => (
            <li key={JSON.stringify(p.phase)}>
              <button aria-current={samePhase(p.phase, trip.phase)} onClick={() => { go(p.phase, null); setPhaseSheet(false); }}>
                {samePhase(p.phase, trip.phase) ? <Icon name="check" /> : <span style={{ width: 24 }} />}{p.label}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}

function TimelineGroup({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <>
      <li className="grp" aria-hidden="true"><div className="stop-h">{title}</div></li>
      {children}
    </>
  );
}
