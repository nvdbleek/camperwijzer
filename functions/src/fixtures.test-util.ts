/** Test fixtures (fictional people and trips only — the repo is public). */
import type { Assignee, ListItem, Member, MemberRole, MomentKind, NotificationPrefs } from '../../src/model/types';

export function member(uid: string, role: MemberRole, profiles: string[], notifications?: Partial<NotificationPrefs>): Member {
  return {
    uid, name: `Lid ${uid.toUpperCase()}`, email: `${uid}@example.org`, role, profiles, joined: 0,
    notifications: { enabled: true, mutedMoments: [], quietHours: { start: '22:00', end: '07:00' }, ...notifications },
  };
}

export function item(key: string, moment: MomentKind, assignee: Assignee, opts: { urgent?: boolean; pair?: boolean; text?: string } = {}): ListItem {
  return {
    checkId: `${moment}:${key}`,
    own: false,
    assignee,
    mandatoryPair: !!opts.pair,
    item: { key, moment, text: opts.text ?? key, profile: assignee.type === 'profile' ? assignee.id : 'ouders', urgent: opts.urgent },
  };
}

export const profile = (id: string): Assignee => ({ type: 'profile', id });
export const person = (uid: string): Assignee => ({ type: 'member', uid });

/** UTC millis for a wall-clock time in Europe/Amsterdam in December (UTC+1). */
export const amsterdamWinter = (hhmm: string, day = '2030-12-10') => Date.parse(`${day}T${hhmm}:00+01:00`);
