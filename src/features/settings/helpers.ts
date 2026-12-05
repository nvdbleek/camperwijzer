/** Pure helpers for the settings feature (unit-tested). */
import type { MomentKind, NotificationPrefs, WeatherNotice } from '../../model/types';
import { DEFAULT_NOTIFICATIONS } from '../group/helpers';

/** Dutch labels for the moments a member can mute (DESIGN §6.1). */
export const MOMENT_LABELS: { kind: MomentKind; label: string; hint: string }[] = [
  { kind: 'vooraf-14', label: 'Twee weken vooraf', hint: 'Vignet, camping mailen' },
  { kind: 'vooraf-7', label: 'Een week vooraf', hint: 'Kettingen passen, wegen' },
  { kind: 'vooraf-2', label: 'Twee dagen vooraf', hint: 'Laatste regelzaken' },
  { kind: 'inpakken', label: 'Inpakken', hint: 'Dag vóór vertrek' },
  { kind: 'vertrek', label: 'Vertrekochtend', hint: 'Twee uur voor vertrek' },
  { kind: 'aankomst-tussenstop', label: 'Aankomst tussenstop', hint: 'Korte opstelling' },
  { kind: 'vertrek-tussenstop', label: 'Vertrek tussenstop', hint: 'Kort vertreklijstje' },
  { kind: 'aankomst-bestemming', label: 'Aankomst bestemming', hint: 'Volledige opstelling' },
  { kind: 'dagelijks', label: 'Dagelijks op de bestemming', hint: 'Elke avond om 19:00' },
  { kind: 'vertrek-bestemming', label: 'Vertrek bestemming', hint: 'Opruimen en terugpakken' },
  { kind: 'thuis', label: 'Thuis', hint: 'Dag na terugkomst' },
];

/** Weather pushes (grown-ups only), each can be switched off. */
export const WEATHER_NOTICES: { kind: WeatherNotice; label: string; hint: string }[] = [
  { kind: 'weer-info', label: 'Weerbericht voor reisdagen', hint: 'De avond ervoor: het weer onderweg en waar je op moet letten' },
  { kind: 'weer-alarm', label: 'Weeralarm', hint: 'Gevaarlijk weer op de route: veel sneeuw, ijzel, zware windstoten' },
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
  if (!q) return 'Uit';
  if (!isClock(q.start) || !isClock(q.end)) return `${q.start} – ${q.end}`;
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const mins = (toMin(q.end) - toMin(q.start) + 1440) % 1440;
  const h = mins / 60;
  const dur = Number.isInteger(h) ? `${h} uur` : `${Math.floor(h)} u ${mins % 60} min`;
  return `${q.start} – ${q.end} (${dur})`;
}
