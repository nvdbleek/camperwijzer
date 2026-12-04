/**
 * Captures `beforeinstallprompt` as early as possible (it can fire before React mounts),
 * so InstallPrompt can offer "App installeren" later.
 */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(l => l());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); // we show our own banner
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => { deferred = null; installed = true; notify(); });
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return installed || window.matchMedia?.('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** iPhone/iPad Safari: no install prompt, only "Zet op beginscherm". */
export function isIosSafari(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  return /iPhone|iPad|iPod/i.test(ua) && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

export interface InstallState { canPrompt: boolean; standalone: boolean; ios: boolean }
let snapshot: InstallState = { canPrompt: false, standalone: false, ios: false };
export function installState(): InstallState {
  const next = { canPrompt: !!deferred, standalone: isStandalone(), ios: isIosSafari() };
  if (next.canPrompt !== snapshot.canPrompt || next.standalone !== snapshot.standalone || next.ios !== snapshot.ios) snapshot = next;
  return snapshot;
}
export function subscribeInstall(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

/** Shows the browser's install dialog. Resolves true when the user accepted. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  notify();
  return outcome === 'accepted';
}
