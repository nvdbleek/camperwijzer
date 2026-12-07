import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Note, Page, haptic } from '../../ui';
import { useSession } from '../../app/session';
import { acceptInvite, findMyInvites, type PendingInvite } from '../../lib/groupOps';
import { ROLE_AS, normalizeEmail } from '../group/helpers';
import { useT } from '../../i18n';
import { errText } from '../group/kit';
import { useAccess } from './AccessProvider';
import '../group/kit.css';

/**
 * "Camperwijzer is nog alleen op uitnodiging": the request is pending (or rejected), the guide is open to
 * everyone. An invite for this e-mail address can be accepted here; that approves the account.
 */
export function PendingPage() {
  const s = useSession();
  const t = useT();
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
        <h1>{t('common.welcome')}</h1>
        <p className="muted" style={{ margin: 0 }}>{t('common.signedInAs', { email: user.email ?? '' })}</p>
      </div>

      {!user.emailVerified && <Note>{t('access.unverifiedRelogin')}</Note>}
      {err && <Note kind="bad">{err}</Note>}

      {invites.map(inv => (
        <div key={inv.groupId} className="card" style={{ cursor: 'default' }}>
          <div className="t">{t('invite.title', { name: inv.groupName || t('invite.aFamily') })}</div>
          <div className="s">
            {t(ROLE_AS[inv.role])}{inv.invitedByName ? t('invite.by', { name: inv.invitedByName }) : ''}
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn filled" disabled={!!busy} onClick={() => accept(inv)}>
              {busy === inv.groupId ? t('common.busy') : t('common.accept')}
            </button>
          </div>
        </div>
      ))}

      <div className="card" style={{ cursor: 'default' }}>
        <div className="t">{t('access.inviteOnly')}</div>
        <div className="s" style={{ marginTop: 6 }}>
          {rejected
            ? t('access.rejected')
            : access.account
              ? t('access.waiting')
              : access.requestError
                ? access.requestError
                : t('access.sending')}
        </div>
        {!rejected && !access.account && access.requestError && (
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn tonal" onClick={() => { haptic(); access.retry(); }}>{t('common.retry')}</button>
          </div>
        )}
        <div className="s" style={{ marginTop: 6 }}>{t('access.invitedHint')}</div>
      </div>

      <p style={{ margin: '20px 4px 8px' }}>{t('access.meanwhile')}</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Link className="btn tonal" to="/gids"><Icon name="book" /> {t('nav.guide')}</Link>
        <Link className="btn tonal" to="/landen"><Icon name="globe" /> {t('nav.countries')}</Link>
      </div>

      <div style={{ textAlign: 'center', marginTop: 32 }}>
        <button className="btn" onClick={() => void s.logout()}>{t('common.logout')}</button>
      </div>
    </Page>
  );
}
