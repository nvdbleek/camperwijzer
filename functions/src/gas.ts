/**
 * "Gasfles bijna leeg" (DESIGN §5.5): computed in the 15-minute tick from the shared gas estimate.
 * One push per bottle in use (log id contains inUseSince), to whoever has the daily gas check
 * ('dag-gasniveau', trip assignment) or else the 'ouders'.
 */
import { logger } from 'firebase-functions';
import { P } from '../../src/model/paths';
import type { Assignee, ListItem, Member, Trip, Vehicle } from '../../src/model/types';
import { estimateGas, gasReminderDue, tempsFromWeather, type GasEstimate } from '../../src/engine/gas';
import type { TripWeather } from '../../src/model/weather';
import type { PushData } from './messages';
import type { Plan } from './plan';
import { inQuietHours, prefsOf, responsibleFor } from './routing';
import { runOnce, type Env } from './notify';

const HOUR = 3_600_000;
/** Content item whose assignee also gets the gas reminder. */
export const GAS_ITEM_KEY = 'dag-gasniveau';
/** Closer than this to empty, the reminder ignores quiet hours. */
export const GAS_URGENT_MS = 3 * HOUR;

export const gasLogId = (tripId: string, est: Pick<GasEstimate, 'inUseSince'>) => `${tripId}_gas_${est.inUseSince}`;

/** Bottle exchange advice for the stop (aluminium bottles are rarely exchanged). */
export function exchangeText(trip: Pick<Trip, 'stops'>, stopId: string | undefined, material: Vehicle['equipment']['gasBottles']['material']): string {
  const bx = trip.stops.find(s => s.id === stopId)?.site?.bottleExchange;
  const sizes = bx?.sizesKg?.length ? ` (${bx.sizesKg.join('/')} kg)` : '';
  if (material !== 'alu') {
    if (bx?.steel) return `De camping ruilt stalen flessen${sizes}.`;
    return bx ? 'De camping ruilt geen flessen: laat vullen of koop een fles ter plaatse.' : '';
  }
  if (bx?.alu) return `De camping ruilt aluminium flessen${sizes}.`;
  if (bx?.steel) return `De camping ruilt alleen stalen flessen${sizes}: aluminium wordt niet geruild, overweeg een stalen fles of gas via de plek.`;
  return 'Aluminium flessen worden zelden geruild: vraag de camping naar vullen, een stalen ruilfles of gas via de plek.';
}

const fmt = (ms: number, tz: string) =>
  new Intl.DateTimeFormat('nl-NL', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ms);

export function gasMessage(trip: Trip, est: GasEstimate, material: Vehicle['equipment']['gasBottles']['material'], tz: string, urgent: boolean): PushData {
  const when = est.currentEmpty || est.currentEmptyAt === null
    ? 'De fles in gebruik is naar schatting leeg.'
    : `De fles in gebruik is naar schatting rond ${fmt(est.currentEmptyAt, tz)} leeg.`;
  const spares = est.bottlesFull > 0
    ? `Nog ${est.bottlesFull} volle fles${est.bottlesFull === 1 ? '' : 'sen'}; tik na het wisselen op "Fles gewisseld".`
    : 'Geen volle reservefles meer.';
  return {
    title: 'Gasfles bijna leeg — wissel of ruil om',
    body: [when, spares, exchangeText(trip, est.stopId, material)].filter(Boolean).join(' '),
    url: `/trips/${trip.id}`,
    tag: `${trip.id}_gas`,
    ...(urgent ? { urgent: '1' as const } : {}),
  };
}

/**
 * Who gets the reminder and whether to send now. Pure.
 * - 'wait': someone is in quiet hours and it is not urgent yet → try again on a later tick.
 * - plan: the messages (members with notifications off are skipped).
 */
export function planGasReminder(args: {
  trip: Trip; vehicle: Pick<Vehicle, 'equipment'>; members: Member[]; est: GasEstimate; now: number; timezone: string;
}): Plan | 'wait' {
  const { trip, vehicle, members, est, now, timezone } = args;
  const assignee: Assignee = trip.assignments?.[GAS_ITEM_KEY] ?? { type: 'profile', id: 'ouders' };
  const fake: ListItem = { checkId: GAS_ITEM_KEY, own: false, mandatoryPair: false, assignee, item: { key: GAS_ITEM_KEY, moment: 'dagelijks', text: 'Gas', profile: 'ouders' } };
  let uids = responsibleFor(fake, undefined, members);
  if (!uids.length) uids = members.filter(m => m.role !== 'kind').map(m => m.uid);
  const to = members.filter(m => uids.includes(m.uid) && prefsOf(m).enabled);
  const urgent = est.currentEmpty || (est.currentEmptyAt !== null && est.currentEmptyAt - now <= GAS_URGENT_MS);
  if (!urgent && to.some(m => inQuietHours(now, timezone, prefsOf(m).quietHours))) return 'wait';
  const data = gasMessage(trip, est, vehicle.equipment.gasBottles.material, trip.timezone || timezone, urgent);
  return { messages: to.map(m => ({ uid: m.uid, data })), deferred: [], open: 1 };
}

/** Tick step for one trip: cheap checks first, members and the log only when a reminder is due. */
export async function runGasCheck(env: Env, groupId: string, trip: Trip, tz: string, now: number): Promise<void> {
  const db = env.db;
  const kind = trip.phase?.kind;
  if (kind !== 'onderweg' && kind !== 'op-stop') return;
  if (!trip.vehicleId) return;
  const vSnap = await db.doc(P.vehicle(groupId, trip.vehicleId)).get();
  if (!vSnap.exists) return;
  const vehicle = vSnap.data() as Vehicle;
  const tripTz = trip.timezone || tz;
  const wSnap = await db.doc(P.weather(groupId, trip.id)).get();
  const temps = tempsFromWeather(trip, wSnap.exists ? (wSnap.data() as TripWeather) : null);
  const est = estimateGas({ trip, vehicle, now, timezone: tripTz, temps });
  if (!est || !gasReminderDue(est, now)) return;
  const id = gasLogId(trip.id, est);
  if ((await db.doc(`${P.notifications(groupId)}/${id}`).get()).exists) return;
  const members = (await db.collection(P.members(groupId)).get()).docs.map(d => ({ ...(d.data() as Member), uid: (d.data() as Member).uid || d.id }));
  const plan = planGasReminder({ trip, vehicle, members, est, now, timezone: tz });
  if (plan === 'wait') return;
  const sent = await runOnce(env, groupId, id, { tripId: trip.id, kind: 'gas', inUseSince: est.inUseSince }, plan);
  if (sent) logger.info('Gasmelding', { groupId, tripId: trip.id, to: plan.messages.length });
}
