import { useState } from 'react';
import { AppBar, Empty, Icon, Note, Page, Sheet, haptic } from '../../ui';
import { useSession } from '../../app/session';
import {
  deleteProfile, saveProfile, setProfileMembers, useInvites, useIsAdmin, useMembers, useProfiles,
} from '../../lib/groupOps';
import type { Member, Profile } from '../../model/types';
import { PROFILE_COLORS, profileSlug, sortProfiles } from './helpers';
import { List, Row, errText, savedMsg, useSnack } from './kit';
import { useT } from '../../i18n';
import { rich } from '../../i18n/rich';
import { profileName } from '../../i18n/domain';
import { settle } from '../../lib/sync';

export function ProfilesPage() {
  const g = useSession().groupId!;
  const t = useT();
  const admin = useIsAdmin();
  const profiles = useProfiles();
  const members = useMembers().data;
  const invites = useInvites().data;
  const [snack, show] = useSnack();
  const [editing, setEditing] = useState<Profile | 'nieuw' | null>(null);
  const sorted = sortProfiles(profiles.data);

  const who = (p: Profile) => p.id === 'iedereen' ? members : members.filter(m => (m.profiles ?? []).includes(p.id));

  return (<>
    <AppBar title={t('list.profiles')} back="/gezin" />
    <Page>
      <p className="muted" style={{ margin: '0 4px 16px', fontSize: 14 }}>
        {t('prof.intro')}
      </p>
      {profiles.loading ? <Empty>{t('common.loading')}</Empty> : (
        <List>
          {sorted.map(p => {
            const ms = who(p);
            return (
              <Row key={p.id} lead={<span className="k-dot" style={{ background: p.color, width: 20, height: 20 }} />}
                title={profileName(p)}
                sub={ms.length ? ms.map(m => m.name).join(', ') : t('prof.nobody')}
                onClick={admin ? () => setEditing(p) : undefined} />
            );
          })}
          {admin && <Row icon="plus" title={t('prof.add')} onClick={() => setEditing('nieuw')} />}
        </List>
      )}
    </Page>
    {editing && (
      <ProfileSheet g={g} profile={editing === 'nieuw' ? null : editing} taken={profiles.data.map(p => p.id)} members={members}
        onClose={() => setEditing(null)}
        onDelete={async p => {
          try {
            const r = await settle(deleteProfile(g, p.id, members, invites), e => show(errText(e)));
            setEditing(null); show(savedMsg(r, t('prof.deleted', { name: profileName(p) })));
          } catch (e) { show(errText(e)); }
        }}
        onDone={msg => { setEditing(null); show(msg); }} />
    )}
    {snack}
  </>);
}

function ProfileSheet({ g, profile, taken, members, onClose, onDone, onDelete }: {
  g: string; profile: Profile | null; taken: string[]; members: Member[]; onClose(): void; onDone(msg: string): void; onDelete(p: Profile): void;
}) {
  const t = useT();
  const everyone = profile?.id === 'iedereen';
  // Default profiles are shown in the app language; unchanged, the stored name stays as it is.
  const shown = profile ? profileName(profile) : '';
  const [name, setName] = useState(shown);
  const [color, setColor] = useState(profile?.color ?? PROFILE_COLORS[(taken.length + 1) % PROFILE_COLORS.length]!);
  const [inSet, setInSet] = useState(() => new Set(profile ? members.filter(m => (m.profiles ?? []).includes(profile.id)).map(m => m.uid) : []));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    if (!name.trim()) { setErr(t('prof.nameRequired')); return; }
    setBusy(true); setErr(null);
    try {
      const id = profile?.id ?? profileSlug(name, taken);
      // Both writes are queued at once (in order); awaiting the first would hang offline until reconnecting.
      const writes = Promise.all([
        saveProfile(g, { id, name: profile && name === shown ? profile.name : name, color }),
        everyone ? null : setProfileMembers(g, id, members, inSet),
      ]);
      const r = await settle(writes, e => onDone(errText(e)));
      onDone(savedMsg(r, profile ? t('prof.saved') : t('prof.added', { name: name.trim() })));
    } catch (e) { setErr(errText(e)); setBusy(false); }
  }

  return (
    <Sheet open onClose={onClose}>
      <h2 className="k-sheet-h">{profile ? t('prof.edit') : t('prof.new')}</h2>
      {err && <Note kind="bad">{err}</Note>}
      {confirm && profile ? (<>
        <p>{rich(t('prof.deleteQ', { name: shown }))}</p>
        <div className="k-sheet-actions">
          <button className="btn" onClick={() => setConfirm(false)}>{t('common.cancel')}</button>
          <button className="btn filled" style={{ background: 'var(--c-bad)' }} onClick={() => { haptic(30); onDelete(profile); }}>{t('common.delete')}</button>
        </div>
      </>) : (
        <form onSubmit={e => { e.preventDefault(); void save(); }}>
          <div className="field">
            <label htmlFor="p-name">{t('common.name')}</label>
            <input id="p-name" value={name} maxLength={30} onChange={e => setName(e.target.value)} autoFocus={!profile} />
          </div>
          <div className="field">
            <span className="l">{t('prof.color')}</span>
            <div className="k-swatches">
              {PROFILE_COLORS.map(c => (
                <button key={c} type="button" className="k-swatch" aria-label={t('prof.colorX', { c })} aria-pressed={c === color}
                  style={{ background: c }} onClick={() => { haptic(); setColor(c); }} />
              ))}
            </div>
          </div>
          {everyone ? <p className="muted" style={{ fontSize: 14 }}>{t('prof.everyone')}</p> : (
            <div className="field">
              <span className="l">{t('prof.who')}</span>
              {members.map(m => (
                <label key={m.uid} className="k-check">
                  <input type="checkbox" checked={inSet.has(m.uid)} onChange={e => {
                    haptic();
                    const n = new Set(inSet); if (e.target.checked) n.add(m.uid); else n.delete(m.uid); setInSet(n);
                  }} />
                  {m.name}
                </label>
              ))}
            </div>
          )}
          <div className="k-sheet-actions">
            {profile && !everyone && (
              <button type="button" className="btn danger" style={{ marginRight: 'auto' }} disabled={busy} onClick={() => setConfirm(true)}>
                <Icon name="close" size={18} /> {t('common.delete')}
              </button>
            )}
            <button type="button" className="btn" disabled={busy} onClick={onClose}>{t('common.cancel')}</button>
            <button type="submit" className="btn filled" disabled={busy}>{busy ? t('common.saving') : t('common.save')}</button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
