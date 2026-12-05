/**
 * Shared shopping list per trip (groups/{g}/trips/{t}/shopping/{id}). Pure types + helpers, no Firebase.
 * Limits match firestore.rules (match /shopping/{id}).
 */
import type { Millis } from './types';

export const SHOP_TEXT_MAX = 120;
export const SHOP_QTY_MAX = 20;
export const SHOP_CATEGORY_MAX = 40;

/** Suggested categories (free text is allowed too; missing = 'overig'). */
export const SHOP_CATEGORIES = [
  { id: 'boodschappen', label: 'Boodschappen' },
  { id: 'drogist', label: 'Drogist' },
  { id: 'camper', label: 'Camper' },
  { id: 'overig', label: 'Overig' },
] as const;

export interface ShoppingItem {
  id: string;
  text: string;
  qty?: string;
  category?: string;
  done: boolean;
  /** Who ticked it (uid), with name and time. */
  by?: string | null;
  byName?: string | null;
  at?: Millis | null;
  /** "Ik koop het". */
  claimedBy?: string | null;
  claimedName?: string | null;
  /** Buy before / at this stop (optional). */
  stopId?: string;
  createdBy: string;
  created: Millis;
}

const UNITS = 'x|×|st|stuks?|kg|g|gr|gram|l|liter|ml|cl|pak|pakken|pakjes?|fles|flessen|blik|blikken|zak|zakken|doos|dozen|rol|rollen|tube|tubes';
const LEAD = new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(${UNITS})?\\s+(.+)$`, 'i');
const TRAIL = new RegExp(`^(.+?)\\s+(?:x\\s*(\\d+)|(\\d+(?:[.,]\\d+)?)\\s*(${UNITS})?)$`, 'i');

/**
 * Quick-add parsing: "2x melk" / "2 melk" / "melk x2" / "melk 2x" → qty "2"; "500 g kaas" / "kaas 500 g" → "500 g".
 * Text without a leading or trailing amount stays as is.
 */
export function parseQuickAdd(input: string): { text: string; qty?: string } {
  const s = input.trim().replace(/\s+/g, ' ');
  const unit = (n: string, u?: string) => (!u || /^(x|×)$/i.test(u) ? n : `${n} ${u.toLowerCase()}`);
  const lead = LEAD.exec(s);
  if (lead) return clip(lead[3], unit(lead[1], lead[2]));
  const trail = TRAIL.exec(s);
  if (trail) return clip(trail[1], trail[2] ?? unit(trail[3], trail[4]));
  return { text: s.slice(0, SHOP_TEXT_MAX) };
}

function clip(text: string, qty: string) {
  return { text: text.trim().slice(0, SHOP_TEXT_MAX), qty: qty.slice(0, SHOP_QTY_MAX) };
}

/** "2" → "2×", "500 g" stays. */
export const fmtQty = (qty?: string) => (!qty ? '' : /^\d+([.,]\d+)?$/.test(qty) ? `${qty}×` : qty);

export const categoryLabel = (c?: string) =>
  SHOP_CATEGORIES.find(x => x.id === (c || 'overig'))?.label ?? (c ? c.charAt(0).toUpperCase() + c.slice(1) : 'Overig');

/** Open items grouped per category (suggested order first, then free categories A–Z); items A–Z. */
export function groupOpen(items: ShoppingItem[]): { category: string; items: ShoppingItem[] }[] {
  const map = new Map<string, ShoppingItem[]>();
  for (const i of items) {
    const c = i.category || 'overig';
    map.set(c, [...(map.get(c) ?? []), i]);
  }
  const order = (c: string) => {
    const k = SHOP_CATEGORIES.findIndex(x => x.id === c);
    return k < 0 ? (c === 'overig' ? 99 : 50) : c === 'overig' ? 99 : k;
  };
  return [...map.entries()]
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b, 'nl'))
    .map(([category, list]) => ({ category, items: list.sort((a, b) => a.text.localeCompare(b.text, 'nl')) }));
}
