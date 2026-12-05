/**
 * Vehicle maintenance (DESIGN §4, §7.4): defaults, due dates and reminder stages.
 * Pure (no Firebase): shared by the app and the Cloud Functions tick.
 */
import type { MaintenanceItem } from './types';

/**
 * Editable defaults for a Dutch-registered diesel motorhome ≤ 3500 kg (e.g. Carado I338 on a Fiat
 * Ducato). Due dates stay empty: the family fills in the real dates (kentekenbewijs, keuringsrapport,
 * serviceboekje). Sources, checked 2026-12:
 * - apk: diesel kampeerauto ≤ 3500 kg is an M1 vehicle: first APK 3 years after the first admission
 *   (datum eerste toelating), then every year (petrol/electric: 4, then every 2, from 8 years yearly).
 *   ANWB Camping "APK overschrijden bij campers en caravans"; RDW "busje naar kampeerauto" (categorie M).
 * - gaskeuring: not mandatory for NL-registered vehicles; ANWB advises every 2 years. Germany's DVGW
 *   G 607 test (every 2 years) is mandatory only for German-registered vehicles, but campsites,
 *   ferries and insurers may ask for a valid certificate (Bürstner helpcenter "G607 test").
 * - dichtheid: the Carado leak-tightness warranty requires a yearly leak test at a Carado dealer
 *   (Carado FAQ "What are the benefits of a leakage test"; check the warranty booklet for the term).
 * - onderhoud: Fiat Ducato service: yearly or at the mileage on the service indicator, whichever
 *   comes first (serviceboekje; the km interval differs per engine/Euro class).
 * - truma: Truma Combi heater and gas system service by a Truma service partner; 2 years is a
 *   common advice, not a rule.
 * - gasdrukregelaar: gas pressure regulator and high-pressure hoses: replace after 10 years
 *   (Truma via promobil "Truma Sicherheitstipp: Gassicherheit im Wohnmobil"; date on the part).
 * - banden: motorhome tyres: replace after about 6 years (DOT code on the sidewall), even with tread left.
 * - accu: AGM leisure battery: yearly check (charge, terminals); replace typically after 5–7 years.
 * - brandblusser: check every 2 years (date on the label), yearly for heavy use.
 * - verbanddoos: first-aid kit mandatory in Austria and Germany; due = earliest expiry date inside.
 * - hesjes: safety vests (Austria: driver; many countries: everyone leaving the vehicle) and the
 *   warning triangle: check yearly before the winter trip.
 */
export const MAINTENANCE_DEFAULTS: MaintenanceItem[] = [
  { key: 'apk', label: 'APK', due: '', intervalMonths: 12 },
  { key: 'gaskeuring', label: 'Gaskeuring', due: '', intervalMonths: 24 },
  { key: 'dichtheid', label: 'Dichtheidscontrole (vochtmeting)', due: '', intervalMonths: 12 },
  { key: 'onderhoud', label: 'Onderhoudsbeurt chassis', due: '', intervalMonths: 12 },
  { key: 'truma', label: 'Truma-onderhoud', due: '', intervalMonths: 24 },
  { key: 'gasdrukregelaar', label: 'Gasdrukregelaar en gasslangen vervangen', due: '', intervalMonths: 120 },
  { key: 'banden', label: 'Banden vervangen (leeftijd)', due: '', intervalMonths: 72 },
  { key: 'accu', label: 'Accu controleren', due: '', intervalMonths: 12 },
  { key: 'brandblusser', label: 'Brandblusser', due: '', intervalMonths: 24 },
  { key: 'verbanddoos', label: 'Verbanddoos (houdbaarheid)', due: '', intervalMonths: 60 },
  { key: 'hesjes', label: 'Veiligheidshesjes en gevarendriehoek', due: '', intervalMonths: 12 },
];

/** Short explanation under a default item (not stored). */
export const MAINTENANCE_HINTS: Record<string, string> = {
  apk: 'Diesel-camper tot 3500 kg: eerste APK 3 jaar na de eerste toelating, daarna elk jaar. Datum staat bij de RDW.',
  gaskeuring: 'In Nederland niet verplicht, wel aangeraden elke 2 jaar. Campings en veerboten vragen soms een G 607-bewijs.',
  dichtheid: 'Elk jaar bij de dealer: voorwaarde voor de dichtheidsgarantie.',
  onderhoud: 'Fiat Ducato: elk jaar, of eerder als de service-indicator het aangeeft.',
  truma: 'Verwarming en gasinstallatie laten nakijken door een Truma-servicepartner.',
  gasdrukregelaar: 'Uiterlijk 10 jaar na de datum op regelaar en slangen.',
  banden: 'Na ± 6 jaar vervangen, ook met genoeg profiel. Leeftijd: DOT-code op de band.',
  accu: 'AGM: laadtoestand en polen controleren; meestal na 5–7 jaar vervangen.',
  brandblusser: 'Datum staat op het label.',
  verbanddoos: 'Verplicht in Oostenrijk en Duitsland. Vul de eerste houdbaarheidsdatum in.',
  hesjes: 'Een hesje per persoon binnen handbereik, en de gevarendriehoek.',
};

/** YYYY-MM-DD of a local Date. */
export function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function parseIso(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? '');
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(t);
  return d.getUTCMonth() === Number(m[2]) - 1 ? t : null;
}

/** Whole calendar days from `today` to `due` (negative = overdue), null when `due` is not a date. */
export function daysUntil(due: string, today: string): number | null {
  const a = parseIso(today), b = parseIso(due);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86_400_000);
}

