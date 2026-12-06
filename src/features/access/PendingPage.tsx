import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Note, Page, haptic } from '../../ui';
import { useSession } from '../../app/session';
import { acceptInvite, findMyInvites, type PendingInvite } from '../../lib/groupOps';
import { ROLE_LABEL, normalizeEmail } from '../group/helpers';
import { errText } from '../group/kit';
import { useAccess } from './AccessProvider';
import '../group/kit.css';

/**
 * "Camperwijzer is nog alleen op uitnodiging": the request is pending (or rejected), the guide is open to
 * everyone. An invite for this e-mail address can be accepted here; that approves the account.
 */
export function PendingPage() {
  const s = useSession();
  const access = useAccess();
  const user = s.user!;
  const email = normalizeEmail(user.email ?? '');
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!email || !user.emailVerified) return;
    let live = true;
    findMyInvites(email).then(r => { if (live) setInvites(r); }).catch(() => { /* no invites readable: just the request */ });
    return () => { live = false; };
  }, [email, user.emailVerified]);

  async function accept(inv: PendingInvite) {
    setBusy(inv.groupId); setErr(null); haptic(20);
    try { await acceptInvite({ uid: user.uid, email: user.email, displayName: user.displayName }, inv); } catch (e) { setErr(errText(e)); setBusy(null); }
    // On success users/{uid}.groups is filled and the approval layer opens the app by itself.
  }

  const rejected = access.status === 'rejected';
  return (
    <Page>
      <div className="k-hero">
        <Icon name="van" size={56} />
        <h1>Welkom bij Camperwijzer</h1>
        <p className="muted" style={{ margin: 0 }}>Ingelogd als {user.email}</p>
      </div>

      {!user.emailVerified && <Note>Je e-mailadres is nog niet bevestigd. Bevestig het eerst en log dan opnieuw in.</Note>}
      {err && <Note kind="bad">{err}</Note>}

      {invites.map(inv => (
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

      <div className="card" style={{ cursor: 'default' }}>
        <div className="t">Camperwijzer is nog alleen op uitnodiging</div>
        <div className="s" style={{ marginTop: 6 }}>
          {rejected
            ? 'Je aanvraag is niet goedgekeurd. Nodigt een gezin je uit op dit e-mailadres, dan kun je alsnog meedoen.'
            : access.account
              ? 'Je aanvraag is ontvangen en wacht op goedkeuring. Zodra die er is, opent de app hier vanzelf.'
              : access.requestError
                ? access.requestError
                : 'Je aanvraag wordt verstuurd…'}
        </div>
        {!rejected && !access.account && access.requestError && (
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn tonal" onClick={() => { haptic(); access.retry(); }}>Opnieuw proberen</button>
          </div>
        )}
        <div className="s" style={{ marginTop: 6 }}>Heeft iemand je uitgenodigd? Dan staat de uitnodiging hierboven zodra je met hetzelfde e-mailadres bent ingelogd.</div>
      </div>

      <p style={{ margin: '20px 4px 8px' }}>In de tussentijd zijn de gids en de landeninformatie voor iedereen open:</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Link className="btn tonal" to="/gids"><Icon name="book" /> Gids</Link>
        <Link className="btn tonal" to="/landen"><Icon name="globe" /> Landen</Link>
      </div>

      <div style={{ textAlign: 'center', marginTop: 32 }}>
        <button className="btn" onClick={() => void s.logout()}>Uitloggen</button>
      </div>
    </Page>
  );
}
