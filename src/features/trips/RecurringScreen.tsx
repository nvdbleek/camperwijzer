import { useState } from 'react';
import { useSession } from '../../app/session';
import { AppBar, Empty, Icon, Note, Page, SectionHeader, Sheet, haptic } from '../../ui';
import type { CustomItem, MomentKind } from '../../model/types';
import { DEPARTURE_KINDS } from '../../engine';
import { momentKindLabel } from '../../i18n/format';
import { useT } from '../../i18n';
import { background } from '../../lib/sync';
import { useProfiles } from './data';
import { addRecurring, deleteRecurring, RECURRING_MAX, saveRecurring, useRecurring } from './recurringData';
import { Field, Switch } from './components';

const KINDS: MomentKind[] = [
  'vooraf-14', 'vooraf-7', 'vooraf-2', 'inpakken', 'vertrek', 'aankomst-tussenstop', 'vertrek-tussenstop',
  'aankomst-bestemming', 'dagelijks', 'vertrek-bestemming', 'thuis',
];

/** "Eigen vaste taken" (Gezin): the group's recurring own tasks that join every trip. */
export function RecurringScreen() {
  const { groupId: g, user, me } = useSession();
  const t = useT();
  const items = useRecurring(g);
  const profiles = useProfiles(g);
  const [editing, setEditing] = useState<CustomItem | 'nieuw' | null>(null);
  const adult = me?.role !== 'kind';
  if (!g) return null;
  const fail = (e: Error) => alert(t('common.saveFailed', { msg: e.message }));
  const byKind = KINDS.map(k => ({ k, list: items.data.filter(i => i.moment === k).sort((a, b) => a.text.localeCompare(b.text)) })).filter(x => x.list.length);

  return (
    <>
      <AppBar title={t('reuse.recurringTitle')} back="/gezin" />
      <Page>
        <p className="muted" style={{ margin: '0 4px 12px', fontSize: 14 }}>{t('reuse.recurringIntro')}</p>
        {items.error && <Note kind="bad">{t('trips.loadFailed', { error: items.error })}</Note>}
        {items.loading && !items.data.length && <Empty>{t('common.loading')}</Empty>}
        {!items.loading && !items.data.length && <Empty>{t('reuse.recurringEmpty')}</Empty>}
        {byKind.map(({ k, list }) => (
          <section key={k}>
            <SectionHeader aside={String(list.length)}>{momentKindLabel(k)}</SectionHeader>
            <ul className="sheet-list" aria-label={momentKindLabel(k)}>
              {list.map(i => (
                <li key={i.id}>
                  <button type="button" disabled={!adult} onClick={() => setEditing(i)}>
                    <Icon name="check" />
                    <span>
                      {i.text}
                      <span className="hint" style={{ display: 'block' }}>
                        {profiles.find(p => p.id === i.profile)?.name ?? i.profile}{i.pairText ? ` · ${i.pairText}` : ''}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {adult && items.data.length < RECURRING_MAX && (
          <button type="button" className="btn tonal big" style={{ width: '100%', marginTop: 12 }} onClick={() => setEditing('nieuw')}>
            <Icon name="plus" />{t('reuse.recurringAdd')}
          </button>
        )}
        {!adult && <p className="muted" style={{ fontSize: 14, margin: '12px 4px' }}>{t('reuse.adultsOnly')}</p>}
      </Page>

      <Sheet open={!!editing} onClose={() => setEditing(null)}>
        {editing && (
          <RecurringForm key={editing === 'nieuw' ? 'nieuw' : editing.id} item={editing === 'nieuw' ? null : editing} profiles={profiles}
            onCancel={() => setEditing(null)}
            onDelete={editing === 'nieuw' ? undefined : () => {
              haptic();
              background(deleteRecurring(g, (editing as CustomItem).id), fail);
              setEditing(null);
            }}
            onSave={v => {
              haptic();
              if (editing === 'nieuw') background(addRecurring(g, { ...v, created: Date.now(), createdBy: user?.uid ?? '' }).written, fail);
              else background(saveRecurring(g, { id: editing.id, created: editing.created, createdBy: editing.createdBy, ...v }), fail);
              setEditing(null);
            }} />
        )}
      </Sheet>
    </>
  );
}

type FormValue = Pick<CustomItem, 'moment' | 'text' | 'profile' | 'pairText'>;

function RecurringForm({ item, profiles, onSave, onCancel, onDelete }: {
  item: CustomItem | null; profiles: { id: string; name: string }[];
  onSave(v: FormValue): void; onCancel(): void; onDelete?(): void;
}) {
  const t = useT();
  const [moment, setMoment] = useState<MomentKind>(item?.moment ?? 'inpakken');
  const [text, setText] = useState(item?.text ?? '');
  const [profile, setProfile] = useState(item?.profile ?? 'iedereen');
  const [pair, setPair] = useState(!!item?.pairText);
  const [pairText, setPairText] = useState(item?.pairText ?? '');
  const canPair = !DEPARTURE_KINDS.includes(moment) && moment !== 'thuis';
  const ok = !!text.trim();
  return (
    <form onSubmit={e => {
      e.preventDefault();
      if (!ok) return;
      const pt = canPair && pair ? (pairText.trim() || t('list.takeBackText', { text: text.trim() })) : undefined;
      onSave({ moment, text: text.trim(), profile, ...(pt ? { pairText: pt } : {}) });
    }}>
      <h3>{item ? t('reuse.recurringEdit') : t('reuse.recurringAdd')}</h3>
      <Field label={t('reuse.moment')} hint={moment.includes('-tussenstop') || moment.includes('-bestemming') || moment === 'dagelijks' ? t('reuse.everyStopHint') : undefined}>
        <select value={moment} onChange={e => setMoment(e.target.value as MomentKind)}>
          {KINDS.map(k => <option key={k} value={k}>{momentKindLabel(k)}</option>)}
        </select>
      </Field>
      <Field label={t('list.whatToDo')}><input value={text} maxLength={200} onChange={e => setText(e.target.value)} autoFocus placeholder={t('list.whatToDoPh')} /></Field>
      <Field label={t('list.forWhom')}>
        <select value={profile} onChange={e => setProfile(e.target.value)}>
          {profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      {canPair && <Switch label={t('list.pair')} hint={t('list.pairHint')} checked={pair} onChange={setPair} />}
      {canPair && pair && (
        <Field label={t('list.pairText')}><input value={pairText} maxLength={200} onChange={e => setPairText(e.target.value)} placeholder={t('list.pairTextPh')} /></Field>
      )}
      <div className="sheet-actions">
        {onDelete && <button type="button" className="btn danger" onClick={onDelete}>{t('common.delete')}</button>}
        <button type="button" className="btn" onClick={onCancel}>{t('common.cancel')}</button>
        <button type="submit" className="btn filled" disabled={!ok}>{t('common.save')}</button>
      </div>
    </form>
  );
}
