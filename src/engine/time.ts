/**
 * Time helpers for LocalDateTime ("YYYY-MM-DDTHH:mm", wall clock in an IANA zone) ↔ UTC millis.
 * Only Intl APIs, no dependencies: runs in browsers and on Node 22 (Cloud Functions).
 */
import type { LocalDateTime, Millis } from '../model/types';

export const DEFAULT_TZ = 'Europe/Amsterdam';
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    fmtCache.set(tz, f);
  }
  return f;
}

export interface WallClock { y: number; m: number; d: number; hh: number; mm: number; ss: number }

/** Wall-clock fields of a UTC instant in a timezone. */
export function wallClock(utc: Millis, tz: string): WallClock {
  const p: Record<string, number> = {};
  for (const part of fmt(tz).formatToParts(new Date(utc))) {
    if (part.type !== 'literal') p[part.type] = Number(part.value);
  }
  return { y: p.year, m: p.month, d: p.day, hh: p.hour === 24 ? 0 : p.hour, mm: p.minute, ss: p.second };
}

/** Offset (local − UTC) in ms of a timezone at a given instant. */
export function tzOffset(utc: Millis, tz: string): number {
  const t = Math.floor(utc / 1000) * 1000;
  const w = wallClock(t, tz);
  return Date.UTC(w.y, w.m - 1, w.d, w.hh, w.mm, w.ss) - t;
}

/** Parse "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm[:ss]" into numeric fields (no zone). */
export function parseLocal(ldt: LocalDateTime): WallClock {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(ldt ?? '');
  if (!m) throw new Error(`Ongeldige datum/tijd: ${ldt}`);
  return { y: +m[1], m: +m[2], d: +m[3], hh: +(m[4] ?? 0), mm: +(m[5] ?? 0), ss: +(m[6] ?? 0) };
}

export function isValidLocal(ldt: string | undefined | null): ldt is LocalDateTime {
  return !!ldt && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(ldt);
}

/**
 * Convert a wall-clock time in `tz` to UTC millis, DST-aware.
 * Non-existent times (spring-forward gap) shift forward by the gap; ambiguous times
 * (fall-back overlap) resolve to the later instant (standard time).
 */
export function localToUtc(ldt: LocalDateTime, tz: string): Millis {
  const w = parseLocal(ldt);
  const naive = Date.UTC(w.y, w.m - 1, w.d, w.hh, w.mm, w.ss);
  const off1 = tzOffset(naive, tz);
  let utc = naive - off1;
  const off2 = tzOffset(utc, tz);
  if (off2 !== off1) utc = naive - off2;
  return utc;
}

/** UTC millis → "YYYY-MM-DDTHH:mm" wall clock in tz. */
export function utcToLocal(utc: Millis, tz: string): LocalDateTime {
  const w = wallClock(utc, tz);
  return `${datePart(w.y, w.m, w.d)}T${pad(w.hh)}:${pad(w.mm)}`;
}

const pad = (n: number) => String(n).padStart(2, '0');
const datePart = (y: number, m: number, d: number) => `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;

/** Date part ("YYYY-MM-DD") of a LocalDateTime. */
export function dateOf(ldt: LocalDateTime): string { return ldt.slice(0, 10); }

/** Calendar arithmetic on "YYYY-MM-DD". */
export function addDays(date: string, n: number): string {
  const w = parseLocal(date);
  const t = new Date(Date.UTC(w.y, w.m - 1, w.d + n));
  return datePart(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** All dates from `from` (inclusive) to `to` (exclusive). */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d < to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

/** "YYYY-MM-DD" + "HH:mm" → LocalDateTime. */
export function at(date: string, time: string): LocalDateTime { return `${date}T${time}`; }
