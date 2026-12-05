import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useSession } from '../../app/session';
import { AppBar, Empty, Icon, Note, Page, Sheet, haptic } from '../../ui';
import type { Assignee, Check, ListItem } from '../../model/types';
import { PRE_TRIP_KINDS, isArrival, isDeparture, momentKey, momentLabel, parseMomentKey, scheduleByKey, stopOf, tripTimezone } from '../../engine';
import { addCustom, deleteCustom, setAssignment, setCheck, setClaim, useMembers, useProfiles } from './data';
import { AssigneeChip, Field, Progress, StickyActions, Switch } from './components';
import { fmtWhen, visibleFor, type Filter } from './tripUtils';
import { useTripModel } from './useTripModel';
import { WeatherBanner } from './weather';
import { TripMaintenanceNote } from './maintenance';
import { warningsForMoment } from '../../model/weather';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'mine', label: 'Mijn taken' }, { id: 'profiles', label: 'Mijn profielen' }, { id: 'all', label: 'Alles' },
];

export function MomentScreen() {
  const { id, momentKey: mk = '' } = useParams();
  const { groupId: g, group, user, me } = useSession();
  const m = useTripModel(g, id, group?.timezone);
  const profiles = useProfiles(g);
  const members = useMembers(g);
  const [filter, setFilter] = useState<Filter>('all');
  const [pending, setPending] = useState<Record<string, Partial<Check>>>({});
  const [assignFor, setAssignFor] = useState<ListItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [confirmDel, setConfirmDel] = useState<{ id: string; text: string } | null>(null);

  const ref = useMemo(() => parseMomentKey(mk), [mk]);
  const list = m.input ? m.listFor(ref) : [];

  // "Klaar" action from a push notification opens this screen with ?done=<checkId> (the service worker can't write).
  const [params, setParams] = useSearchParams();
  const doneParam = params.get('done');
  useEffect(() => {
    if (!doneParam || !g || !m.trip || !user) return;
    const hit = list.find(l => l.checkId === doneParam);
    if (hit && !m.checkMap[hit.checkId]?.done) {
      setCheck(g, m.trip.id, hit.checkId, true, { uid: user.uid, name: me?.name || user.displayName || 'Iemand' }).then(() => haptic());
    }
    if (hit || !m.loading) setParams(p => { p.delete('done'); return p; }, { replace: true });
  }, [doneParam, g, m.trip, m.loading, list, m.checkMap, user, me, setParams]);

  // Drop optimistic overrides once Firestore reflects them.
  useEffect(() => {
    setPending(p => {
      const next: Record<string, Partial<Check>> = {};
      for (const [k, v] of Object.entries(p)) {
        const live = m.checkMap[k];
        const synced = Object.entries(v).every(([f, x]) => (live as unknown as Record<string, unknown> | undefined)?.[f] === x);
        if (!synced) next[k] = v;
      }
      return Object.keys(next).length === Object.keys(p).length ? p : next;
    });
  }, [m.checkMap]);

  if (!g) return null;
  if (m.loading) return <><AppBar title="Checklist" back /><Page><Empty>Laden…</Empty></Page></>;
  if (!m.trip) return <><AppBar title="Checklist" back="/" /><Page><Empty>Deze trip bestaat niet (meer).</Empty></Page></>;
  const trip = m.trip;
  const stop = stopOf(trip, ref);
  if (ref.stopId && !stop) return <><AppBar title="Checklist" back={`/trips/${trip.id}`} /><Page><Empty>Deze stop bestaat niet meer.</Empty></Page></>;

  const uid = user?.uid ?? '';
  const myName = me?.name || user?.displayName || 'Iemand';
  const mine = { uid, profiles: me?.profiles ?? [] };
  const checkOf = (l: ListItem): Partial<Check> => ({ ...m.checkMap[l.checkId], ...pending[l.checkId] });
  const tz = tripTimezone(trip, group);
  const sched = scheduleByKey(m.sched).get(momentKey(ref));

  const doneCount = list.filter(l => checkOf(l).done).length;
  const visible = list.filter(l => visibleFor(filter, l.assignee, checkOf(l).claimedBy, mine));
  const openMandatory = list.filter(l => l.mandatoryPair && !checkOf(l).done).length;

  const optimistic = (cid: string, patch: Partial<Check>, write: Promise<unknown>) => {
    setPending(p => ({ ...p, [cid]: { ...p[cid], ...patch } }));
    write.catch(e => {
      setPending(p => { const n = { ...p }; delete n[cid]; return n; });
      alert(`Opslaan mislukt: ${e.message}`);
    });
  };
  const toggle = (l: ListItem) => {
    const done = !checkOf(l).done;
    haptic(done ? 15 : 8);
    const patch: Partial<Check> = done ? { done, by: uid, byName: myName } : { done, by: null, byName: '' };
    optimistic(l.checkId, patch, setCheck(g, trip.id, l.checkId, done, { uid, name: myName }));
  };
  const claim = (l: ListItem, on: boolean) => {
    haptic();
    optimistic(l.checkId, { claimedBy: on ? uid : null, claimedName: on ? myName : null }, setClaim(g, trip.id, l.checkId, on ? { uid, name: myName } : null));
  };
  const assign = (l: ListItem, a: Assignee | null) => {
    haptic();
    setAssignFor(null);
    setAssignment(g, trip.id, l.item.key, a).catch(e => alert(`Opslaan mislukt: ${e.message}`));
  };

  return (
    <>
      <AppBar title={momentLabel(ref, trip)} back={`/trips/${trip.id}`} />
      <Page>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="muted">{sched ? fmtWhen(sched.at, tz) : ''}</span>
          <b aria-live="polite">{doneCount}/{list.length} klaar</b>
        </div>
        <Progress done={doneCount} total={list.length} />
        {isDeparture(ref.kind) && <WeatherBanner warnings={warningsForMoment(m.weather, momentKey(ref))} trip={trip} />}
        {PRE_TRIP_KINDS.includes(ref.kind) && <TripMaintenanceNote trip={trip} vehicle={m.input?.vehicle ?? null} />}
        {openMandatory > 0 && <Note kind="bad"><b>{openMandatory} {openMandatory === 1 ? 'ding staat' : 'dingen staan'} nog buiten.</b> Eerst terugpakken, dan pas wegrijden.</Note>}
        {stop && isArrival(ref.kind) && (stop.site?.notes || stop.site?.questions?.length) && (
          <Note>
            {stop.site?.notes && <div>{stop.site.notes}</div>}
            {!!stop.site?.questions?.length && <div><b>Vragen aan de camping:</b><ul className="errors">{stop.site.questions.map(q => <li key={q}>{q}</li>)}</ul></div>}
          </Note>
        )}

        <div className="chips filter-chips" role="group" aria-label="Filter">
          {FILTERS.map(f => <button key={f.id} className="chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>)}
        </div>

        {list.length === 0 && <Empty>Niets te doen op dit moment.</Empty>}
        {list.length > 0 && visible.length === 0 && <Empty>Niets voor jou hier. Kies <b>Alles</b> om de hele lijst te zien.</Empty>}

        <div role="list">
          {visible.map(l => {
            const c = checkOf(l);
            const done = !!c.done;
            const claimedByMe = !!c.claimedBy && c.claimedBy === uid;
            const customId = l.own && l.item.key.startsWith('eigen-') && !l.item.key.endsWith('-terug') ? l.item.key.slice('eigen-'.length) : null;
            return (
              <div role="listitem" key={l.checkId} className={`item ${done ? 'done' : ''} ${l.mandatoryPair ? 'mandatory' : ''} ${l.item.when?.weather ? 'weather' : ''}`}>
                <button className="tick" role="checkbox" aria-checked={done} aria-label={l.item.text} onClick={() => toggle(l)}>
                  <span className="box">{done && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>}</span>
                </button>
                <div className="main">
                  <div className="txt" onClick={() => toggle(l)}>{l.item.text}</div>
                  {l.item.detail && <div className="detail">{l.item.detail}</div>}
                  {done && c.byName && <div className="byline">Gedaan door {c.byName}{c.at ? ` · ${fmtWhen(c.at, tz)}` : ''}</div>}
                  <div className="meta">
                    {l.mandatoryPair && <span className="badge pair">Terugpakken!</span>}
                    {l.item.urgent && !l.mandatoryPair && !done && <span className="badge urgent">Belangrijk</span>}
                    {l.item.when?.weather && <span className="badge weather">Weerbericht</span>}
                    <AssigneeChip a={l.assignee} profiles={profiles} members={members} onClick={() => setAssignFor(l)} />
                    {!done && (c.claimedBy && !claimedByMe
                      ? <span className="byline"><Icon name="hand" size={14} /> {c.claimedName ?? 'Iemand'} doet het</span>
                      : <button className={`s-chip ${claimedByMe ? 'on' : ''}`} onClick={() => claim(l, !claimedByMe)}>
                          <Icon name="hand" size={16} />{claimedByMe ? 'Jij doet het' : 'Ik doe het'}
                        </button>)}
                    {l.item.topic && <Link className="s-chip" to={`/gids/${l.item.topic}`}><Icon name="info" size={16} />Uitleg</Link>}
                    {customId && <button className="s-chip" aria-label="Eigen item verwijderen" onClick={() => setConfirmDel({ id: customId, text: l.item.text })}><Icon name="close" size={16} /></button>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <StickyActions>
          <button className="btn tonal" onClick={() => setAdding(true)}><Icon name="plus" />Eigen item</button>
        </StickyActions>
      </Page>

      <Sheet open={!!assignFor} onClose={() => setAssignFor(null)}>
        {assignFor && <AssignSheet l={assignFor} trip={trip.assignments} profiles={profiles} members={members} onPick={a => assign(assignFor, a)} />}
      </Sheet>

      <Sheet open={!!confirmDel} onClose={() => setConfirmDel(null)}>
        <h3>Eigen item verwijderen?</h3>
        <p className="muted">{confirmDel?.text}</p>
        <div className="sheet-actions">
          <button className="btn" onClick={() => setConfirmDel(null)}>Annuleren</button>
          <button className="btn filled" style={{ background: 'var(--c-bad)' }} onClick={() => {
            if (confirmDel) deleteCustom(g, trip.id, confirmDel.id).catch(e => alert(e.message));
            setConfirmDel(null);
          }}>Verwijderen</button>
        </div>
      </Sheet>

      <Sheet open={adding} onClose={() => setAdding(false)}>
        {adding && <AddItemSheet profiles={profiles} canPair={!isDeparture(ref.kind) && ref.kind !== 'thuis'}
          onCancel={() => setAdding(false)}
          onAdd={(text, profile, pairText) => {
            haptic();
            setAdding(false);
            addCustom(g, trip.id, {
              moment: ref.kind, text, profile, ...(pairText ? { pairText } : {}), ...(ref.stopId ? { stopId: ref.stopId } : {}),
              created: Date.now(), createdBy: uid,
            }).catch(e => alert(`Opslaan mislukt: ${e.message}`));
          }} />}
      </Sheet>
    </>
  );
}

function AssignSheet({ l, trip, profiles, members, onPick }: {
  l: ListItem; trip: Record<string, Assignee>; profiles: { id: string; name: string; color: string }[];
  members: { uid: string; name: string }[]; onPick(a: Assignee | null): void;
}) {
  const cur = l.assignee;
  const isCur = (a: Assignee) => (a.type === cur.type) && (a.type === 'profile' ? a.id === (cur as { id: string }).id : a.uid === (cur as { uid: string }).uid);
  const def = profiles.find(p => p.id === l.item.profile)?.name ?? l.item.profile;
  return (
    <>
      <h3>Wie doet dit?</h3>
      <p className="muted" style={{ marginTop: -6 }}>{l.item.text}</p>
      <ul className="sheet-list">
        {trip[l.item.key] && <li><button onClick={() => onPick(null)}><Icon name="swap" />Terug naar standaard ({def})</button></li>}
        <li className="sub">Profielen</li>
        {profiles.map(p => (
          <li key={p.id}><button aria-current={isCur({ type: 'profile', id: p.id })} onClick={() => onPick({ type: 'profile', id: p.id })}>
            <span className="a-chip" style={{ border: 0, padding: 0 }}><span className="sw" style={{ background: p.color }}><Icon name="people" size={13} /></span></span>{p.name}
          </button></li>
        ))}
        {members.length > 0 && <li className="sub">Personen</li>}
        {members.map(mb => (
          <li key={mb.uid}><button aria-current={isCur({ type: 'member', uid: mb.uid })} onClick={() => onPick({ type: 'member', uid: mb.uid })}>
            <span className="a-chip" style={{ border: 0, padding: 0 }}><span className="sw" style={{ background: 'var(--c-secondary)' }}>{mb.name.slice(0, 1).toUpperCase()}</span></span>{mb.name}
          </button></li>
        ))}
      </ul>
      <p className="hint">Geldt voor dit item tijdens de hele trip.</p>
    </>
  );
}

function AddItemSheet({ profiles, canPair, onAdd, onCancel }: {
  profiles: { id: string; name: string }[]; canPair: boolean; onCancel(): void;
  onAdd(text: string, profile: string, pairText?: string): void;
}) {
  const [text, setText] = useState('');
  const [profile, setProfile] = useState('iedereen');
  const [pair, setPair] = useState(false);
  const [pairText, setPairText] = useState('');
  const ok = !!text.trim();
  return (
    <form onSubmit={e => { e.preventDefault(); if (ok) onAdd(text.trim(), profile, pair ? (pairText.trim() || `${text.trim()}: terugpakken`) : undefined); }}>
      <h3>Eigen item</h3>
      <Field label="Wat moet er gebeuren?"><input value={text} onChange={e => setText(e.target.value)} autoFocus placeholder="Bv. fietsslot aan het hek" /></Field>
      <Field label="Voor wie">
        <select value={profile} onChange={e => setProfile(e.target.value)}>
          {profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      {canPair && <Switch label="Ook terugpakken bij vertrek" hint="Komt verplicht terug op de vertreklijst als je het hier afvinkt." checked={pair} onChange={setPair} />}
      {canPair && pair && (
        <Field label="Tekst bij vertrek"><input value={pairText} onChange={e => setPairText(e.target.value)} placeholder={text ? `${text}: terugpakken` : 'Bv. fietsslot van het hek halen'} /></Field>
      )}
      <div className="sheet-actions">
        <button type="button" className="btn" onClick={onCancel}>Annuleren</button>
        <button type="submit" className="btn filled" disabled={!ok}>Toevoegen</button>
      </div>
    </form>
  );
}
