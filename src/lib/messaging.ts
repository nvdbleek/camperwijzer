/**
 * Web push via Firebase Cloud Messaging (DESIGN §7.1, §8).
 * Each device stores its token at users/{uid}/tokens/{sha256(token)}; the Cloud Functions read
 * them with admin rights and delete tokens that FCM reports as unregistered.
 */
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import type { MessagePayload } from 'firebase/messaging';
import { app, db } from './firebase';
import { P } from '../model/paths';
import type { FcmToken } from '../model/types';
import { ensureServiceWorker } from '../pwa/register';

// firebase/messaging and firebase/functions are loaded on first use, so they stay out of the start bundle.
const messagingSdk = () => import('firebase/messaging');

/** Public VAPID key (Firebase console → Project settings → Cloud Messaging → Web Push certificates). */
const VAPID_KEY: string | undefined = import.meta.env.VITE_FCM_VAPID_KEY || undefined;
/** Region of the Cloud Functions (functions/src/index.ts). */
export const FUNCTIONS_REGION = 'europe-west1';
/** This device's token doc id, so the device list can mark "dit toestel". */
const LS_KEY = 'cw.push.tokenId';

export type PushPermission = 'unsupported' | NotificationPermission;

let supported: Promise<boolean> | null = null;
/** True when this browser can receive web push (service worker + Push API + Notification). */
export function pushSupported(): Promise<boolean> {
  supported ??= (typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator)
    ? messagingSdk().then(m => m.isSupported()).catch(() => false)
    : Promise.resolve(false);
  return supported;
}

export function pushPermission(): PushPermission {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

/** Doc id of this device's token, or null when push is not enabled here. */
export function thisDeviceTokenId(): string | null {
  try { return localStorage.getItem(LS_KEY); } catch { return null; }
}

export async function tokenId(token: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

/** Short human label, e.g. "Android · Chrome". No unique identifiers. */
export function deviceLabel(ua = navigator.userAgent): string {
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iPhone/iPad' : /Mac OS X/i.test(ua) ? 'Mac'
    : /Windows/i.test(ua) ? 'Windows' : /CrOS/i.test(ua) ? 'ChromeOS' : /Linux/i.test(ua) ? 'Linux' : 'Onbekend';
  const browser = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const installed = typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches;
  return `${os} · ${browser}${installed ? ' (app)' : ''}`;
}

async function currentToken(): Promise<string> {
  const reg = await ensureServiceWorker();
  if (!reg) throw new Error('Geen service worker: meldingen werken alleen in de geïnstalleerde of gepubliceerde app.');
  await navigator.serviceWorker.ready;
  const { getMessaging, getToken } = await messagingSdk();
  return getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
}

async function saveToken(uid: string, token: string): Promise<string> {
  const id = await tokenId(token);
  const data: FcmToken = { token, platform: 'web', device: deviceLabel(), lastSeen: Date.now() };
  await setDoc(doc(db, P.tokens(uid), id), data);
  const old = thisDeviceTokenId();
  if (old && old !== id) await deleteDoc(doc(db, P.tokens(uid), old)).catch(() => {});
  localStorage.setItem(LS_KEY, id);
  return id;
}

/** Ask permission (must be called from a click) and register this device. */
export async function enablePush(uid: string): Promise<void> {
  if (!(await pushSupported())) throw new Error('Deze browser ondersteunt geen pushmeldingen.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied'
    ? 'Meldingen zijn geblokkeerd. Zet ze aan via de site-instellingen van de browser.'
    : 'Geen toestemming voor meldingen.');
  await saveToken(uid, await currentToken());
}

/** Unregister this device: delete the FCM token and its Firestore doc. */
export async function disablePush(uid: string): Promise<void> {
  const id = thisDeviceTokenId();
  try {
    if (await pushSupported()) {
      const { deleteToken, getMessaging } = await messagingSdk();
      await deleteToken(getMessaging(app));
    }
  } catch { /* token already gone */ }
  if (id) await deleteDoc(doc(db, P.tokens(uid), id));
  localStorage.removeItem(LS_KEY);
}

/** Remove another device's token doc (e.g. an old phone). */
export async function removeDevice(uid: string, id: string): Promise<void> {
  if (id === thisDeviceTokenId()) return disablePush(uid);
  await deleteDoc(doc(db, P.tokens(uid), id));
}

/**
 * On app start: when this device has push enabled, refresh the token (FCM rotates them)
 * and its lastSeen. Silent; never prompts.
 */
export async function refreshPushToken(uid: string): Promise<void> {
  if (!thisDeviceTokenId() || pushPermission() !== 'granted' || !(await pushSupported())) return;
  await saveToken(uid, await currentToken());
}

/** Messages that arrive while the app is open and visible (the service worker handles the rest). */
export async function onForegroundPush(cb: (data: Record<string, string>, payload: MessagePayload) => void): Promise<() => void> {
  if (!(await pushSupported())) return () => {};
  const { getMessaging, onMessage } = await messagingSdk();
  return onMessage(getMessaging(app), p => cb(p.data ?? {}, p));
}

/** Ask the backend to push a test notification to all my devices (callable function `sendTestPush`). */
export async function sendTestPush(): Promise<{ sent: number; failed: number }> {
  const { getFunctions, httpsCallable } = await import('firebase/functions');
  const call = httpsCallable<void, { sent: number; failed: number }>(getFunctions(app, FUNCTIONS_REGION), 'sendTestPush');
  return (await call()).data;
}

/** Local test without the backend: shows a notification through the service worker. */
export async function showLocalTestNotification(): Promise<void> {
  const reg = await ensureServiceWorker();
  if (!reg) throw new Error('Geen service worker.');
  await reg.showNotification('Camperwijzer', { body: 'Testmelding van dit toestel', icon: '/pwa-192.png', badge: '/badge-96.png', tag: 'test', data: { url: '/' } });
}
