/**
 * PWA & push UI (DESIGN §7, §8). Mount points for the app shell:
 *
 *   <UpdateToast />            once, anywhere (registers the service worker; shows "Nieuwe versie")
 *   <PushListener uid={…} />   once when signed in (refreshes this device's token, in-app snackbar for pushes)
 *   <InstallPrompt />          e.g. on the start screen or in "Meer" (renders nothing when installed)
 *   <PushSettings uid={…} />   in the settings screen
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Icon } from '../ui';
import { useCollection } from '../lib/hooks';
import { P } from '../model/paths';
import type { FcmToken } from '../model/types';
import {
  disablePush, enablePush, onForegroundPush, pushPermission, pushSupported, refreshPushToken, removeDevice,
  sendTestPush, showLocalTestNotification, thisDeviceTokenId, type PushPermission,
} from '../lib/messaging';
import { applyUpdate, dismissSw, ensureServiceWorker, subscribeSw, swState } from './register';
import { installState, promptInstall, subscribeInstall } from './install';
import { parseChecks, type PushCheck, type PushData } from './notification';
import './pwa.css';

export { ensureServiceWorker } from './register';

/* ---------------- UpdateToast ---------------- */

/** "Nieuwe versie beschikbaar → Vernieuwen". Also registers the service worker on first mount. */
export function UpdateToast() {
  const s = useSyncExternalStore(subscribeSw, swState);
  useEffect(() => { void ensureServiceWorker(); }, []);
  useEffect(() => {
    if (!s.offlineReady) return;
    const t = setTimeout(dismissSw, 4000);
    return () => clearTimeout(t);
  }, [s.offlineReady]);
  if (s.needRefresh) {
    return (
      <div className="pwa-snackbar" role="status">
        <span>Nieuwe versie beschikbaar</span>
        <button className="pwa-snack-btn" onClick={() => void applyUpdate()}>Vernieuwen</button>
        <button className="icon-btn pwa-snack-close" aria-label="Later" onClick={dismissSw}><Icon name="close" size={20} /></button>
      </div>
    );
  }
  if (s.offlineReady) return <div className="pwa-snackbar" role="status"><span>Klaar voor gebruik zonder bereik</span></div>;
  return null;
}

/* ---------------- PushListener ---------------- */

interface Snack { title: string; body: string; url: string; tasks: PushCheck[] }

/** Fields of a foreground push the snackbar uses (web: FCM data; Android: notification data). */
export type ForegroundPush = Partial<Pick<PushData, 'title' | 'body' | 'url' | 'checkId' | 'checks'>>;

/** Tasks to tick from the snackbar: the single task ("Klaar") or the listed ones of a multi-task push. */
export function snackTasks(d: ForegroundPush): PushCheck[] {
  if (d.checkId) return [{ id: d.checkId, t: 'Klaar' }];
  return parseChecks(d.checks).slice(0, 3).map(c => ({ id: c.id, t: `✓ ${c.t}` }));
}

/** Trip id of an app path like "/trips/abc/vertrek". */
export const tripIdOf = (url: string) => /^\/trips\/([^/?#]+)/.exec(url)?.[1] ?? null;

/**
 * Keeps this device's push token fresh (lastSeen) and shows pushes that arrive while the app is open.
 * `onOpen` navigates in-app (pass react-router's navigate); default is a full page load.
 * `onTick` ticks a task of the push off (setCheck); without it the snackbar has no tick buttons.
 */
export function PushListener({ uid, onOpen, onTick, source }: {
  uid: string;
  onOpen?: (url: string) => void;
  onTick?: (tripId: string, checkId: string) => Promise<void>;
  /** Android app: native foreground pushes instead of web push (the native token is kept fresh by NativeBridge). */
  source?: (cb: (d: ForegroundPush) => void) => Promise<() => void>;
}) {
  const [snack, setSnack] = useState<Snack | null>(null);
  useEffect(() => { if (!source) refreshPushToken(uid).catch(() => {}); }, [uid, source]);
  useEffect(() => {
    let off = () => {};
    let alive = true;
    void (source ?? onForegroundPush)((d: ForegroundPush) => setSnack({
      title: d.title ?? 'Camperwijzer', body: d.body ?? '', url: d.url ?? '/', tasks: snackTasks(d),
    })).then(u => { if (alive) off = u; else u(); });
    return () => { alive = false; off(); };
  }, [source]);
  useEffect(() => {
    if (!snack) return;
    const t = setTimeout(() => setSnack(null), snack.tasks.length ? 20000 : 10000);
    return () => clearTimeout(t);
  }, [snack]);
  if (!snack) return null;
  const open = () => { setSnack(null); if (onOpen) onOpen(snack.url); else window.location.assign(snack.url); };
  const tripId = tripIdOf(snack.url);
  const tasks = onTick && tripId ? snack.tasks : [];
  const tick = (id: string) => {
    if (!onTick || !tripId) return;
    void onTick(tripId, id).catch(() => {});
    setSnack(s => {
      if (!s) return s;
      const rest = s.tasks.filter(t => t.id !== id);
      return rest.length ? { ...s, tasks: rest } : null;
    });
  };
  return (
    <div className="pwa-snackbar pwa-push" role="alert">
      <Icon name="bell" size={20} />
      <span className="pwa-snack-text">
        <b>{snack.title}</b>{snack.body && <small>{snack.body}</small>}
        {tasks.length > 0 && <span className="pwa-snack-tasks">
          {tasks.map(t => <button key={t.id} className="pwa-snack-btn pwa-snack-task" onClick={() => tick(t.id)}>{t.t}</button>)}
        </span>}
      </span>
      <button className="pwa-snack-btn" onClick={open}>Openen</button>
      <button className="icon-btn pwa-snack-close" aria-label="Sluiten" onClick={() => setSnack(null)}><Icon name="close" size={20} /></button>
    </div>
  );
}

/* ---------------- InstallPrompt ---------------- */

const DISMISS_KEY = 'cw.install.dismissed';

/** Banner with "Installeren" (Android/desktop Chrome) or the iPhone hint. Hidden once installed or dismissed. */
export function InstallPrompt({ variant = 'banner' }: { variant?: 'banner' | 'button' }) {
  const s = useSyncExternalStore(subscribeInstall, installState);
  const [dismissed, setDismissed] = useState(() => { try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; } });
  if (s.standalone) return null;
  if (variant === 'button') {
    return s.canPrompt ? <button className="btn tonal" onClick={() => void promptInstall()}><Icon name="plus" size={18} />App installeren</button> : null;
  }
  if (dismissed || (!s.canPrompt && !s.ios)) return null;
  const close = () => { try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* private mode */ } setDismissed(true); };
  return (
    <div className="pwa-banner" role="region" aria-label="App installeren">
      <img src="/pwa-192.png" alt="" width={40} height={40} />
      <div className="pwa-banner-text">
        <b>Camperwijzer als app</b>
        <small>{s.canPrompt ? 'Eigen icoon, werkt zonder bereik en met meldingen.' : 'Tik op Deel en kies "Zet op beginscherm". Daarna werken ook meldingen.'}</small>
      </div>
      {s.canPrompt && <button className="btn filled" onClick={() => void promptInstall()}>Installeren</button>}
      <button className="icon-btn" aria-label="Niet nu" onClick={close}><Icon name="close" size={20} /></button>
    </div>
  );
}

