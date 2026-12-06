/**
 * The gentle "make it a family" nudge (DESIGN §3.1a). Shown on the Trips start screen and on the Gezin tab
 * while the user is alone in their group; "Niet nu" hides it on this device (the Gezin tab keeps a small
 * entry point). Pending invites to another family win over the nudge on the Trips screen.
 */
import { Link } from 'react-router-dom';
import { Icon, haptic } from '../../../ui';
import { useMyInvites, useSoloSpace } from './useSoloSpace';

export const NUDGE_TITLE = 'Samen op pad?';
export const NUDGE_TEXT = 'Nodig je gezin uit. Dan delen jullie checklists, taken en meldingen, en ziet iedereen meteen wat al klaar is.';

/** The nudge card itself. `start` is a link target or a callback. */
export function FamilyNudgeCard({ start, onDismiss }: { start: string | (() => void); onDismiss(): void }) {
  const label = 'Gezin maken';
  return (
    <div className="card" style={{ cursor: 'default' }} role="region" aria-label={NUDGE_TITLE}>
      <div className="t" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Icon name="people" />{NUDGE_TITLE}</div>
      <div className="s" style={{ marginTop: 4 }}>{NUDGE_TEXT}</div>
      <div className="row" style={{ marginTop: 12, gap: 8 }}>
        {typeof start === 'string'
          ? <Link className="btn filled" to={start} onClick={() => haptic()}>{label}</Link>
          : <button type="button" className="btn filled" onClick={() => { haptic(); start(); }}>{label}</button>}
        <button type="button" className="btn" onClick={() => { haptic(); onDismiss(); }}>Niet nu</button>
      </div>
    </div>
  );
}

/** Trips start screen: an invite to join a family, else the nudge (until dismissed). */
export function TripsFamilyNudge() {
  const solo = useSoloSpace();
  const { invites } = useMyInvites(solo.solo);
  if (!solo.solo) return null;
  const inv = invites[0];
  if (inv) {
    return (
      <Link to="/gezin" className="card" onClick={() => haptic()}>
        <div className="t">Je bent uitgenodigd voor {inv.groupName || 'een gezin'}</div>
        <div className="s">{inv.invitedByName ? `Van ${inv.invitedByName}. ` : ''}Tik om te bekijken en lid te worden.</div>
      </Link>
    );
  }
  if (solo.dismissed) return null;
  return <FamilyNudgeCard start="/gezin?maak=1" onDismiss={solo.dismiss} />;
}
