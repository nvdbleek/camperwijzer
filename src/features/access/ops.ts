/**
 * Access requests and approval (DESIGN §11a): the callable Cloud Functions. accounts/{uid} is written only by
 * those functions; the app only reads it.
 */
import { app } from '../../lib/firebase';
import type { AccountStatus } from '../../model/access';

/** Region of the Cloud Functions (functions/src/index.ts; same as lib/messaging FUNCTIONS_REGION). */
const FUNCTIONS_REGION = 'europe-west1';

async function call<I, O>(name: string, data: I): Promise<O> {
  // firebase/functions is loaded on first use (keeps it out of the start bundle).
  const { getFunctions, httpsCallable } = await import('firebase/functions');
  return (await httpsCallable<I, O>(getFunctions(app, FUNCTIONS_REGION), name)(data)).data;
}

/** Creates (or refreshes) my access request; existing members and admins are approved right away. */
export const requestAccess = () => call<null, { status: AccountStatus }>('requestAccess', null);
/** Admin only (custom claim, checked by the function). */
export const approveUser = (uid: string) => call<{ uid: string }, { status: AccountStatus }>('approveUser', { uid });
export const rejectUser = (uid: string) => call<{ uid: string }, { status: AccountStatus }>('rejectUser', { uid });
