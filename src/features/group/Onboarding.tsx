import { useEffect, useState } from 'react';
import { Icon, Note, Page, haptic } from '../../ui';
import { useSession } from '../../app/session';
import {
  acceptInvite, createGroup, createPersonalGroup, findMyInvites, listLegacyTrips, migrateLegacyTrips, type LegacyTripSummary, type PendingInvite,
} from '../../lib/groupOps';
import { ALLOWED_DOMAIN, ROLE_LABEL, normalizeEmail } from './helpers';
import { errText } from './kit';
import { useEnsureGroup } from './onboarding/useEnsureGroup';
import './kit.css';

export const DEFAULT_TIMEZONE = 'Europe/Amsterdam';

/** The browser's time zone when it is a European one, else the default. */
export function homeTimezone(): string {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (z?.startsWith('Europe/')) return z;
  } catch { /* old browser */ }
  return DEFAULT_TIMEZONE;
}

export function timezoneOptions(current: string): string[] {
  let all: string[] = [];
  try { all = Intl.supportedValuesOf('timeZone').filter(z => z.startsWith('Europe/')); } catch { /* old browser */ }
  const set = new Set([DEFAULT_TIMEZONE, 'Europe/Brussels', 'Europe/Berlin', 'Europe/Vienna', 'Europe/Zurich', 'Europe/Rome', 'Europe/Paris', ...all, current]);
  return [...set].filter(Boolean).sort();
}

/**
 * Shown when the signed-in user is not in a group yet. Without a pending invite a personal group is created
 * right away (useEnsureGroup, DESIGN §3.1a); with an invite the user chooses: join, or start alone first.
 */
