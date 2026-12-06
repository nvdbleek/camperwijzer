import { useEffect, useState } from 'react';
import { AppBar, Note, Page, SectionHeader, Sheet, haptic } from '../../ui';
import { useSession } from '../../app/session';
import { listLegacyTrips, migrateLegacyTrips, saveMyName, useIsAdmin, useVehicles, type LegacyTripSummary } from '../../lib/groupOps';
import { ROLE_LABEL } from '../group/helpers';
import { Avatar, List, Row, errText, useSnack } from '../group/kit';
import { quietSummary, normalizePrefs } from './helpers';
import { useAccess } from '../access/AccessProvider';

const VERSION = (import.meta.env.VITE_APP_VERSION as string | undefined) ?? (import.meta.env.DEV ? 'ontwikkeling' : '2.0');

export function MeerPage() {
  const s = useSession();
  const admin = useIsAdmin();
  const { isAdmin: appAdmin } = useAccess();
  const vehicles = useVehicles().data;
  const [snack, show] = useSnack();
  const [legacy, setLegacy] = useState<LegacyTripSummary[]>([]);
  const [migrating, setMigrating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [logout, setLogout] = useState(false);
  const [naming, setNaming] = useState(false);
  const prefs = normalizePrefs(s.me?.notifications);

  useEffect(() => {
    if (!admin) return;
    let live = true;
    listLegacyTrips().then(r => { if (live) setLegacy(r); });
    return () => { live = false; };
  }, [admin]);

  async function migrate() {
    setBusy(true);
    try {
      const r = await migrateLegacyTrips(s.groupId!, s.user!.uid, s.group?.timezone ?? 'Europe/Amsterdam');
      show(r.copied ? `${r.copied} trip${r.copied === 1 ? '' : 's'} overgenomen${r.skipped ? `, ${r.skipped} stonden er al` : ''}` : 'Alle oude trips stonden er al');
      setMigrating(false);
    } catch (e) { show(errText(e)); }
    setBusy(false);
  }

  return (<>
    <AppBar title="Meer" />
    <Page>
      <List>
        <Row lead={<Avatar name={s.me?.name ?? s.user?.displayName ?? '?'} />}
          title={s.me?.name ?? s.user?.displayName ?? 'Ik'}
          sub={<>{s.user?.email}{s.me ? ` · ${ROLE_LABEL[s.me.role]}` : ''}{s.group ? ` · ${s.group.name}` : ''}</>}
          onClick={() => setNaming(true)} />
      </List>

      <SectionHeader>Gezin & camper</SectionHeader>
      <List>
        <Row icon="van" title="Camper" sub={vehicles.length ? vehicles.map(v => v.name).join(', ') : 'Voertuigprofiel en onderhoud'} to="/camper" />
        <Row icon="people" title="Gezin" sub="Leden, uitnodigingen en profielen" to="/gezin" />
        <Row icon="pin" title="Thuislocatie" to="/gezin/thuis" />
      </List>

      <SectionHeader>Voor mij</SectionHeader>
      <List>
        <Row icon="bell" title="Meldingen" sub={prefs.enabled ? `Aan · stille uren ${quietSummary(prefs.quietHours)}` : 'Uit'} to="/meer/meldingen" />
      </List>

      <SectionHeader>Hulp</SectionHeader>
      <List>
        <Row icon="book" title="Gids" sub="Handleidingen en uitleg" to="/gids" />
        {admin && legacy.length > 0 && (
          <Row icon="swap" title="Oude trips overnemen" sub={`${legacy.length} trip${legacy.length === 1 ? '' : 's'} uit de eerste versie`} onClick={() => setMigrating(true)} />
        )}
      </List>

      <SectionHeader>Account</SectionHeader>
      <List>
        {appAdmin && <Row icon="shield" title="Aanvragen" sub="Nieuwe accounts goedkeuren of afwijzen" to="/meer/aanvragen" />}
        <Row icon="back" title="Uitloggen" onClick={() => setLogout(true)} />
        <Row icon="info" title="Versie" trail={<span className="muted">{VERSION}</span>} />
      </List>
    </Page>

    <Sheet open={logout} onClose={() => setLogout(false)}>
      <h2 className="k-sheet-h">Uitloggen?</h2>
      <p>Je krijgt op dit toestel geen meldingen meer tot je weer inlogt.</p>
      <div className="k-sheet-actions">
        <button className="btn" onClick={() => setLogout(false)}>Annuleren</button>
        <button className="btn filled" onClick={() => { haptic(20); void s.logout(); }}>Uitloggen</button>
      </div>
    </Sheet>

    <Sheet open={migrating} onClose={() => !busy && setMigrating(false)}>
      <h2 className="k-sheet-h">Oude trips overnemen</h2>
      <p>Deze trips uit de eerste versie worden naar jullie gezin gekopieerd, met wat er al afgevinkt is. De originelen blijven bestaan; trips die er al staan worden overgeslagen.</p>
      <ul>{legacy.map(t => <li key={t.id}>{t.name}</li>)}</ul>
      <Note>Vertrekdatum en stops vul je daarna zelf in bij de trip.</Note>
      <div className="k-sheet-actions">
        <button className="btn" disabled={busy} onClick={() => setMigrating(false)}>Annuleren</button>
        <button className="btn filled" disabled={busy} onClick={migrate}>{busy ? 'Bezig…' : 'Overnemen'}</button>
      </div>
    </Sheet>

    {naming && <NameSheet initial={s.me?.name ?? ''} onClose={() => setNaming(false)} onSave={async name => {
      try { await saveMyName(s.groupId!, s.user!.uid, name); setNaming(false); show('Naam opgeslagen'); } catch (e) { show(errText(e)); }
    }} />}
    {snack}
  </>);
}

function NameSheet({ initial, onClose, onSave }: { initial: string; onClose(): void; onSave(name: string): Promise<void> }) {
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onClose={onClose}>
      <form onSubmit={async e => { e.preventDefault(); if (!v.trim()) return; setBusy(true); await onSave(v); setBusy(false); }}>
        <h2 className="k-sheet-h">Mijn naam</h2>
        <div className="field"><label htmlFor="my-name">Zo zien de anderen je</label><input id="my-name" value={v} maxLength={40} onChange={e => setV(e.target.value)} /></div>
        <div className="k-sheet-actions">
          <button type="button" className="btn" onClick={onClose}>Annuleren</button>
          <button type="submit" className="btn filled" disabled={busy || !v.trim()}>Opslaan</button>
        </div>
      </form>
    </Sheet>
  );
}
