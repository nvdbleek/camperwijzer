import type { ReactNode } from 'react';

/**
 * SLOT FOR THE PWA/PUSH WORKSTREAM.
 * Placeholder where the push-notification controls (permission request, FCM token registration, test message)
 * will be rendered on the "Meldingen" screen. For now it only renders its children.
 * The push workstream may replace the body of this component; keep the export name and the element id.
 */
export function PushSettingsSlot({ children }: { children?: ReactNode }) {
  return <div id="push-settings-slot">{children}</div>;
}
