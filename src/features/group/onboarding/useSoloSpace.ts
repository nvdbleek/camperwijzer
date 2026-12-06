/**
 * Optional families (DESIGN §3.1a): is the active group still a one-person space, and are there invites
 * waiting for me elsewhere? Kept free of groupOps so the Trips start screen stays in the small main bundle.
 */
import { useEffect, useState } from 'react';
import { useSession } from '../../../app/session';
import { useCollection } from '../../../lib/hooks';
import { P } from '../../../model/paths';
import type { PendingInvite } from '../../../lib/groupOps';
import { dismissNudge, isNudgeDismissed, isSolo } from './personal';

export interface SoloSpace {
  /** I am the only member and nobody is invited yet. */
  solo: boolean;
  /** The nudge was dismissed on this device ("Niet nu"). */
  dismissed: boolean;
  dismiss(): void;
}

export function useSoloSpace(): SoloSpace {
  const { groupId, me } = useSession();
  const admin = me?.role === 'beheerder';
  const members = useCollection<{ name: string }>(groupId ? P.members(groupId) : null);
  // Only beheerders may list invites (rules); a non-admin is never alone in a group anyway.
  const invites = useCollection<{ email: string }>(groupId && admin ? P.invites(groupId) : null);
  const [dismissed, setDismissed] = useState(() => (groupId ? isNudgeDismissed(groupId) : false));
  useEffect(() => { setDismissed(groupId ? isNudgeDismissed(groupId) : false); }, [groupId]);
  return {
    solo: admin && isSolo(members.data.length, invites.data.length, members.loading || invites.loading),
    dismissed,
    dismiss() { if (groupId) dismissNudge(groupId); setDismissed(true); },
  };
}

/** Invites addressed to me in OTHER groups (collectionGroup query), only looked up when `enabled`. */
export function useMyInvites(enabled: boolean): { invites: PendingInvite[]; reload(): void } {
  const { user, groupIds } = useSession();
  const email = user?.email ?? '';
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [tick, setTick] = useState(0);
  const known = groupIds.join(',');
  useEffect(() => {
    if (!enabled || !email) { setInvites([]); return; }
    let live = true;
    import('../../../lib/groupOps')
      .then(m => m.findMyInvites(email))
      .then(r => { if (live) setInvites(r.filter(i => !known.split(',').includes(i.groupId))); })
      .catch(() => { if (live) setInvites([]); });
    return () => { live = false; };
  }, [enabled, email, known, tick]);
  return { invites, reload: () => setTick(t => t + 1) };
}