/** Adds months to a YYYY-MM-DD date, clamping to the end of the month (31 jan + 1 → 28/29 feb). */
export function addMonths(date: string, months: number): string {
  const t = parseIso(date);
  if (t === null) return date;
  const d = new Date(t);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + months, day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return isoDate(new Date(y, m, Math.min(day, last)));
}

/** Days before the due date that count as "binnenkort" (and get the first reminder). */
export const SOON_DAYS = 30;

export type DueState = 'onbekend' | 'verlopen' | 'vandaag' | 'binnenkort' | 'ok';

export interface DueInfo {
  state: DueState;
  days: number | null;
  /** Relative text: "Verloopt over 12 dagen". */
  label: string;
  /** Status chip: "Te laat" / "Binnen 30 dagen" / "Ok" / "Datum invullen". */
  chip: string;
}

const CHIP: Record<DueState, string> = {
  onbekend: 'Datum invullen', verlopen: 'Te laat', vandaag: 'Vandaag', binnenkort: `Binnen ${SOON_DAYS} dagen`, ok: 'Ok',
};

/** Status of a maintenance item. "binnenkort" = within `soonDays` (default 30, DESIGN §7.4). */
export function dueInfo(item: Pick<MaintenanceItem, 'due'>, today: string, soonDays = SOON_DAYS): DueInfo {
  const days = daysUntil(item.due, today);
  const mk = (state: DueState, label: string): DueInfo => ({ state, days, label, chip: CHIP[state] });
  if (days === null) return mk('onbekend', 'Datum invullen');
  if (days < 0) return mk('verlopen', days === -1 ? 'Gisteren verlopen' : `${-days} dagen verlopen`);
  if (days === 0) return mk('vandaag', 'Verloopt vandaag');
  const label = days === 1 ? 'Verloopt morgen' : `Verloopt over ${days} dagen`;
  return mk(days <= soonDays ? 'binnenkort' : 'ok', label);
}

/** After doing the maintenance today: last done = today, next due date = today + interval. */
export function markDone(item: MaintenanceItem, today: string): MaintenanceItem {
  return { ...item, lastDone: today, due: addMonths(today, Math.max(1, item.intervalMonths || 12)) };
}

/** Most urgent maintenance state of a vehicle (for the list). */
export function worstDue(items: MaintenanceItem[], today: string): DueInfo | null {
  const known = items.map(i => dueInfo(i, today)).filter(i => i.days !== null);
  if (!known.length) return null;
  return known.reduce((a, b) => ((b.days ?? Infinity) < (a.days ?? Infinity) ? b : a));
}

/** Items that are overdue or due within `soonDays`, most urgent first. */
export function needsAttention(items: MaintenanceItem[], today: string, soonDays = SOON_DAYS): { item: MaintenanceItem; info: DueInfo }[] {
  return items
    .map(item => ({ item, info: dueInfo(item, today, soonDays) }))
    .filter(x => x.info.state === 'verlopen' || x.info.state === 'vandaag' || x.info.state === 'binnenkort')
    .sort((a, b) => a.info.days! - b.info.days!);
}

export type TripDue = { item: MaintenanceItem; when: 'verlopen' | 'voor-vertrek' | 'tijdens-reis' };

/**
 * Items that expire before the trip is back home (dates YYYY-MM-DD; the trip's local dates).
 * Already overdue today → 'verlopen'; before departure → 'voor-vertrek'; on/after departure day → 'tijdens-reis'.
 */
export function dueBeforeReturn(items: MaintenanceItem[], today: string, depart: string, returnHome: string): TripDue[] {
  const out: TripDue[] = [];
  for (const item of items) {
    const d = daysUntil(item.due, today);
    if (d === null || item.due > returnHome) continue;
    out.push({ item, when: d < 0 ? 'verlopen' : item.due < depart ? 'voor-vertrek' : 'tijdens-reis' });
  }
  return out.sort((a, b) => a.item.due.localeCompare(b.item.due));
}

export function tripDueText(x: TripDue): string {
  const l = x.item.label;
  return x.when === 'verlopen' ? `${l} is verlopen` : x.when === 'voor-vertrek' ? `${l} verloopt vóór vertrek` : `${l} verloopt tijdens de reis`;
}

/* ---------------- Reminders (Cloud Functions tick) ---------------- */

/** Push stages: 30 days before, 7 days before, on the due date. */
export type ReminderStage = '30d' | '7d' | 'vandaag';

/** Overdue items still get the due-date push this many days late (e.g. after a missed tick). */
export const REMINDER_GRACE_DAYS = 3;

/**
 * Which reminder applies today. The latest stage reached wins, so a due date entered 20 days ahead
 * gets the 30-day push at once and the 7-day push later. Long-overdue items get no push (the app shows them).
 */
export function reminderStage(due: string, today: string): ReminderStage | null {
  const d = daysUntil(due, today);
  if (d === null || d < -REMINDER_GRACE_DAYS || d > SOON_DAYS) return null;
  if (d <= 0) return 'vandaag';
  return d <= 7 ? '7d' : '30d';
}

/** Dedupe log id in groups/{g}/notifications: one push per item, due date and stage. */
export const maintenanceLogId = (vehicleId: string, key: string, due: string, stage: ReminderStage) =>
  `onderhoud_${vehicleId}_${key.replace(/[^\w-]/g, '-')}_${due}_${stage}`;
