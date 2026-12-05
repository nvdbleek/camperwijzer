import type { ReactNode } from 'react';
import { useSession } from '../../app/session';
import { InstallPrompt, PushSettings } from '../../pwa';
import { isNative } from '../../native';
import { NativePermissionsCard } from './NativePermissions';

/** Notification controls on the "Meldingen" screen: web push + install (browser) or permissions (Android app). */
export function PushSettingsSlot({ children }: { children?: ReactNode }) {
  const { user } = useSession();
  const native = isNative();
  return (
    <div id="push-settings-slot">
      {!native && user && <PushSettings uid={user.uid} />}
      {!native && <InstallPrompt variant="button" />}
      {native && <NativePermissionsCard />}
      {children}
    </div>
  );
}
