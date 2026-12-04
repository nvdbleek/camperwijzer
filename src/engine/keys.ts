import type { MomentKind, MomentRef } from '../model/types';

/** Stable key for a concrete moment: "vertrek", "aankomst-bestemming@s2", "dagelijks@s2@2026-12-21". */
export function momentKey(ref: MomentRef): string {
  return [ref.kind, ref.stopId, ref.date].filter(Boolean).join('@');
}

export function parseMomentKey(key: string): MomentRef {
  const [kind, stopId, date] = key.split('@');
  return { kind: kind as MomentKind, ...(stopId ? { stopId } : {}), ...(date ? { date } : {}) };
}

/** Check document id for an item at a moment. */
export function checkId(ref: MomentRef, itemKey: string): string {
  return `${momentKey(ref)}:${itemKey}`;
}

export function sameMoment(a: MomentRef, b: MomentRef): boolean {
  return momentKey(a) === momentKey(b);
}
