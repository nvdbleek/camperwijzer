/** Turns a moment of a trip into concrete messages per member. Pure (the checklist comes in via ctx.list). */
import type { ListItem, Member, MomentRef, Trip } from '../../src/model/types';
import { exitAlertRecipients, isOpen, isUrgent, parentSummaries, route, type Checks } from './routing';
import { exitMessage, firstMessage, reminderMessage, summaryMessage, whoLabel, type PushData } from './messages';
import { langOf, perLang, type Lang } from './i18n';

export interface TripCtx {
  trip: Trip;
  members: Member[];
  checks: Checks;
  /** Group timezone, for quiet hours. */
  timezone: string;
  /**
   * The checklist of a moment (engine.listFor with content, custom items and done map), with the content
   * texts in `lang` (default Dutch). Check ids and conditions do not depend on the language.
   */
  list(ref: MomentRef, lang?: Lang): ListItem[];
}

/**
 * Per language: turns (Dutch) list items into the same items with texts in that language, by check id.
 * The translated list is built once per language and moment, shared by all recipients of that language.
 */
function translator(ctx: TripCtx, ref: MomentRef): (items: ListItem[], lang: Lang) => ListItem[] {
  const byLang = perLang(lang => new Map(ctx.list(ref, lang).map(i => [i.checkId, i])));
  return (items, lang) => {
    if (lang === 'nl') return items;
    const m = byLang(lang);
    return items.map(i => m.get(i.checkId) ?? i);
  };
}

export type Phase = 'first' | 'remind';
export interface Plan {
  messages: { uid: string; data: PushData }[];
  /** Members in quiet hours with something for them: retried on later ticks. */
  deferred: string[];
  /** Open items at planning time. */
  open: number;
}

/** uid → that member's language (Dutch for unknown uids). */
export const langFor = (members: Pick<Member, 'uid' | 'lang'>[]) => {
  const m = new Map(members.map(x => [x.uid, langOf(x)]));
  return (uid: string): Lang => m.get(uid) ?? 'nl';
};

export function planPhase(ctx: TripCtx, ref: MomentRef, phase: Phase, now: number, only?: string[]): Plan {
  const items = ctx.list(ref).filter(i => isOpen(i, ctx.checks));
  const input = { members: ctx.members, items, checks: ctx.checks, moment: ref.kind, now, timezone: ctx.timezone, only };
  const own = route(input);
  const make = phase === 'first' ? firstMessage : reminderMessage;
  const tr = translator(ctx, ref);
  const lang = langFor(ctx.members);
  const messages = own.deliveries.map(d => {
    const l = lang(d.uid);
    return { uid: d.uid, data: make(ctx.trip, ref, tr(d.items, l), d.urgent, l) };
  });
  const deferred = new Set(own.deferred);
  if (phase === 'remind') {
    const sums = parentSummaries(input);
    for (const d of sums.deliveries) {
      const l = lang(d.uid);
      const lines = tr(d.items, l).map(i => `${i.item.text} (${whoLabel(i, ctx.checks[i.checkId]?.claimedBy, ctx.members, l)})`);
      messages.push({ uid: d.uid, data: summaryMessage(ctx.trip, ref, lines, d.urgent, l) });
    }
    sums.deferred.forEach(u => deferred.add(u));
  }
  return { messages, deferred: [...deferred], open: items.length };
}

/** Leaving a stop/home: open take-back (paired) or urgent items of the departure list, to everyone concerned. */
export function planExit(ctx: TripCtx, ref: MomentRef): Plan {
  const items = ctx.list(ref).filter(i => isOpen(i, ctx.checks) && (i.mandatoryPair || isUrgent(i, ref.kind)));
  const recipients = exitAlertRecipients({ members: ctx.members, items, checks: ctx.checks, moment: ref.kind });
  const tr = translator(ctx, ref);
  const lang = langFor(ctx.members);
  // Everyone gets the same list: one message per language.
  const msg = perLang(l => exitMessage(ctx.trip, ref, tr(items, l), l));
  return {
    messages: recipients.map(d => ({ uid: d.uid, data: msg(lang(d.uid)) })),
    deferred: [],
    open: items.length,
  };
}
