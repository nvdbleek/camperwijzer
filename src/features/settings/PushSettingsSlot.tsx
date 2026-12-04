import type { ReactNode } from 'react';
import { useSession } from '../../app/session';
import { InstallPrompt, PushSettings } from '../../pwa';

/** Push-notification controls on the "Meldingen" screen (per device) plus the install button. */
export function PushSettingsSlot({ children }: { children?: ReactNode }) {
  const { user } = useSession();
  return (
    <div id="push-settings-slot">
      {user && <PushSettings uid={user.uid} />}
      <InstallPrompt variant="button" />
      {children}
    </div>
  );
}