export function Onboarding() {
  const s = useSession();
  const user = s.user!;
  const email = normalizeEmail(user.email ?? '');
  const okDomain = email.endsWith('@' + ALLOWED_DOMAIN);
  const [invites, setInvites] = useState<PendingInvite[] | null>(null);
  const [inviteErr, setInviteErr] = useState<string | null>(null);
  const [legacy, setLegacy] = useState<LegacyTripSummary[]>([]);
  const [mode, setMode] = useState<'kies' | 'nieuw'>('kies');
  const [name, setName] = useState('');
  const [tz, setTz] = useState(DEFAULT_TIMEZONE);
  const [migrate, setMigrate] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!email) { setInvites([]); return; }
    let live = true;
    findMyInvites(email)
      .then(r => { if (live) setInvites(r); })
      .catch(e => { if (live) { setInvites([]); setInviteErr(errText(e)); } });
    listLegacyTrips().then(r => { if (live) setLegacy(r); });
    return () => { live = false; };
  }, [email]);

  const me = { uid: user.uid, email: user.email, displayName: user.displayName };
  const ensure = useEnsureGroup(me, invites, okDomain && user.emailVerified && !inviteErr, homeTimezone(), errText);

  async function startAlone() {
    setBusy('alleen'); setErr(null); haptic(20);
    try { await createPersonalGroup(me, homeTimezone()); } catch (e) { setErr(errText(e)); setBusy(null); }
  }

  async function accept(inv: PendingInvite) {
    setBusy(inv.groupId); setErr(null); haptic(20);
    try { await acceptInvite(me, inv); } catch (e) { setErr(errText(e)); setBusy(null); }
    // On success the session switches to the app shell by itself.
  }

  async function create() {
    if (!name.trim()) { setErr('Geef het gezin een naam.'); return; }
    setBusy('nieuw'); setErr(null); haptic(20);
    try {
      const g = await createGroup(me, name, tz);
      if (migrate && legacy.length) await migrateLegacyTrips(g, user.uid, tz).catch(() => undefined);
    } catch (e) { setErr(errText(e)); setBusy(null); }
  }

  return (
    <Page>
      <div className="k-hero">
        <Icon name="van" size={56} />
        <h1>Welkom bij Camperwijzer</h1>
        <p className="muted" style={{ margin: 0 }}>Ingelogd als {user.email}</p>
      </div>

      {!okDomain && <Note kind="bad">Alleen accounts op @{ALLOWED_DOMAIN} kunnen een gezin maken of lid worden. Log uit en kies een ander account.</Note>}
      {okDomain && !user.emailVerified && <Note>Je e-mailadres is nog niet bevestigd. Een uitnodiging accepteren lukt pas na bevestiging.</Note>}
      {inviteErr && <Note>Uitnodigingen konden niet geladen worden: {inviteErr}</Note>}
      {err && <Note kind="bad">{err}</Note>}

      {ensure.creating && <p className="muted" style={{ textAlign: 'center' }}>Je camper wordt klaargezet…</p>}
      {ensure.error && (
        <Note kind="bad">Starten lukte niet: {ensure.error} <button className="btn" onClick={ensure.retry}>Opnieuw</button></Note>
      )}

      {mode === 'kies' && okDomain && !ensure.creating && (<>
        {invites === null && <p className="muted" style={{ textAlign: 'center' }}>Uitnodigingen zoeken…</p>}
        {invites?.map(inv => (
          <div key={inv.groupId} className="card" style={{ cursor: 'default' }}>
            <div className="t">Je bent uitgenodigd voor {inv.groupName || 'een gezin'}</div>
            <div className="s">
              Als {ROLE_LABEL[inv.role].toLowerCase()}{inv.invitedByName ? ` · uitgenodigd door ${inv.invitedByName}` : ''}
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn filled" disabled={!!busy} onClick={() => accept(inv)}>
                {busy === inv.groupId ? 'Bezig…' : 'Accepteren'}
              </button>
            </div>
          </div>
        ))}
        {invites && invites.length === 0 && (
          <p className="muted" style={{ textAlign: 'center' }}>
            Geen uitnodiging gevonden. Vraag een beheerder van jullie gezin om je uit te nodigen op {email}, of maak zelf een gezin.
          </p>
        )}
        {!!invites?.length && (
          <div className="k-block" style={{ marginTop: 16 }}>
            <button className="btn tonal" disabled={!!busy} onClick={() => void startAlone()}>
              {busy === 'alleen' ? 'Bezig…' : 'Eerst zelf beginnen'}
            </button>
            <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>Je kunt de uitnodiging later nog accepteren via Gezin.</p>
          </div>
        )}
        <div className="k-block" style={{ marginTop: 16 }}>
          <button className="btn" onClick={() => { haptic(); setMode('nieuw'); }}>
            <Icon name="plus" /> Nieuw gezin maken
          </button>
        </div>
      </>)}

      {mode === 'nieuw' && (
        <form onSubmit={e => { e.preventDefault(); void create(); }}>
          <h2 className="k-sheet-h">Nieuw gezin</h2>
          <div className="field">
            <label htmlFor="g-name">Naam van het gezin</label>
            <input id="g-name" autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="Bijvoorbeeld: Familie Camper" maxLength={60} />
          </div>
          <div className="field">
            <label htmlFor="g-tz">Tijdzone thuis</label>
            <select id="g-tz" value={tz} onChange={e => setTz(e.target.value)}>
              {timezoneOptions(tz).map(z => <option key={z} value={z}>{z.replace('Europe/', 'Europa/').replace(/_/g, ' ')}</option>)}
            </select>
          </div>
          {legacy.length > 0 && (
            <label className="k-check">
              <input type="checkbox" checked={migrate} onChange={e => setMigrate(e.target.checked)} />
              <span>Oude trips overnemen ({legacy.length}) <span className="muted" style={{ display: 'block', fontSize: 13 }}>De trips uit de eerste versie worden gekopieerd; de originelen blijven bestaan.</span></span>
            </label>
          )}
          <p className="muted" style={{ fontSize: 14 }}>Jij wordt beheerder. Daarna kun je de anderen uitnodigen via Gezin.</p>
          <div className="k-sheet-actions">
            <button type="button" className="btn" disabled={!!busy} onClick={() => setMode('kies')}>Terug</button>
            <button type="submit" className="btn filled" disabled={!!busy}>{busy === 'nieuw' ? 'Aanmaken…' : 'Gezin maken'}</button>
          </div>
        </form>
      )}

      <div style={{ textAlign: 'center', marginTop: 32 }}>
        <button className="btn" onClick={() => void s.logout()}>Uitloggen</button>
      </div>
    </Page>
  );
}
