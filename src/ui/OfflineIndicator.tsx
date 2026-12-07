import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { useT } from '../i18n';
import { usePendingWrites, useOnline } from '../lib/sync';

/** Writes are only "slow" (worth a hint) when the server has not confirmed them after this long. */
export const SLOW_SYNC_MS = 3000;

/**
 * Small bar above the navigation (DESIGN §8): "Offline — wijzigingen worden later gesynchroniseerd" while the
 * device is offline, or "Wijzigingen synchroniseren…" while tracked writes wait for the server for a while
 * (e.g. a dead network that still reports online). Renders nothing otherwise.
 */
export function OfflineIndicator() {
  const t = useT();
  const online = useOnline();
  const pending = usePendingWrites();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!pending) { setSlow(false); return; }
    const timer = setTimeout(() => setSlow(true), SLOW_SYNC_MS);
    return () => clearTimeout(timer);
  }, [pending > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  if (online && !(pending && slow)) return null;
  return (
    <div className="offline-bar" role="status" aria-live="polite">
      <Icon name={online ? 'swap' : 'info'} size={14} />
      <span>{online ? t('offline.syncing') : t('offline.banner')}</span>
    </div>
  );
}
