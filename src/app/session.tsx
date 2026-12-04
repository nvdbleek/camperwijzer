import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithCredential, signInWithPopup, signOut, type User } from 'firebase/auth';
import { isNative, nativeGoogleSignIn, nativeSignOut } from '../native';
import { auth, googleProvider } from '../lib/firebase';
import { useDoc } from '../lib/hooks';
import { P } from '../model/paths';
import type { Group, Member } from '../model/types';

export interface Session {
  user: User | null;
  authLoading: boolean;
  /** The active group id (first of users/{uid}.groups), null = no group yet. */
  groupId: string | null;
  group: (Group & { id: string }) | null;
  me: (Member & { id: string }) | null;
  login(): Promise<void>;
  logout(): Promise<void>;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  useEffect(() => onAuthStateChanged(auth, u => { setUser(u); setAuthLoading(false); }), []);
  const userDoc = useDoc<{ groups?: string[] }>(user ? P.user(user.uid) : null);
  const groupId = userDoc.data?.groups?.[0] ?? null;
  const group = useDoc<Group>(groupId ? P.group(groupId) : null).data;
  const me = useDoc<Member>(groupId && user ? P.member(groupId, user.uid) : null).data;
  const value: Session = {
    user, authLoading, groupId, group, me,
    async login() {
      if (isNative()) await signInWithCredential(auth, await nativeGoogleSignIn());
      else await signInWithPopup(auth, googleProvider);
    },
    async logout() { if (isNative()) await nativeSignOut(); await signOut(auth); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}
