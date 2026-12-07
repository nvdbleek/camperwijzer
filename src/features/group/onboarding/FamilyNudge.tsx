/**
 * The gentle "make it a family" nudge (DESIGN §3.1a). Shown on the Trips start screen and on the Gezin tab
 * while the user is alone in their group; "Niet nu" hides it on this device (the Gezin tab keeps a small
 * entry point). Pending invites to another family win over the nudge on the Trips screen.
 */
import { Link } from 'react-router-dom';
import { Icon, haptic } from '../../../ui';
import { useMyInvites, useSoloSpace } from './useSoloSpace';
import { useT } from '../../../i18n';

/** The nudge card itself. `start` is a link target or a callback. */
export function FamilyNudgeCard({ start, onDismiss }: { start: string | (() => void); onDismiss(): void }) {
  const t = useT();
  const label = t('gezin.make');
  return (
    <div className="card" style={{ cursor: 'default' }} role="region" aria-label={t('nudge.title')}>
      <div className="t" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Icon name="people" />{t('nudge.title')}</div>
      <div className="s" style={{ marginTop: 4 }}>{t('nudge.text')}</div>
      <div className="row" style={{ marginTop: 12, gap: 8 }}>
        {typeof start === 'string'
          ? <Link className="btn filled" to={start} onClick={() => haptic()}>{label}</Link>
          : <button type="button" className="btn filled" onClick={() => { haptic(); start(); }}>{label}</button>}
        <button type="button" className="btn" onClick={() => { haptic(); onDismiss(); }}>{t('common.notNow')}</button>
      </div>
    </div>
  );
}

/** Trips start screen: an invite to join a family, else the nudge (until dismissed). */
export function TripsFamilyNudge() {
  const t = useT();
  const solo = useSoloSpace();
  const { invites } = useMyInvites(solo.solo);
  if (!solo.solo) return null;
  const inv = invites[0];
  if (inv) {
    return (
      <Link to="/gezin" className="card" onClick={() => haptic()}>
        <div className="t">{t('invite.title', { name: inv.groupName || t('invite.aFamily') })}</div>
        <div className="s">{inv.invitedByName ? t('invite.from', { name: inv.invitedByName }) : ''}{t('invite.tap')}</div>
      </Link>
    );
  }
  if (solo.dismissed) return null;
  return <FamilyNudgeCard start="/gezin?maak=1" onDismiss={solo.dismiss} />;
}
