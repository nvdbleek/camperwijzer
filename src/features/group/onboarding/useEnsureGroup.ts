/**
 * Optional families (DESIGN §3.1a): a signed-in user without a group and without a pending invite gets a
 * personal group right away, so the app is usable immediately. Runs only where group creation happened
 * before (the Onboarding screen, i.e. once the user is allowed into the app).
 */
import { useEffect, useRef, useState } from 'react';
import { createPersonalGroup, type Me, type PendingInvite } from '../../../lib/groupOps';

export interface EnsureGroup {
  /** The personal group is being (or about to be) created: show a short "getting ready" state. */
  creating: boolean;
  error: string | null;
  retry(): void;
}

/**
 * `invites`: null while still looking them up. `allowed`: the user may create a group at all (verified
 * address on the allowed domain). Creates at most once per mount; createPersonalGroup itself re-checks the
 * users/{uid} index so a slow session listener never leads to a second group.
 */
export function useEnsureGroup(me: Me, invites: PendingInvite[] | null, allowed: boolean, timezone: string, errText: (e: unknown) => string): EnsureGroup {
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const want = allowed && invites !== null && invites.length === 0;
  useEffect(() => {
    if (!want || started.current) return;
    started.current = true;
    setError(null);
    createPersonalGroup(me, timezone)
      .catch(e => { setError(errText(e)); started.current = false; });
    // On success the session switches to the app shell by itself (this screen unmounts).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, attempt]);
  return { creating: want && !error, error, retry: () => setAttempt(a => a + 1) };
}
