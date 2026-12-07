/** Pure helpers for the settings feature (unit-tested). */
import type { MomentKind, NotificationPrefs, WeatherNotice } from '../../model/types';
import { DEFAULT_NOTIFICATIONS } from '../group/helpers';
import { t, type Key } from '../../i18n';

/** The moments a member can mute (DESIGN §6.1); label and hint are catalog keys. */
export const MOMENT_LABELS: { kind: MomentKind; label: Key; hint: Key }[] = [
  { kind: 'vooraf-14', label: 'notif.m.vooraf14', hint: 'notif.m.vooraf14.hint' },
  { kind: 'vooraf-7', label: 'notif.m.vooraf7', hint: 'notif.m.vooraf7.hint' },
  { kind: 'vooraf-2', label: 'notif.m.vooraf2', hint: 'notif.m.vooraf2.hint' },
  { kind: 'inpakken', label: 'notif.m.inpakken', hint: 'notif.m.inpakken.hint' },
  { kind: 'vertrek', label: 'notif.m.vertrek', hint: 'notif.m.vertrek.hint' },
  { kind: 'aankomst-tussenstop', label: 'notif.m.aankomstTussenstop', hint: 'notif.m.aankomstTussenstop.hint' },
  { kind: 'vertrek-tussenstop', label: 'notif.m.vertrekTussenstop', hint: 'notif.m.vertrekTussenstop.hint' },
  { kind: 'aankomst-bestemming', label: 'notif.m.aankomstBestemming', hint: 'notif.m.aankomstBestemming.hint' },
  { kind: 'dagelijks', label: 'notif.m.dagelijks', hint: 'notif.m.dagelijks.hint' },
  { kind: 'vertrek-bestemming', label: 'notif.m.vertrekBestemming', hint: 'notif.m.vertrekBestemming.hint' },
  { kind: 'thuis', label: 'notif.m.thuis', hint: 'notif.m.thuis.hint' },
];

/** Weather pushes (grown-ups only), each can be switched off; label and hint are catalog keys. */
export const WEATHER_NOTICES: { kind: WeatherNotice; label: Key; hint: Key }[] = [
  { kind: 'weer-info', label: 'notif.w.info', hint: 'notif.w.info.hint' },
  { kind: 'weer-alarm', label: 'notif.w.alarm', hint: 'notif.w.alarm.hint' },
  { kind: 'weer-plek', label: 'notif.w.plek', hint: 'notif.w.plek.hint' },
];

/** "00:00", "00:30", … "23:30". */
export const CLOCK_STEPS: string[] = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

/** Fills in missing fields of stored preferences with the defaults. */
export function normalizePrefs(p: Partial<NotificationPrefs> | undefined | null): NotificationPrefs {
  return {
    enabled: p?.enabled ?? DEFAULT_NOTIFICATIONS.enabled,
    mutedMoments: Array.isArray(p?.mutedMoments) ? p.mutedMoments : [],
    quietHours: p?.quietHours === undefined ? DEFAULT_NOTIFICATIONS.quietHours : p.quietHours,
  };
}

/** True for "HH:MM" 00:00–23:59. */
export function isClock(s: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

/** Human summary like "22:00 – 07:00 (9 uur)". */
export function quietSummary(q: NotificationPrefs['quietHours']): string {
  if (!q) return t('common.off');
  if (!isClock(q.start) || !isClock(q.end)) return `${q.start} – ${q.end}`;
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const mins = (toMin(q.end) - toMin(q.start) + 1440) % 1440;
  const h = mins / 60;
  const dur = Number.isInteger(h) ? t('quiet.hours', { count: h }) : t('quiet.hoursMin', { h: Math.floor(h), m: mins % 60 });
  return `${q.start} – ${q.end} (${dur})`;
}
