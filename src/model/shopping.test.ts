import { describe, expect, it } from 'vitest';
import { categoryLabel, fmtQty, groupOpen, parseQuickAdd, type ShoppingItem } from './shopping';

describe('parseQuickAdd', () => {
  it.each([
    ['2x melk', { text: 'melk', qty: '2' }],
    ['2 x melk', { text: 'melk', qty: '2' }],
    ['3 eieren', { text: 'eieren', qty: '3' }],
    ['melk x2', { text: 'melk', qty: '2' }],
    ['melk 2x', { text: 'melk', qty: '2' }],
    ['500 g kaas', { text: 'kaas', qty: '500 g' }],
    ['Melk 1,5 L', { text: 'Melk', qty: '1,5 l' }],
    ['  brood  ', { text: 'brood' }],
    ['7up', { text: '7up' }],
  ])('%s', (input, out) => expect(parseQuickAdd(input)).toEqual(out));
});

describe('helpers', () => {
  it('formats amounts and categories', () => {
    expect(fmtQty('2')).toBe('2×');
    expect(fmtQty('500 g')).toBe('500 g');
    expect(fmtQty()).toBe('');
    expect(categoryLabel()).toBe('Overig');
    expect(categoryLabel('drogist')).toBe('Drogist');
    expect(categoryLabel('bakker')).toBe('Bakker');
  });

  it('groups open items: known categories first, free ones next, overig last', () => {
    const it = (text: string, category?: string) => ({ id: text, text, category, done: false, createdBy: 'u', created: 1 }) as ShoppingItem;
    const g = groupOpen([it('zeep', 'drogist'), it('touw'), it('brood', 'bakker'), it('melk', 'boodschappen'), it('appels', 'boodschappen')]);
    expect(g.map(x => x.category)).toEqual(['boodschappen', 'drogist', 'bakker', 'overig']);
    expect(g[0].items.map(i => i.text)).toEqual(['appels', 'melk']);
  });
});
