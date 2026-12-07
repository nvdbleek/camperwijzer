import { useState } from 'react';
import { where } from 'firebase/firestore';
import { AppBar, Empty, Page, haptic } from '../../ui';
import { useCollection } from '../../lib/hooks';
import { P } from '../../model/paths';
import type { Account } from '../../model/access';
import { Avatar, List, Row, errText, useSnack } from '../group/kit';
import { useAccess } from './AccessProvider';
import { approveUser, rejectUser } from './ops';
import { getLocale, useT } from '../../i18n';

function when(ms: number): string {
  return new Date(ms).toLocaleString(getLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
}

/** Meer → Aanvragen (Camperwijzer admins only): pending access requests with Goedkeuren / Afwijzen. */
export function AanvragenPage() {
  const { isAdmin } = useAccess();
  const t = useT();
  // Only admins may list accounts (rules); others skip the listener.
  const list = useCollection<Account>(isAdmin ? P.accounts() : null, where('status', '==', 'pending'));
  const [busy, setBusy] = useState<string | null>(null);
  const [snack, show] = useSnack();
  const pending = [...list.data].sort((a, b) => a.requested - b.requested);

  async function act(a: Account & { id: string }, approve: boolean) {
    setBusy(a.id); haptic(20);
    try {
      await (approve ? approveUser : rejectUser)(a.id);
      show(approve ? t('access.approved', { name: a.name || a.email }) : t('access.rejectedX', { name: a.name || a.email }));
    } catch (e) { show(errText(e)); }
    setBusy(null);
  }

  return (<>
    <AppBar title={t('access.requests')} back="/meer" />
    <Page>
      {!isAdmin ? <Empty>{t('access.adminOnly')}</Empty>
        : list.loading ? <Empty>{t('common.loading')}</Empty>
        : list.error ? <Empty>{t('access.loadFailed')}</Empty>
        : pending.length === 0 ? <Empty>{t('access.none')}</Empty>
        : (
          <List>
            {pending.map(a => (
              <Row key={a.id} lead={<Avatar name={a.name || a.email} />}
                title={a.name || a.email}
                sub={<>{a.email} · {when(a.requested)}
                  <span className="row" style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <button className="btn filled" disabled={!!busy} onClick={() => act(a, true)}>{busy === a.id ? t('common.busy') : t('access.approve')}</button>
                    <button className="btn danger" disabled={!!busy} onClick={() => act(a, false)}>{t('access.reject')}</button>
                  </span>
                </>} />
            ))}
          </List>
        )}
      <p className="muted" style={{ fontSize: 14, margin: '12px 4px' }}>
        {t('access.footer')}
      </p>
    </Page>
    {snack}
  </>);
}
