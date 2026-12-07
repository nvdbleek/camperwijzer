import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithCredential, signInWithPopup, signOut, type User } from 'firebase/auth';
import { isNative, nativeGoogleSignIn, nativeSignOut } from '../native';
import { auth, googleProvider } from '../lib/firebase';
import { useDoc } from '../lib/hooks';
import { P } from '../model/paths';
import type { Group, Member } from '../model/types';
import { wipeOfflineDocuments } from '../features/documents/offline';

export interface Session {
  user: User | null;
  authLoading: boolean;
  /** The active group id (first of users/{uid}.groups), null = no group yet. */
  groupId: string | null;
  /** All group ids of users/{uid}.groups; the first one is the active group. */
  groupIds: string[];
  /** True while users/{uid} is still loading (groupId null does NOT yet mean "no group"). */
  groupLoading: boolean;
  group: (Group & { id: string }) | null;
  me: (Member & { id: string }) | null;
  login(): Promise<void>;
  logout(): Promise<void>;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  useEffect(() => onAuthStateChanged(auth, u => {
    // Nobody signed in (logout, revoked session): no travel documents may stay on this device.
    if (!u) void wipeOfflineDocuments();
    setUser(u);
    setAuthLoading(false);
  }), []);
  const userDoc = useDoc<{ groups?: string[] }>(user ? P.user(user.uid) : null);
  const groupIds = userDoc.data?.groups ?? [];
  const groupId = groupIds[0] ?? null;
  const group = useDoc<Group>(groupId ? P.group(groupId) : null).data;
  const me = useDoc<Member>(groupId && user ? P.member(groupId, user.uid) : null).data;
  const value: Session = {
    user, authLoading, groupId, groupIds, groupLoading: !!user && userDoc.loading, group, me,
    async login() {
      if (isNative()) await signInWithCredential(auth, await nativeGoogleSignIn());
      else await signInWithPopup(auth, googleProvider);
    },
    async logout() { await wipeOfflineDocuments(); if (isNative()) await nativeSignOut(); await signOut(auth); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}