/* ---------------- PushSettings ---------------- */

const PERMISSION_TEXT: Record<PushPermission, string> = {
  unsupported: 'Deze browser ondersteunt geen pushmeldingen. Installeer de app (iPhone: Zet op beginscherm).',
  default: 'Meldingen staan nog niet aan op dit toestel.',
  granted: 'Toestemming gegeven.',
  denied: 'Meldingen zijn geblokkeerd. Zet ze aan via de site-instellingen van de browser (slotje in de adresbalk).',
};

function ago(ms: number): string {
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 2) return 'net nog';
  if (min < 60) return `${min} min geleden`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} uur geleden`;
  return `${Math.round(h / 24)} dagen geleden`;
}

/** Push on/off for this device, permission state, my devices and a test button. */
export function PushSettings({ uid }: { uid: string }) {
  const devices = useCollection<FcmToken>(P.tokens(uid));
  const [supported, setSupported] = useState<boolean | null>(null);
  const [perm, setPerm] = useState<PushPermission>(pushPermission);
  const [mine, setMine] = useState(thisDeviceTokenId);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { void pushSupported().then(setSupported); }, []);

  const enabledHere = !!mine && perm === 'granted' && devices.data.some(d => d.id === mine);
  const run = async (f: () => Promise<string | void>) => {
    setBusy(true); setMsg(null);
    try { const m = await f(); if (m) setMsg(m); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); setPerm(pushPermission()); setMine(thisDeviceTokenId()); }
  };
  const test = () => run(async () => {
    try {
      const r = await sendTestPush();
      return r.sent ? `Testmelding verstuurd naar ${r.sent} ${r.sent === 1 ? 'toestel' : 'toestellen'}.` : 'Geen toestel bereikt.';
    } catch {
      await showLocalTestNotification();
      return 'Server niet bereikbaar; lokale testmelding getoond.';
    }
  });

  const state: PushPermission = supported === false ? 'unsupported' : perm;
  return (
    <div className="pwa-push-settings">
      <div className="card" style={{ cursor: 'default' }}>
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <div>
            <div className="t">Meldingen op dit toestel</div>
            <div className="s">{enabledHere ? 'Aan' : PERMISSION_TEXT[state]}</div>
          </div>
          {state !== 'unsupported' && state !== 'denied' && (enabledHere
            ? <button className="btn" disabled={busy} onClick={() => run(() => disablePush(uid))}>Uitzetten</button>
            : <button className="btn filled" disabled={busy || supported === null} onClick={() => run(() => enablePush(uid))}>Aanzetten</button>)}
        </div>
        {enabledHere && <div className="row" style={{ marginTop: 12 }}>
          <button className="btn tonal" disabled={busy} onClick={() => void test()}><Icon name="bell" size={18} />Testmelding</button>
        </div>}
        {msg && <p className="s" role="status" style={{ margin: '12px 0 0' }}>{msg}</p>}
      </div>

      <h2 className="section-h"><span>Mijn toestellen</span></h2>
      {devices.loading ? <p className="muted">Laden…</p> : devices.data.length === 0
        ? <p className="muted">Nog geen toestellen met meldingen.</p>
        : [...devices.data].sort((a, b) => b.lastSeen - a.lastSeen).map(d => (
          <div key={d.id} className="card row" style={{ cursor: 'default', flexWrap: 'nowrap' }}>
            <Icon name={d.platform === 'android' ? 'van' : 'globe'} />
            <div style={{ flex: 1 }}>
              <div className="t">{d.device ?? 'Toestel'}{d.id === mine && <span className="badge" style={{ marginLeft: 8 }}>dit toestel</span>}</div>
              <div className="s">Laatst gezien {ago(d.lastSeen)}</div>
            </div>
            <button className="icon-btn" aria-label="Toestel verwijderen" disabled={busy} onClick={() => run(() => removeDevice(uid, d.id))}><Icon name="close" size={20} /></button>
          </div>
        ))}
    </div>
  );
}
