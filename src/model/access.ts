/**
 * Access requests and approval (DESIGN §11a). Shared by the app and the Cloud Functions.
 * accounts/{uid} is written ONLY by the Cloud Functions (admin SDK); the rules forbid every client write.
 */
import type { Millis } from './types';

export type AccountStatus = 'pending' | 'approved' | 'rejected';

/** How an account got approved: by an admin, by accepting an invite, as existing member, or as admin itself. */
export type ApprovalVia = 'beheerder' | 'uitnodiging' | 'lid' | 'admin';

export interface Account {
  email: string;
  name: string;
  status: AccountStatus;
  /** When the account first asked for access. */
  requested: Millis;
  decided?: Millis;
  /** uid of the admin who decided; absent when approved automatically. */
  decidedBy?: string;
  via?: ApprovalVia;
}
