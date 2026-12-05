/// <reference types="vite-plugin-pwa/client" />
/**
 * One service worker for offline AND push. Registered once, lazily, by whoever needs it first
 * (UpdateToast on app start, or messaging when enabling push).
 */
import { registerSW } from 'virtual:pwa-register';

export interface SwState { needRefresh: boolean; offlineReady: boolean }

let state: SwState = { needRefresh: false, offlineReady: false };
const listeners = new Set<() => void>();
let updateSW: ((reload?: boolean) => Promise<void>) | null = null;
let registration: Promise<ServiceWorkerRegistration | null> | null = null;

function set(patch: Partial<SwState>) {
  state = { ...state, ...patch };
  listeners.forEach(l => l());
}

export const swSupported = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

/** In the Android app the bundle ships inside the APK: no service worker (it would serve an old build from cache). */
const inNativeApp = () =>
  typeof window !== 'undefined' &&
  !!(window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();

/** Registers the service worker (idempotent) and resolves with its registration, or null when unsupported. */
export function ensureServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (registration) return registration;
  if (swSupported() && inNativeApp()) {
    // Remove a worker left behind by an earlier build of the app; reload once so its cache stops serving.
    registration = navigator.serviceWorker.getRegistrations().then(async regs => {
      if (regs.length) {
        await Promise.all(regs.map(r => r.unregister()));
        await caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k)))).catch(() => {});
        if (navigator.serviceWorker.controller) location.reload();
      }
      return null;
    });
    return registration;
  }
  if (!swSupported() || import.meta.env.DEV) {
    // No service worker in `vite dev` (devOptions.enabled = false): push then needs a production build/preview.
    registration = Promise.resolve(null);
    return registration;
  }
  registration = new Promise(resolve => {
    updateSW = registerSW({
      immediate: true,
      onNeedRefresh: () => set({ needRefresh: true }),
      onOfflineReady: () => set({ offlineReady: true }),
      onRegisteredSW: (_url, reg) => {
        resolve(reg ?? null);
        // Check for a new version every hour while the app is open.
        if (reg) setInterval(() => { void reg.update().catch(() => {}); }, 60 * 60 * 1000);
      },
      onRegisterError: () => resolve(null),
    });
  });
  return registration;
}

export const swState = () => state;
export function subscribeSw(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
export function dismissSw() { set({ needRefresh: false, offlineReady: false }); }
/** Activates the waiting service worker and reloads the page. */
export async function applyUpdate() { await updateSW?.(true); }
