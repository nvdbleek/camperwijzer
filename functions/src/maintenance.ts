/**
 * Maintenance reminders (DESIGN §7.4): 30 days before, 7 days before and on the due date, each once,
 * to the beheerders and 'ouders'. Runs in the 15-minute tick but reads the vehicles at most once a day
 * per group: a daily log `onderhoud_{date}` marks the day as done. Quiet hours: the check waits for a
 * later tick (from noon on, members still in quiet hours are skipped so the others are not held up).
 * Per item and stage a log `onderhoud_{vehicleId}_{key}_{due}_{stage}` prevents duplicates.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { P } from '../../src/model/paths';
import type { MaintenanceItem, Member, Vehicle } from '../../src/model/types';
import { daysUntil, maintenanceLogId, reminderStage, type ReminderStage } from '../../src/model/maintenance';
import type { PushData } from './messages';
import { inQuietHours, isParent, prefsOf } from './routing';
import { sendToUsers } from './send';
import type { Env } from './notify';
import { localDate, localMinutes } from './time';

const ALREADY_EXISTS = 6;
/** From this local time on, members still in quiet hours no longer hold the daily check back. */
const STOP_WAITING_MIN = 12 * 60;

export const maintenanceDayLogId = (date: string) => `onderhoud_${date}`;

export interface DueReminder { vehicleId: string; vehicleName: string; item: MaintenanceItem; stage: ReminderStage; days: number; logId: string }

/** Items with a reminder stage today. Pure. */
export function dueReminders(vehicles: Pick<Vehicle, 'id' | 'name' | 'maintenance'>[], today: string): DueReminder[] {
  const out: DueReminder[] = [];
  for (const v of vehicles) {
    for (const item of v.maintenance ?? []) {
      const stage = reminderStage(item.due, today);
      if (!stage) continue;
      out.push({ vehicleId: v.id, vehicleName: v.name, item, stage, days: daysUntil(item.due, today)!, logId: maintenanceLogId(v.id, item.key, item.due, stage) });
    }
  }
  return out.sort((a, b) => a.days - b.days);
}

/** Beheerders and 'ouders' (never a child) with notifications on. */
export const maintenanceRecipients = (members: Member[]) =>
  members.filter(m => m.role !== 'kind' && (m.role === 'beheerder' || isParent(m)) && prefsOf(m).enabled);

/** 'wait' while recipients are in quiet hours (until noon), otherwise who gets it now. Pure. */
export function recipientsNow(members: Member[], now: number, tz: string): Member[] | 'wait' {
  const all = maintenanceRecipients(members);
  const awake = all.filter(m => !inQuietHours(now, tz, prefsOf(m).quietHours));
  if (awake.length < all.length && localMinutes(now, tz) < STOP_WAITING_MIN) return 'wait';
  return awake;
}

const when = (r: DueReminder) => (r.days < 0 ? `${-r.days} ${r.days === -1 ? 'dag' : 'dagen'} verlopen` : r.days === 0 ? 'verloopt vandaag' : `verloopt over ${r.days} ${r.days === 1 ? 'dag' : 'dagen'}`);

/** Push text for today's reminders (one push for all items). Pure. */
export function maintenanceMessage(rs: DueReminder[]): PushData {
  const vehicles = new Set(rs.map(r => r.vehicleId));
  const url = vehicles.size === 1 ? `/camper/${rs[0]!.vehicleId}` : '/camper';
  const name = (r: DueReminder) => (vehicles.size > 1 && r.vehicleName ? `${r.item.label} (${r.vehicleName})` : r.item.label);
  if (rs.length === 1) {
    const r = rs[0]!;
    return { title: `${name(r)} ${when(r)}`, body: `Plan het op tijd in. Tik op "Gedaan" in de app als het gebeurd is.`, url, tag: 'onderhoud' };
  }
  return { title: `Onderhoud: ${rs.length} punten`, body: rs.map(r => `${name(r)} ${when(r)}`).join('. ') + '.', url, tag: 'onderhoud' };
}

async function createOnce(db: Firestore, path: string, data: Record<string, unknown>): Promise<boolean> {
  try {
    await db.doc(path).create(data);
    return true;
  } catch (e) {
    if ((e as { code?: number }).code === ALREADY_EXISTS) return false;
    throw e;
  }
}

/** Tick step for one group. Costs one read per tick; members and vehicles once a day. */
export async function runMaintenanceCheck(env: Env, groupId: string, tz: string, now: number): Promise<void> {
  const db = env.db;
  const today = localDate(now, tz);
  const dayPath = `${P.notifications(groupId)}/${maintenanceDayLogId(today)}`;
  if ((await db.doc(dayPath).get()).exists) return;
  const members = (await db.collection(P.members(groupId)).get()).docs.map(d => ({ ...(d.data() as Member), uid: (d.data() as Member).uid || d.id }));
  const to = recipientsNow(members, now, tz);
  if (to === 'wait') return;
  const vehicles = (await db.collection(P.vehicles(groupId)).get()).docs.map(d => ({ ...(d.data() as Vehicle), id: d.id }));
  const fresh: DueReminder[] = [];
  for (const r of dueReminders(vehicles, today)) {
    const created = await createOnce(db, `${P.notifications(groupId)}/${r.logId}`, {
      kind: 'onderhoud', vehicleId: r.vehicleId, key: r.item.key, due: r.item.due, stage: r.stage,
      to: to.map(m => m.uid), created: now, sent: false,
    });
    if (created) fresh.push(r);
  }
  if (fresh.length && to.length) {
    const data = maintenanceMessage(fresh);
    const res = await sendToUsers(db, env.messaging, to.map(m => ({ uid: m.uid, data: { ...data, groupId } })));
    await Promise.all(fresh.map(r => db.doc(`${P.notifications(groupId)}/${r.logId}`).update({ sent: true, sentAt: Date.now(), reached: res.reached })));
    logger.info('Onderhoudsmelding', { groupId, items: fresh.length, to: to.length });
  }
  await createOnce(db, dayPath, { kind: 'onderhoud-dag', date: today, created: now, items: fresh.map(r => r.logId) });
}
