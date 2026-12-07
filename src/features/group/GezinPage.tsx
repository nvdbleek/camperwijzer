import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AppBar, Empty, Icon, Note, Page, SectionHeader, Sheet, haptic } from '../../ui';
import { useSession } from '../../app/session';
import {
  createInvite, removeMember, renameGroup, revokeInvite, updateMember, useHome, useInvites, useIsAdmin, useMembers, useProfiles
} from '../../lib/groupOps';
import type { Member, MemberRole, Profile } from '../../model/types';
import { ROLE_HELP, ROLE_LABEL, emailProblem, normalizeEmail, sortProfiles } from './helpers';
import { Avatar, List, ProfileChips, Row, errText, savedMsg, useSnack } from './kit';
import { FamilyNudgeCard } from './onboarding/FamilyNudge';
import { PendingInviteCards } from './onboarding/JoinFamily';
import { OtherSpaces } from './onboarding/OtherSpaces';
import { useMyInvites, useSoloSpace } from './onboarding/useSoloSpace';
import { isPersonalGroupName } from './onboarding/personal';
import { useT } from '../../i18n';
import { profileName } from '../../i18n/domain';
import { settle } from '../../lib/sync';

const ROLES: MemberRole[] = ['beheerder', 'lid', 'kind'];

export function GezinPage() {
  const s = useSession();
  const t = useT();
  const g = s.groupId!;
  const admin = useIsAdmin();
  const members = useMembers();
  const invites = useInvites();
  const profiles = sortProfiles(useProfiles().data);
  const home = useHome().data;
  const [snack, show] = useSnack();
  const [editing, setEditing] = useState<Member | null>(null);
  const [inviting, setInviting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  // Optional families (DESIGN §3.1a): alone in a personal space → invites from others + the nudge.
  const solo = useSoloSpace();
  const myInvites = useMyInvites(solo.solo);
  const [making, setMaking] = useState(false);
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get('maak') !== '1') return;
    if (admin) setMaking(true);
    setParams({}, { replace: true });
  }, [params, setParams, admin]);

  const list = [...members.data].sort((a, b) => (a.uid === s.user?.uid ? -1 : b.uid === s.user?.uid ? 1 : a.name.localeCompare(b.name, 'nl')));
  const admins = members.data.filter(m => m.role === 'beheerder').length;

  return (<>
    <AppBar title={t('nav.family')} actions={admin ? <button className="icon-btn" aria-label={t('gezin.renameAria')} onClick={() => setRenaming(true)}><Icon name="edit" /></button> : undefined} />
    <Page>
      <p className="muted" style={{ margin: '0 4px 12px', fontSize: 14 }}>{s.group?.name}</p>
      {members.error && <Note kind="bad">{t('gezin.loadFailed')}</Note>}
      {solo.solo && <PendingInviteCards invites={myInvites.invites} onJoined={show} />}
      {solo.solo && !solo.dismissed && <FamilyNudgeCard start={() => setMaking(true)} onDismiss={solo.dismiss} />}

      <SectionHeader aside={`${members.data.length}`}>{t('gezin.members')}</SectionHeader>
      {members.loading ? <Empty>{t('common.loading')}</Empty> : (
        <List>
          {list.map(m => (
            <Row key={m.uid} lead={<Avatar name={m.name} />}
              title={<>{m.name}{m.uid === s.user?.uid && <span className="muted"> {t('gezin.you')}</span>}</>}
              sub={<>{ROLE_LABEL[m.role] ? t(ROLE_LABEL[m.role]) : m.role} · {m.email}<ProfileChips ids={m.profiles ?? []} profiles={profiles} /></>}
              onClick={admin ? () => setEditing(m) : undefined} />
          ))}
          {solo.solo && solo.dismissed && (
            <Row icon="plus" title={t('gezin.make')} sub={t('gezin.makeSub')} onClick={() => setMaking(true)} />
          )}
        </List>
      )}

      {admin && (<>
        <SectionHeader aside={invites.data.length ? `${invites.data.length}` : undefined}>{t('gezin.invites')}</SectionHeader>
        <List>
          {invites.data.map(i => (
            <Row key={i.id} icon="bell" title={i.email}
              sub={<>{t(ROLE_LABEL[i.role])} · {t('gezin.waiting')}<ProfileChips ids={i.profiles ?? []} profiles={profiles} /></>}
              trail={<button className="btn danger" onClick={async () => {
                haptic(); try { show(savedMsg(await settle(revokeInvite(g, i.email), e => show(errText(e))), t('gezin.revoked'))); } catch (e) { show(errText(e)); }
              }}>{t('gezin.revoke')}</button>} />
          ))}
          <Row icon="plus" title={t('gezin.invite')} sub={t('gezin.inviteSub')} onClick={() => setInviting(true)} />
        </List>
      </>)}

      <SectionHeader>{t('gezin.settings')}</SectionHeader>
      <List>
        <Row icon="people" title={t('list.profiles')} sub={profiles.map(profileName).join(', ') || t('gezin.noProfiles')} to="/gezin/profielen" />
        <Row icon="pin" title={t('meer.home')} sub={home ? t('gezin.homeSub', { lat: home.lat.toFixed(5), lng: home.lng.toFixed(5), r: home.radiusM ?? 300 }) : t('gezin.notSet')} to="/gezin/thuis" />
        <Row icon="van" title={t('meer.camper')} sub={t('meer.camperSub')} to="/camper" />
        <Row icon="check" title={t('reuse.recurringTitle')} sub={t('reuse.recurringSub')} to="/gezin/vaste-taken" />
      </List>
      <OtherSpaces onDone={show} />
      {!admin && <p className="muted" style={{ fontSize: 14, margin: '0 4px' }}>{t('gezin.adminOnly')}</p>}
    </Page>

    {editing && <MemberSheet key={editing.uid} member={editing} profiles={profiles} myUid={s.user!.uid} lastAdmin={editing.role === 'beheerder' && admins <= 1}
      onClose={() => setEditing(null)} onDone={msg => { setEditing(null); show(msg); }} g={g} />}
    {inviting && <InviteSheet g={g} profiles={profiles} existing={[...members.data.map(m => m.email), ...invites.data.map(i => i.email)]}
      onClose={() => setInviting(false)} onDone={msg => { setInviting(false); show(msg); }}
      by={{ uid: s.user!.uid, name: s.me?.name ?? '' }} groupName={s.group?.name ?? ''} />}
    {renaming && <RenameSheet g={g} name={s.group?.name ?? ''} onClose={() => setRenaming(false)} onDone={msg => { setRenaming(false); show(msg); }} />}
    {making && <RenameSheet g={g} name={s.group?.name ?? ''} family onClose={() => setMaking(false)}
      onDone={() => { setMaking(false); setInviting(true); }} />}
    {snack}
  </>);
}

