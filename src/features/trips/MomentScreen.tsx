import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useSession } from '../../app/session';
import { AppBar, Empty, Icon, Note, Page, Sheet, haptic } from '../../ui';
import type { Assignee, Check, ListItem, MomentKind } from '../../model/types';
import { PRE_TRIP_KINDS, isArrival, isDeparture, momentKey, parseMomentKey, scheduleByKey, stopOf, tripTimezone } from '../../engine';
import { useT, type Key } from '../../i18n';
import { momentTitle } from '../../i18n/format';
import { rich } from '../../i18n/rich';
import { addCustom, deleteCustom, setAssignment, setCheck, setClaim, syncOnce, useMembers, useProfiles } from './data';
import { AssigneeChip, Field, Progress, StickyActions, Switch } from './components';
import { fmtWhen, visibleFor, type Filter } from './tripUtils';
import { useTripModel } from './useTripModel';
import { WeatherBanner } from './weather';
import { TripMaintenanceNote } from './maintenance';
import { LoadNote } from './LoadCard';
import { warningsForMoment } from '../../model/weather';
import { background } from '../../lib/sync';
import { addRecurring, makeRecurring, makeTripOnly } from './recurringData';

/** Moments where a tight or overloaded weight plan is worth a note (packing, leaving). */
const LOAD_NOTE_KINDS: MomentKind[] = ['vooraf-2', 'inpakken', 'vertrek'];

const FILTERS: { id: Filter; label: Key }[] = [
  { id: 'mine', label: 'list.mine' }, { id: 'profiles', label: 'list.myProfiles' }, { id: 'all', label: 'list.all' },
];

