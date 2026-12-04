import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, memoryLocalCache, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { firebaseConfig } from './firebaseConfig';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ hd: 'bleeken.eu', prompt: 'select_account' });

/** Offline-first: Firestore keeps a local cache and syncs when back online (DESIGN §8). */
/** Local testing against the Firebase emulators: VITE_USE_EMULATORS=1 (see `npm run dev:emu`). */
const EMU = import.meta.env.VITE_USE_EMULATORS === '1';

export const db = initializeFirestore(app, {
  localCache: EMU ? memoryLocalCache() : persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

if (EMU) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8089);
}
