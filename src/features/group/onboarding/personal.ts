/**
 * Pure helpers for optional families (DESIGN §3.1a): the personal space every new user starts in and the
 * dismissible "make it a family" nudge. No Firebase imports (unit-tested).
 */

/** Name of the automatic personal group: "Camper van <first name>", or "Mijn camper" without a name. */
export function personalGroupName(displayName: string | null | undefined): string {
  const first = (displayName ?? '').trim().split(/\s+/)[0] ?? '';
  return first ? `Camper van ${first}`.slice(0, 60) : 'Mijn camper';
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
