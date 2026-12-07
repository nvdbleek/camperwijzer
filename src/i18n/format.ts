/** Dates, numbers and moment labels in the active language (Intl with the active locale). */
import type { MomentKind, MomentRef, Trip } from '../model/types';
import { shortDate } from '../engine/labels';
import { stopOf } from '../engine/moments';
import { getLang, getLocale, t, type Key } from './index';

/** "ma 6 jan" / "Mon 6 Jan" for "2030-01-06" (Dutch keeps the engine's exact format). */
export function fmtShortDate(date: string): string {
  if (getLang() === 'nl') return shortDate(date);
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return date;
  return new Intl.DateTimeFormat(getLocale(), { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(Date.UTC(y, m - 1, d));
}

/** "6 jan 2030" for "2030-01-06" (calendar date, no zone shift). */
export function fmtIsoDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }): string {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(getLocale(), opts);
}

/** Number in the active locale ("1,5" / "1.5"). */
export function fmtNumber(n: number, opts?: Intl.NumberFormatOptions): string {
  return n.toLocaleString(getLocale(), opts);
}

export const momentKindLabel = (kind: MomentKind): string => t(`moment.${kind}` as Key);

/** Label for a concrete moment, e.g. "Aankomst Camping Voorbeeld", "Dagelijks · ma 6 jan" (client twin of engine momentLabel). */
export function momentTitle(ref: MomentRef, trip?: Trip): string {
  const stop = trip ? stopOf(trip, ref) : undefined;
  switch (ref.kind) {
    case 'aankomst-tussenstop': case 'aankomst-bestemming':
      return stop?.name ? t('moment.arriveAt', { name: stop.name }) : momentKindLabel(ref.kind);
    case 'vertrek-tussenstop': case 'vertrek-bestemming':
      return stop?.name ? t('moment.departFrom', { name: stop.name }) : momentKindLabel(ref.kind);
    case 'dagelijks':
      return ref.date ? t('moment.dailyOn', { date: fmtShortDate(ref.date) }) : momentKindLabel('dagelijks');
    default:
      return momentKindLabel(ref.kind);
  }
}

const HP: Record<string, string> = { nl: 'pk', en: 'hp', fr: 'ch', de: 'PS', es: 'CV' };
/** Engine text from the (Dutch) catalogue in the app language: "140 pk" → "140 hp" / "140 PS" / … */
export function localizeEngine(s: string): string {
  const lang = getLang();
  if (lang === 'nl') return s;
  return s.replace(/(\d)\s*pk\b/g, `$1 ${HP[lang]}`);
}
