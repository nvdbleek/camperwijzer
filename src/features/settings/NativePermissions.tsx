import { useCallback, useEffect, useState } from 'react';
import type { GeofenceStatus } from '@camperwijzer/geofence';
import { Icon, Sheet } from '../../ui';
import { sendTestPush } from '../../lib/messaging';
import { PERMISSIONS_CHANGED, geofenceStatus, isNative, openAppSettings, requestLocationPermissions } from '../../native';

const DISMISS_KEY = 'cw.permissionNudgeDismissed';

/** Android app only: current permissions + geofence status, refreshed when the app comes back to the foreground. */
export function useNativePermissions() {
  const native = isNative();
  const [status, setStatus] = useState<GeofenceStatus | null>(null);
  const [asked, setAsked] = useState(false);
  const refresh = useCallback(() => geofenceStatus().then(setStatus), []);

  useEffect(() => {
    if (!native) return;
    void refresh();
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [native, refresh]);

  const allGranted = !!status && status.location === 'granted' && status.background === 'granted' && status.notifications === 'granted';

  /** Asks Android; when it no longer asks (refused before), opens the app settings instead. */
  const request = useCallback(async () => {
    if (asked && !allGranted) { await openAppSettings(); return; }
    await requestLocationPermissions().catch(() => null);
    setAsked(true);
    await refresh();
    window.dispatchEvent(new Event(PERMISSIONS_CHANGED));
  }, [asked, allGranted, refresh]);

  return { native, status, allGranted, asked, request, refresh };
}

const ROWS: { key: 'notifications' | 'location' | 'background'; label: string; hint: string }[] = [
  { key: 'notifications', label: 'Meldingen', hint: 'taken op het juiste moment' },
  { key: 'location', label: 'Locatie', hint: 'aankomst bij een stop herkennen' },
  { key: 'background', label: 'Locatie: altijd toestaan', hint: 'ook als de app dicht is' },
];

function PermissionList({ status }: { status: GeofenceStatus }) {
  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 12px' }}>
      {ROWS.map(r => {
        const ok = status[r.key] === 'granted';
        return (
          <li key={r.key} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '4px 0' }}>
            <span style={{ color: ok ? 'var(--c-ok)' : 'var(--c-bad)', display: 'inline-flex' }}>
              <Icon name={ok ? 'check' : 'close'} size={20} />
            </span>
            <span><span style={{ fontWeight: 500 }}>{r.label}</span> <span className="muted" style={{ fontSize: 14 }}>· {ok ? 'aan' : r.hint}</span></span>
          </li>
        );
      })}
    </ul>
  );
}

/** "Meldingen" screen: readable permission status, a button to fix what's missing, and a test notification. */
export function NativePermissionsCard() {
  const p = useNativePermissions();
  const [msg, setMsg] = useState('');
  if (!p.native) return null;
  const s = p.status;
  async function test() {
    setMsg('Versturen…');
    try {
      const r = await sendTestPush();
      setMsg(r.sent ? 'Testmelding verstuurd.' : 'Geen toestel bereikt: sta meldingen toe en probeer opnieuw.');
    } catch (e) { setMsg(`Mislukt: ${(e as Error).message}`); }
  }
  return (
    <div className="card" style={{ cursor: 'default' }}>
      <div className="t">Locatie en meldingen</div>
      <p className="s">Voor meldingen bij aankomst en vertrek heeft de app locatie nodig, ook op de achtergrond. Alleen aankomst en vertrek worden bewaard, geen locatiespoor.</p>
      {s && <PermissionList status={s} />}
      {s && (
        <p className="s" style={{ marginTop: 0 }}>
          {s.regions > 0 ? `${s.regions} ${s.regions === 1 ? 'plek' : 'plekken'} bewaakt voor de huidige trip.` : 'Nog geen plekken bewaakt (thuislocatie of stop met locatie nodig).'}
        </p>
      )}
      <div className="row">
        {!p.allGranted && (
          <button className="btn filled" onClick={() => void p.request()}>
            {p.asked ? 'Open instellingen' : 'Locatie en meldingen toestaan'}
          </button>
        )}
        <button className="btn tonal" onClick={() => void test()}>Testmelding</button>
      </div>
      {msg && <p className="s">{msg}</p>}
    </div>
  );
}

/**
 * Start-up question in the Android app: a sheet on every start until everything is allowed
 * or the user picks "Niet meer vragen". "Later" hides it until the next start.
 */
let laterThisRun = false;
export function PermissionNudge() {
  const p = useNativePermissions();
  const [hidden, setHidden] = useState(() => laterThisRun || localStorage.getItem(DISMISS_KEY) === '1');
  if (!p.native || hidden || !p.status || p.allGranted) return null;
  const later = () => { laterThisRun = true; setHidden(true); };
  const never = () => { localStorage.setItem(DISMISS_KEY, '1'); setHidden(true); };
  return (
    <Sheet open onClose={later}>
      <h2 style={{ margin: '0 0 4px', fontSize: 20, fontWeight: 500 }}>Zet locatie en meldingen aan</h2>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>
        Dan krijg je de juiste checklist bij vertrek en aankomst, ook als de app dicht is. Kies bij locatie "Altijd toestaan".
      </p>
      <PermissionList status={p.status} />
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={never}>Niet meer vragen</button>
        <button className="btn" onClick={later}>Later</button>
        <button className="btn filled" onClick={() => void p.request()}>{p.asked ? 'Open instellingen' : 'Aanzetten'}</button>
      </div>
    </Sheet>
  );
}
