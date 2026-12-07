/**
 * Pure helpers for optional families (DESIGN §3.1a): the personal space every new user starts in and the
 * dismissible "make it a family" nudge. No Firebase imports (unit-tested).
 */

import { t } from '../../../i18n';

/** Name of the automatic personal group: "Camper van <first name>", or "Mijn camper" without a name (app language). */
export function personalGroupName(displayName: string | null | undefined): string {
  const first = (displayName ?? '').trim().split(/\s+/)[0] ?? '';
  return first ? t('group.personal', { name: first }).slice(0, 60) : t('group.personalNoName');
}

/** True for an automatic personal group name in any of the app languages (offered to rename when making a family). */
export function isPersonalGroupName(name: string): boolean {
  return /^(Camper van |Mijn camper$|Motorhome of |My motorhome$|Camping-car de |Mon camping-car$|Wohnmobil von |Mein Wohnmobil$|Autocaravana de |Mi autocaravana$)/.test(name);
}

/**
 * A group is "solo" when the signed-in user is its only member and nobody is invited yet. Unknown (still
 * loading) counts as not solo, so the nudge never flashes for a real family.
 */
export function isSolo(memberCount: number, inviteCount: number, loading: boolean): boolean {
  return !loading && memberCount === 1 && inviteCount === 0;
}

const key = (g: string) => `cw.gezinNudge.${g}`;

/** True when the nudge for this group was dismissed on this device. */
export function isNudgeDismissed(g: string): boolean {
  try { return globalThis.localStorage?.getItem(key(g)) === '1'; } catch { return false; }
}

export function dismissNudge(g: string): void {
  try { globalThis.localStorage?.setItem(key(g), '1'); } catch { /* private mode: ignore */ }
}
