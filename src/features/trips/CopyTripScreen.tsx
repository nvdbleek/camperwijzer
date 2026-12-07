import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSession } from '../../app/session';
import { AppBar, Empty, Note, Page, haptic } from '../../ui';
import type { Trip } from '../../model/types';
import { isValidLocal } from '../../engine';
import { useCustom, useMembers, useProfiles, useTrip } from './data';
import { useShopping } from './shoppingData';
import { copyTrip } from './copyData';
import { copyName, copyOffset, shiftLocal } from './tripCopy';
import { Field, StickyActions, Switch } from './components';
import { fmtLocalDate } from './tripUtils';
import { useT } from '../../i18n';
import { background } from '../../lib/sync';

/** Suggested new departure: the same calendar day in the first year from now on. */
export function suggestDepart(trip: Trip, today: string): string {
  if (!isValidLocal(trip.depart)) return '';
  const md = trip.depart.slice(5, 10);
  for (let y = Number(today.slice(0, 4)); ; y++) {
    const d = md === '02-29' && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? `${y}-02-28` : `${y}-${md}`;
    if (d >= today) return d;
  }
}

/** "Trip kopiëren" (DESIGN §5.1a): the new trip with new dates, then the trip page. */
export function CopyTripScreen() {
  const { id } = useParams();
  const nav = useNavigate();
  const { groupId: g, user, me } = useSession();
  const t = useT();
  const trip = useTrip(g, id);
  const custom = useCustom(g, id);
  const shopping = useShopping(g, id);
  const members = useMembers(g);
  const profiles = useProfiles(g);
  const today = new Date().toISOString().slice(0, 10);
  const [departDate, setDepartDate] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [withShopping, setWithShopping] = useState(false);
  const [withAssignments, setWithAssignments] = useState(true);

  const src = trip.data;
  const date = departDate ?? (src ? suggestDepart(src, today) : '');
  const days = useMemo(() => (src ? copyOffset(src, date) : 0), [src, date]);

  if (!g) return null;
  if (trip.loading) return <><AppBar title={t('reuse.title')} back /><Page><Empty>{t('common.loading')}</Empty></Page></>;
  if (!src) return <><AppBar title={t('reuse.title')} back="/" /><Page><Empty>{t('trips.notFound')}</Empty></Page></>;
  if (me?.role === 'kind') return <><AppBar title={t('reuse.title')} back /><Page><Note>{t('reuse.adultsOnly')}</Note></Page></>;

  const shownName = name ?? copyName(src, date);
  const assignments = Object.keys(src.assignments ?? {}).length;
  const openShopping = shopping.data.length;
  const ok = !!shownName.trim() && /^\d{4}-\d{2}-\d{2}$/.test(date) && isValidLocal(src.depart);

  const go = () => {
    if (!ok || !user) return;
    haptic();
    const r = copyTrip(g, {
      trip: src, custom: custom.data, shopping: shopping.data,
      memberUids: members.map(m => m.uid), profileIds: profiles.map(p => p.id),
    }, { departDate: date, name: shownName, shopping: withShopping, assignments: withAssignments }, user.uid);
    // Offline-first: the batch is queued locally; the new trip shows at once.
    background(r.written, e => alert(t('common.saveFailed', { msg: e.message })));
    nav(`/trips/${r.id}`, { replace: true });
  };

  return (
    <>
      <AppBar title={t('reuse.title')} back />
      <Page>
        <p className="muted" style={{ margin: '0 4px 12px' }}>{t('reuse.intro', { name: src.name })}</p>
        <div className="form-card">
          <Field label={t('common.name')}><input value={shownName} maxLength={80} onChange={e => setName(e.target.value)} /></Field>
          <Field label={t('reuse.newDepart')} hint={t('reuse.newDepartHint')}>
            <input type="date" value={date} onChange={e => setDepartDate(e.target.value)} />
          </Field>
          {!isValidLocal(src.depart) && <Note>{t('reuse.noOldDate')}</Note>}
          {ok && (
            <p className="hint" aria-live="polite">
              {t('reuse.preview', {
                depart: fmtLocalDate(shiftLocal(src.depart, days)), back: fmtLocalDate(shiftLocal(src.returnHome, days)),
                count: (src.stops ?? []).length,
              })}
            </p>
          )}
        </div>
        <div className="form-card">
          <Switch label={t('reuse.withAssignments')} hint={t('reuse.withAssignmentsHint', { count: assignments })} checked={withAssignments} onChange={setWithAssignments} />
          <Switch label={t('reuse.withShopping')} hint={t('reuse.withShoppingHint', { count: openShopping })} checked={withShopping} onChange={setWithShopping} />
        </div>
        <p className="muted" style={{ margin: '0 4px 12px', fontSize: 14 }}>{t('reuse.notCopied', { count: custom.data.length })}</p>
        <StickyActions>
          <button type="button" className="btn" onClick={() => nav(-1)}>{t('common.cancel')}</button>
          <button type="button" className="btn filled" disabled={!ok} onClick={go}>{t('reuse.copy')}</button>
        </StickyActions>
      </Page>
    </>
  );
}
