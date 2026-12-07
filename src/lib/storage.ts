/**
 * Cloud Storage for travel documents (storage.rules). Only imported by the lazily loaded documents feature,
 * so the Storage SDK stays out of the main bundle. Files are read with the authenticated SDK (getBytes);
 * the app never creates download URLs (no long-lived public token links).
 */
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage';
import { app } from './firebase';

let instance: FirebaseStorage | null = null;

export function storage(): FirebaseStorage {
  if (!instance) {
    instance = getStorage(app);
    if (import.meta.env.VITE_USE_EMULATORS === '1') connectStorageEmulator(instance, '127.0.0.1', 9199);
  }
  return instance;
}
