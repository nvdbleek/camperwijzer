/** Dutch labels for moments (used by the app and by notification texts in the Cloud Functions). */
import type { MomentKind, MomentRef, Trip } from '../model/types';
import { stopOf } from './moments';
import { parseLocal } from './time';

export const MOMENT_LABELS: Record<MomentKind, string> = {
  'vooraf-14': 'Vooraf (14 dagen)',
  'vooraf-7': 'Vooraf (7 dagen)',
  'vooraf-2': 'Vooraf (2 dagen)',
  inpakken: 'Inpakken',
  vertrek: 'Vertrekochtend',
  'aankomst-tussenstop': 'Aankomst tussenstop',
  'vertrek-tussenstop': 'Vertrek tussenstop',
  'aankomst-bestemming': 'Aankomst bestemming',
  dagelijks: 'Dagelijks',
  'vertrek-bestemming': 'Vertrek bestemming',
  thuis: 'Thuis',
};

const DAYS = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

/** "ma 6 jan" for "2030-01-06". */
export function shortDate(date: string): string {
  const w = parseLocal(date);
  const dow = new Date(Date.UTC(w.y, w.m - 1, w.d)).getUTCDay();
  return `${DAYS[dow]} ${w.d} ${MONTHS[w.m - 1]}`;
}

/** Human label for a concrete moment, e.g. "Aankomst Camping Voorbeeld", "Dagelijks · ma 6 jan". */
export function momentLabel(ref: MomentRef, trip?: Trip): string {
  const stop = trip ? stopOf(trip, ref) : undefined;
  switch (ref.kind) {
    case 'aankomst-tussenstop': case 'aankomst-bestemming':
      return stop?.name ? `Aankomst ${stop.name}` : MOMENT_LABELS[ref.kind];
    case 'vertrek-tussenstop': case 'vertrek-bestemming':
      return stop?.name ? `Vertrek ${stop.name}` : MOMENT_LABELS[ref.kind];
    case 'dagelijks':
      return ref.date ? `Dagelijks · ${shortDate(ref.date)}` : MOMENT_LABELS.dagelijks;
    default:
      return MOMENT_LABELS[ref.kind] ?? ref.kind;
  }
}
