import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, memoryLocalCache, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { firebaseConfig } from './firebaseConfig';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
// Any Google account may sign in; using the app needs approval (DESIGN §11a).
googleProvider.setCustomParameters({ prompt: 'select_account' });

/** Offline-first: Firestore keeps a local cache and syncs when back online (DESIGN §8). */
/** Local testing against the Firebase emulators: VITE_USE_EMULATORS=1 (see `npm run dev:emu`). */
const EMU = import.meta.env.VITE_USE_EMULATORS === '1';

/**
 * Persistent cache (IndexedDB, shared by all tabs) so trips, checklists and queued writes survive an app
 * restart without network; memory cache where IndexedDB is missing (tests, some private modes) and against
 * the emulators. Writes are applied locally at once and synced later: UI code must not await them (lib/sync).
 */
const persistent = !EMU && typeof indexedDB !== 'undefined';
export const db = initializeFirestore(app, {
  localCache: persistent ? persistentLocalCache({ tabManager: persistentMultipleTabManager() }) : memoryLocalCache(),
});

if (EMU) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8089);
}