export function MomentScreen() {
  const { id, momentKey: mk = '' } = useParams();
  const { groupId: g, group, user, me } = useSession();
  const t = useT();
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
      // Not awaited: offline the server confirmation only comes after reconnecting.
      haptic();
      background(setCheck(g, m.trip.id, hit.checkId, true, { uid: user.uid, name: me?.name || user.displayName || t('common.someone') }),
        e => alert(t('common.saveFailed', { msg: e.message })));
      if (hit.item.once && !hit.own && me?.role !== 'kind') {
        background(syncOnce(g, m.trip, m.input?.vehicle ?? null, hit.item.key, true, user.uid), e => alert(t('common.saveFailed', { msg: e.message })));
      }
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
  if (m.loading) return <><AppBar title={t('list.title')} back /><Page><Empty>{t('common.loading')}</Empty></Page></>;
  if (!m.trip) return <><AppBar title={t('list.title')} back="/" /><Page><Empty>{t('trips.notFound')}</Empty></Page></>;
  const trip = m.trip;
  const stop = stopOf(trip, ref);
  if (ref.stopId && !stop) return <><AppBar title={t('list.title')} back={`/trips/${trip.id}`} /><Page><Empty>{t('list.stopGone')}</Empty></Page></>;

  const uid = user?.uid ?? '';
  const myName = me?.name || user?.displayName || t('common.someone');
  const mine = { uid, profiles: me?.profiles ?? [] };
  const checkOf = (l: ListItem): Partial<Check> => ({ ...m.checkMap[l.checkId], ...pending[l.checkId] });
  const tz = tripTimezone(trip, group);
  const sched = scheduleByKey(m.sched).get(momentKey(ref));

  const doneCount = list.filter(l => checkOf(l).done).length;
  const visible = list.filter(l => visibleFor(filter, l.assignee, checkOf(l).claimedBy, mine));
  const openMandatory = list.filter(l => l.mandatoryPair && !checkOf(l).done).length;

  const optimistic = (cid: string, patch: Partial<Check>, write: Promise<unknown>) => {
    // The tick shows at once; the write is never awaited (offline it only resolves after reconnecting).
    setPending(p => ({ ...p, [cid]: { ...p[cid], ...patch } }));
    background(write, e => {
      setPending(p => { const n = { ...p }; delete n[cid]; return n; });
      alert(t('common.saveFailed', { msg: e.message }));
    });
  };
  const toggle = (l: ListItem) => {
    const done = !checkOf(l).done;
    haptic(done ? 15 : 8);
    const patch: Partial<Check> = done ? { done, by: uid, byName: myName } : { done, by: null, byName: '' };
    optimistic(l.checkId, patch, setCheck(g, trip.id, l.checkId, done, { uid, name: myName }));
    // One-time task: remember it on the camper (or forget it again when unticked on this trip).
    if (l.item.once && !l.own && adult) background(syncOnce(g, trip, m.input?.vehicle ?? null, l.item.key, done, uid), e => alert(t('common.saveFailed', { msg: e.message })));
  };
  const claim = (l: ListItem, on: boolean) => {
    haptic();
    optimistic(l.checkId, { claimedBy: on ? uid : null, claimedName: on ? myName : null }, setClaim(g, trip.id, l.checkId, on ? { uid, name: myName } : null));
  };
  const adult = me?.role !== 'kind';
  /** "Maak vaste taak" / "Alleen deze trip": same id, so the item keeps its ticks (recurringData.ts). */
  const convert = (to: 'recurring' | 'trip', itemId: string) => {
    const src = (to === 'recurring' ? m.input?.custom : m.input?.recurring)?.find(c => c.id === itemId);
    if (!src) return;
    haptic();
    background((to === 'recurring' ? makeRecurring : makeTripOnly)(g, trip.id, src, uid), e => alert(t('common.saveFailed', { msg: e.message })));
  };
  const assign = (l: ListItem, a: Assignee | null) => {
    haptic();
    setAssignFor(null);
    background(setAssignment(g, trip.id, l.item.key, a), e => alert(t('common.saveFailed', { msg: e.message })));
  };

  return (
    <>
      <AppBar title={momentTitle(ref, trip)} back={`/trips/${trip.id}`} />
      <Page>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="muted">{sched ? fmtWhen(sched.at, tz) : ''}</span>
          <b aria-live="polite">{t('list.progress', { done: doneCount, total: list.length })}</b>
        </div>
        <Progress done={doneCount} total={list.length} />
        {isDeparture(ref.kind) && <WeatherBanner warnings={warningsForMoment(m.weather, momentKey(ref))} trip={trip} />}
        {PRE_TRIP_KINDS.includes(ref.kind) && <TripMaintenanceNote trip={trip} vehicle={m.input?.vehicle ?? null} />}
        {LOAD_NOTE_KINDS.includes(ref.kind) && <LoadNote g={g} trip={trip} vehicle={m.input?.vehicle ?? null} />}
        {openMandatory > 0 && <Note kind="bad">{rich(t('list.stillOutside', { count: openMandatory }))}</Note>}
        {stop && isArrival(ref.kind) && (stop.site?.notes || stop.site?.questions?.length) && (
          <Note>
            {stop.site?.notes && <div>{stop.site.notes}</div>}
            {!!stop.site?.questions?.length && <div><b>{t('list.questions')}</b><ul className="errors">{stop.site.questions.map(q => <li key={q}>{q}</li>)}</ul></div>}
          </Note>
        )}

        <div className="chips filter-chips" role="group" aria-label={t('list.filter')}>
          {FILTERS.map(f => <button key={f.id} className="chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{t(f.label)}</button>)}
        </div>

        {list.length === 0 && <Empty>{t('list.nothing')}</Empty>}
        {list.length > 0 && visible.length === 0 && <Empty>{rich(t('list.nothingForYou'))}</Empty>}

        <div role="list">
          {visible.map(l => {
            const c = checkOf(l);
            const done = !!c.done;
            const claimedByMe = !!c.claimedBy && c.claimedBy === uid;
            const ownId = l.own && l.item.key.startsWith('eigen-') && !l.item.key.endsWith('-terug') ? l.item.key.slice('eigen-'.length) : null;
            const customId = ownId && !l.recurring ? ownId : null;
            const recurringId = ownId && l.recurring ? ownId : null;
            return (
              <div role="listitem" key={l.checkId} className={`item ${done ? 'done' : ''} ${l.mandatoryPair ? 'mandatory' : ''} ${l.item.when?.weather ? 'weather' : ''}`}>
                <button className="tick" role="checkbox" aria-checked={done} aria-label={l.item.text} onClick={() => toggle(l)}>
                  <span className="box">{done && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>}</span>
                </button>
                <div className="main">
                  <div className="txt" onClick={() => toggle(l)}>{l.item.text}</div>
                  {l.item.detail && <div className="detail">{l.item.detail}</div>}
                  {done && c.byName && <div className="byline">{t('list.doneBy', { name: c.byName })}{c.at ? ` · ${fmtWhen(c.at, tz)}` : ''}</div>}
                  <div className="meta">
                    {l.mandatoryPair && <span className="badge pair">{t('list.takeBack')}</span>}
                    {l.item.urgent && !l.mandatoryPair && !done && <span className="badge urgent">{t('list.important')}</span>}
                    {l.item.when?.weather && <span className="badge weather">{t('list.weather')}</span>}
                    <AssigneeChip a={l.assignee} profiles={profiles} members={members} onClick={() => setAssignFor(l)} />
                    {!done && (c.claimedBy && !claimedByMe
                      ? <span className="byline"><Icon name="hand" size={14} /> {t('list.someoneDoes', { name: c.claimedName ?? t('common.someone') })}</span>
                      : <button className={`s-chip ${claimedByMe ? 'on' : ''}`} onClick={() => claim(l, !claimedByMe)}>
                          <Icon name="hand" size={16} />{claimedByMe ? t('list.youDo') : t('list.iDo')}
                        </button>)}
                    {l.item.topic && <Link className="s-chip" to={`/gids/${l.item.topic}`}><Icon name="info" size={16} />{t('list.explain')}</Link>}
                    {l.recurring && <span className="badge">{t('reuse.recurringBadge')}</span>}
                    {l.item.once && !l.own && <span className="badge" title={t('list.onceHint')}>{t('list.once')}</span>}
                    {adult && customId && <button className="s-chip" onClick={() => convert('recurring', customId)}><Icon name="swap" size={16} />{t('reuse.makeRecurring')}</button>}
                    {adult && recurringId && <button className="s-chip" onClick={() => convert('trip', recurringId)}><Icon name="swap" size={16} />{t('reuse.onlyThisTrip')}</button>}
                    {customId && <button className="s-chip" aria-label={t('list.deleteOwn')} onClick={() => setConfirmDel({ id: customId, text: l.item.text })}><Icon name="close" size={16} /></button>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <StickyActions>
          <button className="btn tonal" onClick={() => setAdding(true)}><Icon name="plus" />{t('list.ownItem')}</button>
        </StickyActions>
      </Page>

      <Sheet open={!!assignFor} onClose={() => setAssignFor(null)}>
        {assignFor && <AssignSheet l={assignFor} trip={trip.assignments} profiles={profiles} members={members} onPick={a => assign(assignFor, a)} />}
      </Sheet>

      <Sheet open={!!confirmDel} onClose={() => setConfirmDel(null)}>
        <h3>{t('list.deleteOwnQ')}</h3>
        <p className="muted">{confirmDel?.text}</p>
        <div className="sheet-actions">
          <button className="btn" onClick={() => setConfirmDel(null)}>{t('common.cancel')}</button>
          <button className="btn filled" style={{ background: 'var(--c-bad)' }} onClick={() => {
            if (confirmDel) background(deleteCustom(g, trip.id, confirmDel.id), e => alert(e.message));
            setConfirmDel(null);
          }}>{t('common.delete')}</button>
        </div>
      </Sheet>

      <Sheet open={adding} onClose={() => setAdding(false)}>
        {adding && <AddItemSheet profiles={profiles} canPair={!isDeparture(ref.kind) && ref.kind !== 'thuis'} canRecur={adult}
          onCancel={() => setAdding(false)}
          onAdd={(text, profile, pairText, recurring) => {
            haptic();
            setAdding(false);
            if (recurring) {
              // "Bij elke trip": a group task without stop binding (every stop of this type).
              background(addRecurring(g, { moment: ref.kind, text, profile, ...(pairText ? { pairText } : {}), created: Date.now(), createdBy: uid }).written,
                e => alert(t('common.saveFailed', { msg: e.message })));
              return;
            }
            background(addCustom(g, trip.id, {
              moment: ref.kind, text, profile, ...(pairText ? { pairText } : {}), ...(ref.stopId ? { stopId: ref.stopId } : {}),
              created: Date.now(), createdBy: uid,
            }), e => alert(t('common.saveFailed', { msg: e.message })));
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
  const t = useT();
  const def = profiles.find(p => p.id === l.item.profile)?.name ?? l.item.profile;
  return (
    <>
      <h3>{t('list.whoDoes')}</h3>
      <p className="muted" style={{ marginTop: -6 }}>{l.item.text}</p>
      <ul className="sheet-list">
        {trip[l.item.key] && <li><button onClick={() => onPick(null)}><Icon name="swap" />{t('list.backToDefault', { name: def })}</button></li>}
        <li className="sub">{t('list.profiles')}</li>
        {profiles.map(p => (
          <li key={p.id}><button aria-current={isCur({ type: 'profile', id: p.id })} onClick={() => onPick({ type: 'profile', id: p.id })}>
            <span className="a-chip" style={{ border: 0, padding: 0 }}><span className="sw" style={{ background: p.color }}><Icon name="people" size={13} /></span></span>{p.name}
          </button></li>
        ))}
        {members.length > 0 && <li className="sub">{t('list.people')}</li>}
        {members.map(mb => (
          <li key={mb.uid}><button aria-current={isCur({ type: 'member', uid: mb.uid })} onClick={() => onPick({ type: 'member', uid: mb.uid })}>
            <span className="a-chip" style={{ border: 0, padding: 0 }}><span className="sw" style={{ background: 'var(--c-secondary)' }}>{mb.name.slice(0, 1).toUpperCase()}</span></span>{mb.name}
          </button></li>
        ))}
      </ul>
      <p className="hint">{t('list.assignHint')}</p>
    </>
  );
}

function AddItemSheet({ profiles, canPair, canRecur, onAdd, onCancel }: {
  profiles: { id: string; name: string }[]; canPair: boolean; canRecur: boolean; onCancel(): void;
  onAdd(text: string, profile: string, pairText: string | undefined, recurring: boolean): void;
}) {
  const t = useT();
  const [text, setText] = useState('');
  const [profile, setProfile] = useState('iedereen');
  const [pair, setPair] = useState(false);
  const [pairText, setPairText] = useState('');
  const [recurring, setRecurring] = useState(false);
  const ok = !!text.trim();
  return (
    <form onSubmit={e => { e.preventDefault(); if (ok) onAdd(text.trim(), profile, pair ? (pairText.trim() || t('list.takeBackText', { text: text.trim() })) : undefined, recurring); }}>
      <h3>{t('list.ownItem')}</h3>
      <Field label={t('list.whatToDo')}><input value={text} onChange={e => setText(e.target.value)} autoFocus placeholder={t('list.whatToDoPh')} /></Field>
      <Field label={t('list.forWhom')}>
        <select value={profile} onChange={e => setProfile(e.target.value)}>
          {profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      {canPair && <Switch label={t('list.pair')} hint={t('list.pairHint')} checked={pair} onChange={setPair} />}
      {canPair && pair && (
        <Field label={t('list.pairText')}><input value={pairText} onChange={e => setPairText(e.target.value)} placeholder={text ? t('list.takeBackText', { text }) : t('list.pairTextPh')} /></Field>
      )}
      {canRecur && <Switch label={t('reuse.everyTrip')} hint={t('reuse.everyTripHint')} checked={recurring} onChange={setRecurring} />}
      <div className="sheet-actions">
        <button type="button" className="btn" onClick={onCancel}>{t('common.cancel')}</button>
        <button type="submit" className="btn filled" disabled={!ok}>{t('common.add')}</button>
      </div>
    </form>
  );
}
