import { useState } from 'react';
import { where } from 'firebase/firestore';
import { AppBar, Empty, Page, haptic } from '../../ui';
import { useCollection } from '../../lib/hooks';
import { P } from '../../model/paths';
import type { Account } from '../../model/access';
import { Avatar, List, Row, errText, useSnack } from '../group/kit';
import { useAccess } from './AccessProvider';
import { approveUser, rejectUser } from './ops';

function when(ms: number): string {
  return new Date(ms).toLocaleString('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
}

/** Meer → Aanvragen (Camperwijzer admins only): pending access requests with Goedkeuren / Afwijzen. */
export function AanvragenPage() {
  const { isAdmin } = useAccess();
  // Only admins may list accounts (rules); others skip the listener.
  const list = useCollection<Account>(isAdmin ? P.accounts() : null, where('status', '==', 'pending'));
  const [busy, setBusy] = useState<string | null>(null);
  const [snack, show] = useSnack();
  const pending = [...list.data].sort((a, b) => a.requested - b.requested);

  async function act(a: Account & { id: string }, approve: boolean) {
    setBusy(a.id); haptic(20);
    try {
      await (approve ? approveUser : rejectUser)(a.id);
      show(approve ? `${a.name || a.email} heeft nu toegang` : `Aanvraag van ${a.name || a.email} afgewezen`);
    } catch (e) { show(errText(e)); }
    setBusy(null);
  }

  return (<>
    <AppBar title="Aanvragen" back="/meer" />
    <Page>
      {!isAdmin ? <Empty>Alleen beheerders van Camperwijzer zien de aanvragen.</Empty>
        : list.loading ? <Empty>Laden…</Empty>
        : list.error ? <Empty>Aanvragen konden niet geladen worden.</Empty>
        : pending.length === 0 ? <Empty>Geen open aanvragen.</Empty>
        : (
          <List>
            {pending.map(a => (
              <Row key={a.id} lead={<Avatar name={a.name || a.email} />}
                title={a.name || a.email}
                sub={<>{a.email} · {when(a.requested)}
                  <span className="row" style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <button className="btn filled" disabled={!!busy} onClick={() => act(a, true)}>{busy === a.id ? 'Bezig…' : 'Goedkeuren'}</button>
                    <button className="btn danger" disabled={!!busy} onClick={() => act(a, false)}>Afwijzen</button>
                  </span>
                </>} />
            ))}
          </List>
        )}
      <p className="muted" style={{ fontSize: 14, margin: '12px 4px' }}>
        Wie je goedkeurt, kan een eigen gezin maken. Wie door een gezin is uitgenodigd, heeft al toegang en staat hier niet.
      </p>
    </Page>
    {snack}
  </>);
}
