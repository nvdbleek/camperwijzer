import { useState } from 'react';
import { AppBar, Empty, Icon, Note, Page, Sheet, haptic } from '../../ui';
import { useSession } from '../../app/session';
import {
  deleteProfile, saveProfile, setProfileMembers, useInvites, useIsAdmin, useMembers, useProfiles,
} from '../../lib/groupOps';
import type { Member, Profile } from '../../model/types';
import { PROFILE_COLORS, profileSlug, sortProfiles } from './helpers';
import { List, Row, errText, useSnack } from './kit';

export function ProfilesPage() {
  const g = useSession().groupId!;
  const admin = useIsAdmin();
  const profiles = useProfiles();
  const members = useMembers().data;
  const invites = useInvites().data;
  const [snack, show] = useSnack();
  const [editing, setEditing] = useState<Profile | 'nieuw' | null>(null);
  const sorted = sortProfiles(profiles.data);

  const who = (p: Profile) => p.id === 'iedereen' ? members : members.filter(m => (m.profiles ?? []).includes(p.id));

  return (<>
    <AppBar title="Profielen" back="/gezin" />
    <Page>
      <p className="muted" style={{ margin: '0 4px 16px', fontSize: 14 }}>
        Een profiel is een groep mensen waaraan taken worden toegewezen. Iemand kan in meerdere profielen zitten.
      </p>
      {profiles.loading ? <Empty>Laden…</Empty> : (
        <List>
          {sorted.map(p => {
            const ms = who(p);
            return (
              <Row key={p.id} lead={<span className="k-dot" style={{ background: p.color, width: 20, height: 20 }} />}
                title={p.name}
                sub={ms.length ? ms.map(m => m.name).join(', ') : 'Nog niemand'}
                onClick={admin ? () => setEditing(p) : undefined} />
            );
          })}
          {admin && <Row icon="plus" title="Profiel toevoegen" onClick={() => setEditing('nieuw')} />}
        </List>
      )}
    </Page>
    {editing && (
      <ProfileSheet g={g} profile={editing === 'nieuw' ? null : editing} taken={profiles.data.map(p => p.id)} members={members}
        onClose={() => setEditing(null)}
        onDelete={async p => {
          try { await deleteProfile(g, p.id, members, invites); setEditing(null); show(`${p.name} verwijderd`); } catch (e) { show(errText(e)); }
        }}
        onDone={msg => { setEditing(null); show(msg); }} />
    )}
    {snack}
  </>);
}

function ProfileSheet({ g, profile, taken, members, onClose, onDone, onDelete }: {
  g: string; profile: Profile | null; taken: string[]; members: Member[]; onClose(): void; onDone(msg: string): void; onDelete(p: Profile): void;
}) {
  const everyone = profile?.id === 'iedereen';
  const [name, setName] = useState(profile?.name ?? '');
  const [color, setColor] = useState(profile?.color ?? PROFILE_COLORS[(taken.length + 1) % PROFILE_COLORS.length]!);
  const [inSet, setInSet] = useState(() => new Set(profile ? members.filter(m => (m.profiles ?? []).includes(profile.id)).map(m => m.uid) : []));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    if (!name.trim()) { setErr('Geef het profiel een naam.'); return; }
    setBusy(true); setErr(null);
    try {
      const id = profile?.id ?? profileSlug(name, taken);
      await saveProfile(g, { id, name, color });
      if (!everyone) await setProfileMembers(g, id, members, inSet);
      onDone(profile ? 'Profiel opgeslagen' : `${name.trim()} toegevoegd`);
    } catch (e) { setErr(errText(e)); setBusy(false); }
  }

  return (
    <Sheet open onClose={onClose}>
      <h2 className="k-sheet-h">{profile ? 'Profiel bewerken' : 'Nieuw profiel'}</h2>
      {err && <Note kind="bad">{err}</Note>}
      {confirm && profile ? (<>
        <p>Profiel <b>{profile.name}</b> verwijderen? Leden en uitnodigingen verliezen dit profiel.</p>
        <div className="k-sheet-actions">
          <button className="btn" onClick={() => setConfirm(false)}>Annuleren</button>
          <button className="btn filled" style={{ background: 'var(--c-bad)' }} onClick={() => { haptic(30); onDelete(profile); }}>Verwijderen</button>
        </div>
      </>) : (
        <form onSubmit={e => { e.preventDefault(); void save(); }}>
          <div className="field">
            <label htmlFor="p-name">Naam</label>
            <input id="p-name" value={name} maxLength={30} onChange={e => setName(e.target.value)} autoFocus={!profile} />
          </div>
          <div className="field">
            <span className="l">Kleur</span>
            <div className="k-swatches">
              {PROFILE_COLORS.map(c => (
                <button key={c} type="button" className="k-swatch" aria-label={`Kleur ${c}`} aria-pressed={c === color}
                  style={{ background: c }} onClick={() => { haptic(); setColor(c); }} />
              ))}
            </div>
          </div>
          {everyone ? <p className="muted" style={{ fontSize: 14 }}>Iedereen in het gezin zit altijd in dit profiel.</p> : (
            <div className="field">
              <span className="l">Wie zit erin</span>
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
                <Icon name="close" size={18} /> Verwijderen
              </button>
            )}
            <button type="button" className="btn" disabled={busy} onClick={onClose}>Annuleren</button>
            <button type="submit" className="btn filled" disabled={busy}>{busy ? 'Opslaan…' : 'Opslaan'}</button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
