/**
 * Approval layer (DESIGN §11a), separate from the session: decides whether the signed-in user may use the app
 * or only sees the "nog alleen op uitnodiging" screen with the public guide.
 *
 * Approved = admin claim, OR accounts/{uid}.status == 'approved', OR a member of a group (users/{uid}.groups
 * not empty: users from before approval existed, and invitees who just accepted). This mirrors isApproved() in
 * firestore.rules; the rules are what actually enforce it.
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSession } from '../../app/session';
import { useDoc } from '../../lib/hooks';
import { P } from '../../model/paths';
import type { Account } from '../../model/access';
import { requestAccess } from './ops';

export type AccessState = 'signed-out' | 'loading' | 'approved' | 'pending' | 'rejected';

export interface Access {
  status: AccessState;
  /** Camperwijzer admin (custom claim admin: true): may approve access requests. */
  isAdmin: boolean;
  account: (Account & { id: string }) | null;
  /** Sending the access request failed (e.g. offline). */
  requestError: string | null;
  retry(): void;
}

/** Callable error → Dutch text (kept here: the group kit would pull its CSS into the start bundle). */
function requestErrorText(e: unknown): string {
  const code = String((e as { code?: string })?.code ?? '').replace(/^functions\//, '');
  if (code === 'unavailable' || code === 'deadline-exceeded') return 'Geen verbinding. Probeer het straks opnieuw.';
  if (code === 'failed-precondition') return 'Je e-mailadres is nog niet bevestigd.';
  return 'Je aanvraag kon niet verstuurd worden. Probeer het opnieuw.';
}

const NONE: Access = { status: 'signed-out', isAdmin: false, account: null, requestError: null, retry() {} };
const Ctx = createContext<Access>(NONE);

export function AccessProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const uid = user?.uid ?? null;
  const account = useDoc<Account>(uid ? P.account(uid) : null);
  const index = useDoc<{ groups?: string[] }>(uid ? P.user(uid) : null);
  const [claims, setClaims] = useState<{ uid: string; admin: boolean } | null>(null);
  useEffect(() => {
    if (!user) return;
    let live = true;
    user.getIdTokenResult()
      .then(r => { if (live) setClaims({ uid: user.uid, admin: r.claims.admin === true }); })
      .catch(() => { if (live) setClaims({ uid: user.uid, admin: false }); });
    return () => { live = false; };
  }, [user]);

  const isAdmin = !!uid && claims?.uid === uid && claims.admin;
  const loading = !!uid && (account.loading || index.loading || claims?.uid !== uid);
  const member = (index.data?.groups?.length ?? 0) > 0;
  const st = account.data?.status;
  const status: AccessState = !uid ? 'signed-out' : loading ? 'loading'
    : isAdmin || st === 'approved' || member ? 'approved'
    : st === 'rejected' ? 'rejected' : 'pending';

  // Ask the server once per user (and per retry) when there is no account doc yet, or when a member/admin
  // still has a non-approved one (the server then approves it). The server decides; this is only a trigger.
  const [attempt, setAttempt] = useState(0);
  const [requestError, setRequestError] = useState<string | null>(null);
  const asked = useRef<string | null>(null);
  const needsRequest = !!uid && !loading && (!account.data || (st !== 'approved' && (member || isAdmin)));
  useEffect(() => {
    if (!needsRequest || !uid) return;
    const key = `${uid}:${attempt}`;
    if (asked.current === key) return;
    asked.current = key;
    setRequestError(null);
    requestAccess().catch(e => setRequestError(requestErrorText(e)));
  }, [needsRequest, uid, attempt]);

  const value: Access = {
    status, isAdmin, account: account.data, requestError,
    retry: () => setAttempt(a => a + 1),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Outside an AccessProvider (tests): signed out, not an admin. */
export function useAccess(): Access {
  return useContext(Ctx);
}
