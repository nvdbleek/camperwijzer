/**
 * Firestore operations for groups, members, invites, profiles, vehicles and home (DESIGN §3, §4, §10, §11).
 * Every multi-document change is ONE writeBatch so the security rules can check it as a whole
 * (getAfter()). The exact writes per operation are documented on each function.
 */
import {
  arrayRemove, arrayUnion, collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, query, setDoc,
  updateDoc, where, writeBatch, type WriteBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { useCollection, useDoc } from './hooks';
import { useSession } from '../app/session';
import { P } from '../model/paths';
import {
  DEFAULT_PROFILES, type GeoPoint, type Invite, type Member, type MemberRole, type NotificationPrefs, type Profile,
} from '../model/types';
import { DEFAULT_NOTIFICATIONS, normalizeEmail } from '../features/group/helpers';
import {
  convertLegacyCheck, convertLegacyCustom, convertLegacyTrip, withoutId, type LegacyCheck, type LegacyTrip,
} from '../features/group/legacy';
import { cleanVehicle, type VehicleDoc } from '../features/vehicle/helpers';

/** Invite document as written by this app: the shared Invite type + denormalised group info so an
 * invitee (not yet a member, cannot read the group) can see what they are invited to. */
export type InviteDoc = Invite & { groupName?: string; invitedByName?: string };
/** A pending invite found for the signed-in user, with the group it belongs to. */
export type PendingInvite = InviteDoc & { groupId: string };

export interface Me { uid: string; email: string | null; displayName: string | null }

/* ---------------- Hooks ---------------- */

export function useMembers() {
  const { groupId } = useSession();
  return useCollection<Member>(groupId ? P.members(groupId) : null);
}
export function useInvites() {
  const { groupId, me } = useSession();
  // Only beheerders may list invites (rules); others skip the listener.
  return useCollection<InviteDoc>(groupId && me?.role === 'beheerder' ? P.invites(groupId) : null);
}
export function useProfiles() {
  const { groupId } = useSession();
  return useCollection<Profile>(groupId ? P.profiles(groupId) : null);
}
export function useVehicles() {
  const { groupId } = useSession();
  return useCollection<VehicleDoc>(groupId ? P.vehicles(groupId) : null);
}
export function useVehicle(id: string | null) {
  const { groupId } = useSession();
  return useDoc<VehicleDoc>(groupId && id ? P.vehicle(groupId, id) : null);
}
export function useHome() {
  const { groupId } = useSession();
  return useDoc<GeoPoint>(groupId ? P.home(groupId) : null);
}
/** True when the signed-in member may change members, profiles and vehicles. */
export function useIsAdmin(): boolean {
  return useSession().me?.role === 'beheerder';
}
/** True for role 'kind': read-only for group, profiles and vehicles. */
export function useIsChild(): boolean {
  return useSession().me?.role === 'kind';
}

/* ---------------- Onboarding ---------------- */

function newMember(me: Me, role: MemberRole, profiles: string[]): Member {
  return {
    uid: me.uid,
    name: me.displayName || (me.email ?? '').split('@')[0] || 'Lid',
    email: normalizeEmail(me.email ?? ''),
    role,
    profiles,
    notifications: { ...DEFAULT_NOTIFICATIONS, quietHours: DEFAULT_NOTIFICATIONS.quietHours && { ...DEFAULT_NOTIFICATIONS.quietHours } },
    joined: Date.now(),
  };
}

/** Pending invites for my e-mail address (collectionGroup query on 'invites', field email == lowercased email). */
export async function findMyInvites(email: string): Promise<PendingInvite[]> {
  const snap = await getDocs(query(collectionGroup(db, 'invites'), where('email', '==', normalizeEmail(email))));
  return snap.docs.map(d => ({ ...(d.data() as InviteDoc), groupId: d.ref.parent.parent!.id }));
}

/**
 * Creates a new group with me as first member.
 * Batch: set groups/{g} {name, createdBy, created, timezone}
 *        set groups/{g}/members/{uid} (Member, role 'beheerder', profiles ['ouders'])
 *        set groups/{g}/profiles/{id} for each DEFAULT_PROFILES ({id, name, color})
 *        set users/{uid} {groups: arrayUnion(g)} (merge)
 */
export async function createGroup(me: Me, name: string, timezone: string): Promise<string> {
  const g = doc(collection(db, 'groups')).id;
  const b = writeBatch(db);
  b.set(doc(db, P.group(g)), { name: name.trim(), createdBy: me.uid, created: Date.now(), timezone });
  b.set(doc(db, P.member(g, me.uid)), newMember(me, 'beheerder', ['ouders']));
  for (const p of DEFAULT_PROFILES) b.set(doc(db, P.profiles(g), p.id), { name: p.name, color: p.color });
  b.set(doc(db, P.user(me.uid)), { groups: arrayUnion(g) }, { merge: true });
  await b.commit();
  return g;
}

/**
 * Accepts an invite addressed to my (verified) e-mail.
 * Batch: set groups/{g}/members/{uid} (Member with exactly invite.role and invite.profiles)
 *        set users/{uid} {groups: arrayUnion(g)} (merge)
 *        delete groups/{g}/invites/{lowercased email}
 */
export async function acceptInvite(me: Me, inv: PendingInvite): Promise<void> {
  const b = writeBatch(db);
  b.set(doc(db, P.member(inv.groupId, me.uid)), newMember(me, inv.role, [...inv.profiles]));
  b.set(doc(db, P.user(me.uid)), { groups: arrayUnion(inv.groupId) }, { merge: true });
  b.delete(doc(db, P.invite(inv.groupId, inv.email)));
  await b.commit();
}

/* ---------------- Group, members & invites (beheerder) ---------------- */

/** update groups/{g} {name} */
export async function renameGroup(g: string, name: string): Promise<void> {
  await updateDoc(doc(db, P.group(g)), { name: name.trim() });
}

/** update groups/{g} {timezone} */
export async function setGroupTimezone(g: string, timezone: string): Promise<void> {
  await updateDoc(doc(db, P.group(g)), { timezone });
}

/** set groups/{g}/invites/{email} {email, role, profiles, invitedBy, created, groupName, invitedByName} */
export async function createInvite(g: string, inv: { email: string; role: MemberRole; profiles: string[] }, by: { uid: string; name: string }, groupName: string): Promise<void> {
  const email = normalizeEmail(inv.email);
  const body: InviteDoc = { email, role: inv.role, profiles: inv.profiles, invitedBy: by.uid, created: Date.now(), groupName, invitedByName: by.name };
  await setDoc(doc(db, P.invite(g, email)), body);
}

/** delete groups/{g}/invites/{email} */
export async function revokeInvite(g: string, email: string): Promise<void> {
  await deleteDoc(doc(db, P.invite(g, email)));
}

/** update groups/{g}/members/{uid} {role?, profiles?} */
export async function updateMember(g: string, uid: string, patch: { role?: MemberRole; profiles?: string[] }): Promise<void> {
  await updateDoc(doc(db, P.member(g, uid)), patch);
}

/**
 * Removes a member (beheerder): delete groups/{g}/members/{uid}.
 * When I remove myself ("gezin verlaten") the same batch also does update users/{uid} {groups: arrayRemove(g)}.
 */
export async function removeMember(g: string, uid: string, myUid: string): Promise<void> {
  const b = writeBatch(db);
  b.delete(doc(db, P.member(g, uid)));
  if (uid === myUid) b.set(doc(db, P.user(myUid)), { groups: arrayRemove(g) }, { merge: true });
  await b.commit();
}

/** My own notification preferences: update groups/{g}/members/{myUid} {notifications} */
export async function saveMyNotifications(g: string, uid: string, notifications: NotificationPrefs): Promise<void> {
  await updateDoc(doc(db, P.member(g, uid)), { notifications });
}

/** My own display name: update groups/{g}/members/{myUid} {name} */
export async function saveMyName(g: string, uid: string, name: string): Promise<void> {
  await updateDoc(doc(db, P.member(g, uid)), { name: name.trim() });
}

/* ---------------- Profiles (beheerder) ---------------- */

/** set groups/{g}/profiles/{id} {id, name, color} (create or rename/recolour) */
export async function saveProfile(g: string, p: Profile): Promise<void> {
  await setDoc(doc(db, P.profiles(g), p.id), { name: p.name.trim(), color: p.color });
}

/**
 * Deletes a profile (never 'iedereen').
 * Batch: delete groups/{g}/profiles/{id}
 *        update groups/{g}/members/{uid} {profiles: arrayRemove(id)} for each member that had it
 *        update groups/{g}/invites/{email} {profiles: arrayRemove(id)} for each open invite that had it
 */
export async function deleteProfile(g: string, id: string, members: Member[], invites: Invite[]): Promise<void> {
  if (id === 'iedereen') throw new Error('Het profiel Iedereen kan niet weg.');
  const b = writeBatch(db);
  b.delete(doc(db, P.profiles(g), id));
  for (const m of members) if (m.profiles?.includes(id)) b.update(doc(db, P.member(g, m.uid)), { profiles: arrayRemove(id) });
  for (const i of invites) if (i.profiles?.includes(id)) b.update(doc(db, P.invite(g, i.email)), { profiles: arrayRemove(id) });
  await b.commit();
}

/**
 * Sets who is in a profile.
 * Batch: update groups/{g}/members/{uid} {profiles: arrayUnion(id) | arrayRemove(id)} per changed member.
 */
export async function setProfileMembers(g: string, id: string, members: Member[], inProfile: Set<string>): Promise<void> {
  const b = writeBatch(db);
  let n = 0;
  for (const m of members) {
    const has = (m.profiles ?? []).includes(id);
    if (has === inProfile.has(m.uid)) continue;
    b.update(doc(db, P.member(g, m.uid)), { profiles: has ? arrayRemove(id) : arrayUnion(id) });
    n++;
  }
  if (n) await b.commit();
}

/* ---------------- Vehicles & home (beheerder) ---------------- */

export function newVehicleId(g: string): string {
  return doc(collection(db, P.vehicles(g))).id;
}

/** set groups/{g}/vehicles/{v} (Vehicle + VehicleExtra, without id) */
export async function saveVehicle(g: string, v: VehicleDoc): Promise<void> {
  await setDoc(doc(db, P.vehicle(g, v.id)), cleanVehicle(v));
}

/** delete groups/{g}/vehicles/{v} */
export async function deleteVehicle(g: string, id: string): Promise<void> {
  await deleteDoc(doc(db, P.vehicle(g, id)));
}

/** set groups/{g}/places/home {lat, lng, radiusM} */
export async function saveHome(g: string, home: GeoPoint): Promise<void> {
  await setDoc(doc(db, P.home(g)), { lat: home.lat, lng: home.lng, radiusM: home.radiusM ?? 300 });
}

/* ---------------- Legacy trips ---------------- */

export interface LegacyTripSummary { id: string; name: string; season: string }

/** Lists top-level trips/{id} of the old app; [] when none or not readable. */
export async function listLegacyTrips(): Promise<LegacyTripSummary[]> {
  try {
    const snap = await getDocs(collection(db, 'trips'));
    return snap.docs.map(d => {
      const t = d.data() as LegacyTrip;
      return { id: d.id, name: typeof t.name === 'string' ? t.name : d.id, season: typeof t.season === 'string' ? t.season : '' };
    });
  } catch {
    return [];
  }
}

/**
 * Copies the old trips into the group. Old documents are kept. Trips that already exist in the group are skipped
 * (so running it twice never overwrites progress).
 * Per trip, ONE batch: set groups/{g}/trips/{id} (Trip without id)
 *                      set groups/{g}/trips/{id}/checks/{key} (Check) for each old check
 *                      set groups/{g}/trips/{id}/custom/{k} (CustomItem without id) for each old own item
 * (Trips with more than ~480 checks are split over several batches, trip document first.)
 */
export async function migrateLegacyTrips(g: string, uid: string, timezone: string): Promise<{ copied: number; skipped: number }> {
  const snap = await getDocs(collection(db, 'trips'));
  let copied = 0, skipped = 0;
  const now = Date.now();
  for (const d of snap.docs) {
    const target = doc(db, P.trip(g, d.id));
    if ((await getDoc(target)).exists()) { skipped++; continue; }
    const old = d.data() as LegacyTrip;
    let checks: { id: string; data: LegacyCheck }[] = [];
    try {
      checks = (await getDocs(collection(db, 'trips', d.id, 'checks'))).docs.map(c => ({ id: c.id, data: c.data() as LegacyCheck }));
    } catch { /* checks not readable: copy the trip without them */ }
    const batches: WriteBatch[] = [writeBatch(db)];
    let ops = 0;
    const add = (fn: (b: WriteBatch) => void) => {
      if (ops >= 480) { batches.push(writeBatch(db)); ops = 0; }
      fn(batches[batches.length - 1]!);
      ops++;
    };
    add(b => b.set(target, withoutId(convertLegacyTrip(d.id, old, { uid, timezone, now }))));
    for (const c of checks) add(b => b.set(doc(db, P.check(g, d.id, c.id)), convertLegacyCheck(c.data)));
    for (const c of convertLegacyCustom(old, { uid, now })) add(b => b.set(doc(db, P.custom(g, d.id), c.id), withoutId(c)));
    for (const b of batches) await b.commit();
    copied++;
  }
  return { copied, skipped };
}
