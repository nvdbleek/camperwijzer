import { useEffect, useState, type ReactNode } from 'react';
import { useSession } from '../../app/session';
import { InstallPrompt, PushSettings } from '../../pwa';
import { geofenceStatus, isNative, requestLocationPermissions } from '../../native';

/** Notification controls on the "Meldingen" screen: web push + install (browser) or location permission (Android app). */
export function PushSettingsSlot({ children }: { children?: ReactNode }) {
  const { user } = useSession();
  const native = isNative();
  const [status, setStatus] = useState<string>('');
  const refresh = () => geofenceStatus().then(s => setStatus(s ? JSON.stringify(s) : ''));
  useEffect(() => { if (native) void refresh(); }, [native]);
  return (
    <div id="push-settings-slot">
      {!native && user && <PushSettings uid={user.uid} />}
      {!native && <InstallPrompt variant="button" />}
      {native && (
        <div className="card" style={{ cursor: 'default' }}>
          <div className="t">Locatie</div>
          <p className="s">Voor meldingen bij aankomst en vertrek heeft de app locatie nodig, ook op de achtergrond: kies "Altijd toestaan".</p>
          <button className="btn tonal" onClick={() => requestLocationPermissions().then(refresh)}>Locatie en meldingen toestaan</button>
          {status && <p className="s" style={{ wordBreak: 'break-all' }}>{status}</p>}
        </div>
      )}
      {children}
    </div>
  );
}
