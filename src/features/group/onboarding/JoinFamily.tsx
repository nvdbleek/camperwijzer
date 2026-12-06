/**
 * Gezin tab, while alone in a personal space: invites to another family, with a clear word about what happens
 * to the personal space (DESIGN §3.1a): empty → removed; with trips or a camper → stays, nothing moves along.
 */
import { useEffect, useState } from 'react';
import { Note, Sheet, haptic } from '../../../ui';
import { useSession } from '../../../app/session';
import { joinFamily, spaceStatus, type PendingInvite, type SpaceStatus } from '../../../lib/groupOps';
import { ROLE_LABEL } from '../helpers';
import { errText } from '../kit';

export function PendingInviteCards({ invites, onJoined }: { invites: PendingInvite[]; onJoined(msg: string): void }) {
  const [open, setOpen] = useState<PendingInvite | null>(null);
  if (!invites.length) return null;
  return (<>
    {invites.map(inv => (
      <div key={inv.groupId} className="card" style={{ cursor: 'default' }}>
        <div className="t">Je bent uitgenodigd voor {inv.groupName || 'een gezin'}</div>
        <div className="s">Als {ROLE_LABEL[inv.role].toLowerCase()}{inv.invitedByName ? ` · uitgenodigd door ${inv.invitedByName}` : ''}</div>
        <div className="row" style={{ marginTop: 12 }}>
          <button type="button" className="btn filled" onClick={() => { haptic(); setOpen(inv); }}>Bekijken</button>
        </div>
      </div>
    ))}
    {open && <JoinSheet inv={open} onClose={() => setOpen(null)} onDone={msg => { setOpen(null); onJoined(msg); }} />}
  </>);
}

function JoinSheet({ inv, onClose, onDone }: { inv: PendingInvite; onClose(): void; onDone(msg: string): void }) {
  const s = useSession();
  const [status, setStatus] = useState<SpaceStatus | null | 'error'>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const user = s.user!;
  const mine = s.group?.name || 'je eigen ruimte';
  const family = inv.groupName || 'het gezin';

  // What would happen to my current space? Read once when the sheet opens; unknown → warn (safe side).
  const g = s.groupId;
  useEffect(() => {
    if (!g) return;
    let live = true;
    spaceStatus(g).then(r => { if (live) setStatus(r); }, () => { if (live) setStatus('error'); });
    return () => { live = false; };
  }, [g]);

  async function join() {
    setBusy(true); setErr(null); haptic(20);
    try {
      const r = await joinFamily({ uid: user.uid, email: user.email, displayName: user.displayName }, inv, s.groupId, s.groupIds);
      onDone(r === 'kept' ? `Welkom bij ${family}. ${mine} blijft bewaard onder Gezin.` : `Welkom bij ${family}`);
    } catch (e) { setErr(errText(e)); setBusy(false); }
  }

  const keep = status !== 'error' && status !== null && !(status.solo && status.empty);
  return (
    <Sheet open onClose={onClose}>
      <h2 className="k-sheet-h">Lid worden van {family}</h2>
      {err && <Note kind="bad">{err}</Note>}
      <p>Je deelt dan trips, checklists, taken en meldingen met {family}.</p>
      {status !== null && status !== 'error' && status.solo && status.empty && (
        <p className="muted" style={{ fontSize: 14 }}>{mine} is nog leeg en wordt opgeruimd.</p>
      )}
      {(keep || status === 'error') && (
        <Note>Je trips en camper in {mine} gaan niet mee. Ze blijven bewaard en je kunt er later naar terug via Gezin.</Note>
      )}
      <div className="k-sheet-actions">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>Annuleren</button>
        <button type="button" className="btn filled" disabled={busy || (status === null && !!g)} onClick={() => void join()}>{busy ? 'Bezig…' : 'Lid worden'}</button>
      </div>
    </Sheet>
  );
}
