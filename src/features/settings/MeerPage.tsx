import { useEffect, useState } from 'react';
import { AppBar, Note, Page, SectionHeader, Sheet, haptic } from '../../ui';
import { useSession } from '../../app/session';
import { listLegacyTrips, migrateLegacyTrips, saveMyName, useIsAdmin, useVehicles, type LegacyTripSummary } from '../../lib/groupOps';
import { ROLE_LABEL } from '../group/helpers';
import { Avatar, List, Row, errText, savedMsg, useSnack } from '../group/kit';
import { quietSummary, normalizePrefs } from './helpers';
import { useAccess } from '../access/AccessProvider';
import { LANG_NAMES, useI18n } from '../../i18n';
import { LanguageList } from '../../i18n/LanguagePicker';
import { settle } from '../../lib/sync';

const VERSION = (import.meta.env.VITE_APP_VERSION as string | undefined) ?? (import.meta.env.DEV ? 'dev' : '2.0');

export function MeerPage() {
  const s = useSession();
  const { t, lang } = useI18n();
  const admin = useIsAdmin();
  const { isAdmin: appAdmin } = useAccess();
  const vehicles = useVehicles().data;
  const [snack, show] = useSnack();
  const [legacy, setLegacy] = useState<LegacyTripSummary[]>([]);
  const [migrating, setMigrating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [logout, setLogout] = useState(false);
  const [naming, setNaming] = useState(false);
  const [picking, setPicking] = useState(false);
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
      show(r.copied ? `${t('meer.copied', { count: r.copied })}${r.skipped ? t('meer.skipped', { n: r.skipped }) : ''}` : t('meer.allThere'));
      setMigrating(false);
    } catch (e) { show(errText(e)); }
    setBusy(false);
  }

  return (<>
    <AppBar title={t('nav.more')} />
    <Page>
      <List>
        <Row lead={<Avatar name={s.me?.name ?? s.user?.displayName ?? '?'} />}
          title={s.me?.name ?? s.user?.displayName ?? t('meer.me')}
          sub={<>{s.user?.email}{s.me ? ` · ${t(ROLE_LABEL[s.me.role])}` : ''}{s.group ? ` · ${s.group.name}` : ''}</>}
          onClick={() => setNaming(true)} />
      </List>

      <SectionHeader>{t('meer.familyCamper')}</SectionHeader>
      <List>
        <Row icon="van" title={t('meer.camper')} sub={vehicles.length ? vehicles.map(v => v.name).join(', ') : t('meer.camperSub')} to="/camper" />
        <Row icon="people" title={t('nav.family')} sub={t('meer.familySub')} to="/gezin" />
        <Row icon="pin" title={t('meer.home')} to="/gezin/thuis" />
        <Row icon="map" title={t('supplies.title')} sub={t('supplies.meerSub')} to="/voorzieningen" />
        {s.me && s.me.role !== 'kind' && <Row icon="doc" title={t('docs.title')} sub={t('docs.meerSub')} to="/documenten" />}
      </List>

      <SectionHeader>{t('meer.forMe')}</SectionHeader>
      <List>
        <Row icon="bell" title={t('notif.title')} sub={prefs.enabled ? t('meer.notifOn', { quiet: quietSummary(prefs.quietHours) }) : t('common.off')} to="/meer/meldingen" />
        <Row icon="globe" title={t('lang.title')} sub={LANG_NAMES[lang]} onClick={() => setPicking(true)} />
      </List>

      <SectionHeader>{t('meer.help')}</SectionHeader>
      <List>
        <Row icon="book" title={t('nav.guide')} sub={t('meer.guideSub')} to="/gids" />
        {admin && legacy.length > 0 && (
          <Row icon="swap" title={t('meer.legacy')} sub={t('meer.legacySub', { count: legacy.length })} onClick={() => setMigrating(true)} />
        )}
      </List>

      <SectionHeader>{t('meer.account')}</SectionHeader>
      <List>
        {appAdmin && <Row icon="shield" title={t('access.requests')} sub={t('meer.requestsSub')} to="/meer/aanvragen" />}
        <Row icon="back" title={t('common.logout')} onClick={() => setLogout(true)} />
        <Row icon="info" title={t('meer.version')} trail={<span className="muted">{VERSION}</span>} />
      </List>
    </Page>

    <Sheet open={picking} onClose={() => setPicking(false)}>
      <h2 className="k-sheet-h">{t('lang.title')}</h2>
      <p className="muted" style={{ marginTop: 0 }}>{t('lang.hint')}</p>
      <LanguageList onPick={() => setPicking(false)} />
    </Sheet>

    <Sheet open={logout} onClose={() => setLogout(false)}>
      <h2 className="k-sheet-h">{t('meer.logoutQ')}</h2>
      <p>{t('meer.logoutText')}</p>
      <div className="k-sheet-actions">
        <button className="btn" onClick={() => setLogout(false)}>{t('common.cancel')}</button>
        <button className="btn filled" onClick={() => { haptic(20); void s.logout(); }}>{t('common.logout')}</button>
      </div>
    </Sheet>

    <Sheet open={migrating} onClose={() => !busy && setMigrating(false)}>
      <h2 className="k-sheet-h">{t('meer.legacy')}</h2>
      <p>{t('meer.legacyText')}</p>
      <ul>{legacy.map(x => <li key={x.id}>{x.name}</li>)}</ul>
      <Note>{t('meer.legacyNote')}</Note>
      <div className="k-sheet-actions">
        <button className="btn" disabled={busy} onClick={() => setMigrating(false)}>{t('common.cancel')}</button>
        <button className="btn filled" disabled={busy} onClick={migrate}>{busy ? t('common.busy') : t('meer.legacyGo')}</button>
      </div>
    </Sheet>

    {naming && <NameSheet initial={s.me?.name ?? ''} onClose={() => setNaming(false)} onSave={async name => {
      try {
        const r = await settle(saveMyName(s.groupId!, s.user!.uid, name), e => show(errText(e)));
        setNaming(false); show(savedMsg(r, t('meer.nameSaved')));
      } catch (e) { show(errText(e)); }
    }} />}
    {snack}
  </>);
}

function NameSheet({ initial, onClose, onSave }: { initial: string; onClose(): void; onSave(name: string): Promise<void> }) {
  const t = useI18n().t;
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onClose={onClose}>
      <form onSubmit={async e => { e.preventDefault(); if (!v.trim()) return; setBusy(true); await onSave(v); setBusy(false); }}>
        <h2 className="k-sheet-h">{t('meer.myName')}</h2>
        <div className="field"><label htmlFor="my-name">{t('meer.myNameHint')}</label><input id="my-name" value={v} maxLength={40} onChange={e => setV(e.target.value)} /></div>
        <div className="k-sheet-actions">
          <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" className="btn filled" disabled={busy || !v.trim()}>{t('common.save')}</button>
        </div>
      </form>
    </Sheet>
  );
}