function RoleRadios({ value, onChange, disabled }: { value: MemberRole; onChange(r: MemberRole): void; disabled?: MemberRole[] }) {
  const t = useT();
  return (
    <fieldset style={{ border: 0, padding: 0, margin: '0 0 12px' }}>
      <legend className="muted" style={{ fontSize: 13, fontWeight: 500, marginBottom: 4 }}>{t('gezin.role')}</legend>
      {ROLES.map(r => (
        <label key={r} className="k-radio">
          <input type="radio" name="role" checked={value === r} disabled={disabled?.includes(r)} onChange={() => { haptic(); onChange(r); }} />
          <span><b style={{ fontWeight: 500 }}>{t(ROLE_LABEL[r])}</b><span className="muted" style={{ display: 'block', fontSize: 13 }}>{t(ROLE_HELP[r])}</span></span>
        </label>
      ))}
    </fieldset>
  );
}

function ProfilePicker({ value, onChange, profiles }: { value: string[]; onChange(v: string[]): void; profiles: Profile[] }) {
  const t = useT();
  return (
    <div style={{ margin: '0 0 12px' }}>
      <div className="muted" style={{ fontSize: 13, fontWeight: 500, marginBottom: 8 }}>{t('list.profiles')}</div>
      <div className="chips">
        {profiles.filter(p => p.id !== 'iedereen').map(p => {
          const on = value.includes(p.id);
          return (
            <button key={p.id} type="button" className="chip" aria-pressed={on} style={{ minHeight: 40 }}
              onClick={() => { haptic(); onChange(on ? value.filter(x => x !== p.id) : [...value, p.id]); }}>
              <span className="k-dot" style={{ background: p.color, marginRight: 8 }} />{profileName(p)}
            </button>
          );
        })}
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>{t('gezin.everyoneHint')}</div>
    </div>
  );
}

