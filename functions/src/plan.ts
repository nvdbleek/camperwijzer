/** Turns a moment of a trip into concrete messages per member. Pure (the checklist comes in via ctx.list). */
import type { ListItem, Member, MomentRef, Trip } from '../../src/model/types';
import { exitAlertRecipients, isOpen, isUrgent, parentSummaries, route, type Checks } from './routing';
import { exitMessage, firstMessage, reminderMessage, summaryMessage, whoLabel, type PushData } from './messages';

export interface TripCtx {
  trip: Trip;
  members: Member[];
  checks: Checks;
  /** Group timezone, for quiet hours. */
  timezone: string;
  /** The checklist of a moment (engine.listFor with content, custom items and done map). */
  list(ref: MomentRef): ListItem[];
}

export type Phase = 'first' | 'remind';
export interface Plan {
  messages: { uid: string; data: PushData }[];
  /** Members in quiet hours with something for them: retried on later ticks. */
  deferred: string[];
  /** Open items at planning time. */
  open: number;
}

export function planPhase(ctx: TripCtx, ref: MomentRef, phase: Phase, now: number, only?: string[]): Plan {
  const items = ctx.list(ref).filter(i => isOpen(i, ctx.checks));
  const input = { members: ctx.members, items, checks: ctx.checks, moment: ref.kind, now, timezone: ctx.timezone, only };
  const own = route(input);
  const make = phase === 'first' ? firstMessage : reminderMessage;
  const messages = own.deliveries.map(d => ({ uid: d.uid, data: make(ctx.trip, ref, d.items, d.urgent) }));
  const deferred = new Set(own.deferred);
  if (phase === 'remind') {
    const sums = parentSummaries(input);
    for (const d of sums.deliveries) {
      const lines = d.items.map(i => `${i.item.text} (${whoLabel(i, ctx.checks[i.checkId]?.claimedBy, ctx.members)})`);
      messages.push({ uid: d.uid, data: summaryMessage(ctx.trip, ref, lines, d.urgent) });
    }
    sums.deferred.forEach(u => deferred.add(u));
  }
  return { messages, deferred: [...deferred], open: items.length };
}

/** Leaving a stop/home: open take-back (paired) or urgent items of the departure list, to everyone concerned. */
export function planExit(ctx: TripCtx, ref: MomentRef): Plan {
  const items = ctx.list(ref).filter(i => isOpen(i, ctx.checks) && (i.mandatoryPair || isUrgent(i, ref.kind)));
  const recipients = exitAlertRecipients({ members: ctx.members, items, checks: ctx.checks, moment: ref.kind });
  return {
    messages: recipients.map(d => ({ uid: d.uid, data: exitMessage(ctx.trip, ref, d.items) })),
    deferred: [],
    open: items.length,
  };
}