function MemberSheet({ g, member, profiles, myUid, lastAdmin, onClose, onDone }: {
  g: string; member: Member; profiles: Profile[]; myUid: string; lastAdmin: boolean; onClose(): void; onDone(msg: string): void;
}) {
  const t = useT();
  const [role, setRole] = useState<MemberRole>(member.role);
  const [ps, setPs] = useState<string[]>(member.profiles ?? []);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const self = member.uid === myUid;

  async function save() {
    setBusy(true); setErr(null);
    try { onDone(savedMsg(await settle(updateMember(g, member.uid, { role, profiles: ps }), e => onDone(errText(e))), t('common.saved'))); }
    catch (e) { setErr(errText(e)); setBusy(false); }
  }
  async function remove() {
    setBusy(true); setErr(null); haptic(30);
    try {
      await settle(removeMember(g, member.uid, myUid), e => onDone(errText(e)));
      onDone(self ? t('gezin.left') : t('gezin.removed', { name: member.name }));
    } catch (e) { setErr(errText(e)); setBusy(false); }
  }

  return (
    <Sheet open onClose={onClose}>
      <h2 className="k-sheet-h">{member.name}</h2>
      <p className="muted" style={{ marginTop: -10 }}>{member.email}</p>
      {err && <Note kind="bad">{err}</Note>}
      {!confirm ? (<>
        <RoleRadios value={role} onChange={setRole} disabled={lastAdmin ? ['lid', 'kind'] : undefined} />
        {lastAdmin && <p className="muted" style={{ fontSize: 13, marginTop: -8 }}>{t('gezin.lastAdmin')}</p>}
        <ProfilePicker value={ps} onChange={setPs} profiles={profiles} />
        <div className="k-sheet-actions">
          <button className="btn danger" disabled={busy || lastAdmin} onClick={() => setConfirm(true)} style={{ marginRight: 'auto' }}>
            {self ? t('gezin.leave') : t('common.delete')}
          </button>
          <button className="btn" disabled={busy} onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn filled" disabled={busy} onClick={save}>{busy ? t('common.saving') : t('common.save')}</button>
        </div>
      </>) : (<>
        <p>{self ? t('gezin.leaveQ') : t('gezin.removeQ', { name: member.name })}</p>
        <div className="k-sheet-actions">
          <button className="btn" disabled={busy} onClick={() => setConfirm(false)}>{t('common.cancel')}</button>
          <button className="btn filled" style={{ background: 'var(--c-bad)' }} disabled={busy} onClick={remove}>{self ? t('gezin.leaveBtn') : t('common.delete')}</button>
        </div>
      </>)}
    </Sheet>
  );
}

function InviteSheet({ g, profiles, existing, by, groupName, onClose, onDone }: {
  g: string; profiles: Profile[]; existing: string[]; by: { uid: string; name: string }; groupName: string; onClose(): void; onDone(msg: string): void;
}) {
  const t = useT();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<MemberRole>('lid');
  const [ps, setPs] = useState<string[]>([]);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const norm = normalizeEmail(email);
  const problem = emailProblem(email) ?? (existing.map(normalizeEmail).includes(norm) ? t('gezin.already') : null);

  async function send() {
    setTouched(true);
    if (problem) return;
    setBusy(true); setErr(null);
    try {
      onDone(savedMsg(await settle(createInvite(g, { email: norm, role, profiles: ps }, by, groupName), e => onDone(errText(e))), t('gezin.invited', { email: norm })));
    } catch (e) { setErr(errText(e)); setBusy(false); }
  }

  return (
    <Sheet open onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); void send(); }}>
        <h2 className="k-sheet-h">{t('gezin.invite')}</h2>
        {err && <Note kind="bad">{err}</Note>}
        <div className="field">
          <label htmlFor="inv-email">{t('gezin.email')}</label>
          <input id="inv-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" value={email}
            onChange={e => setEmail(e.target.value)} onBlur={() => setTouched(true)} placeholder={t('gezin.emailPh')} />
        </div>
        {touched && problem && <div className="k-err">{problem}</div>}
        <RoleRadios value={role} onChange={r => { setRole(r); if (r === 'kind' && !ps.length && profiles.some(p => p.id === 'kinderen')) setPs(['kinderen']); }} />
        <ProfilePicker value={ps} onChange={setPs} profiles={profiles} />
        <p className="muted" style={{ fontSize: 13 }}>{t('gezin.noMail')}</p>
        <div className="k-sheet-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" className="btn filled" disabled={busy}>{busy ? t('common.busy') : t('gezin.inviteBtn')}</button>
        </div>
      </form>
    </Sheet>
  );
}

/** Renames the group. `family`: first step of "Gezin maken" (name the family, then invite someone). */
function RenameSheet({ g, name, family, onClose, onDone }: { g: string; name: string; family?: boolean; onClose(): void; onDone(msg: string): void }) {
  const t = useT();
  const [v, setV] = useState(family && isPersonalGroupName(name) ? '' : name);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Sheet open onClose={onClose}>
      <form onSubmit={async e => {
        e.preventDefault();
        if (!v.trim()) return;
        setBusy(true);
        try {
          const r = v.trim() !== name ? await settle(renameGroup(g, v), x => onDone(errText(x))) : 'synced';
          onDone(savedMsg(r, t('gezin.renamed')));
        } catch (x) { setErr(errText(x)); setBusy(false); }
      }}>
        <h2 className="k-sheet-h">{family ? t('gezin.make') : t('gezin.nameTitle')}</h2>
        {family && <p className="muted" style={{ marginTop: -8, fontSize: 14 }}>{t('gezin.makeText')}</p>}
        {err && <Note kind="bad">{err}</Note>}
        <div className="field"><label htmlFor="g-rename">{t('common.name')}</label><input id="g-rename" value={v} maxLength={60} autoFocus={family}
          placeholder={family ? t('gezin.namePh') : undefined} onChange={e => setV(e.target.value)} /></div>
        <div className="k-sheet-actions">
          <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" className="btn filled" disabled={busy || !v.trim()}>{family ? t('common.next') : t('common.save')}</button>
        </div>
      </form>
    </Sheet>
  );
}
