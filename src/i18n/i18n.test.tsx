import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LANG_KEY, LANGS, detectLang, matchLang, setCatalogForTest, setLang, translate, t, useT, type Key } from './index';
import { nl } from './messages/nl';
import en from './messages/en';
import fr from './messages/fr';
import de from './messages/de';
import es from './messages/es';
import { LanguageList } from './LanguagePicker';
import { itemsFor } from '../data/localized/items';
import { setOverlayForTest } from '../data/overlay';
import { fillVehicleText } from '../engine/list';
import { vehicle } from '../engine/fixtures';
import { MOMENT_LABELS as ENGINE_MOMENTS } from '../engine/labels';
import { GuideList } from '../features/guide/screens';

// A simple in-memory localStorage (the test environment's one is not always complete).
const mem = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); },
  removeItem: (k: string) => { mem.delete(k); }, clear: () => mem.clear(),
});

const nav = (languages: string[], language = languages[0] ?? '') => ({ languages, language }) as unknown as Navigator;

beforeEach(() => localStorage.clear());
afterEach(async () => { cleanup(); localStorage.clear(); await act(() => setLang('nl', { save: false })); });

describe('language detection', () => {
  it('matches browser tags to an app language', () => {
    expect(matchLang(['de-AT', 'en'])).toBe('de');
    expect(matchLang(['it-IT', 'fr-BE'])).toBe('fr');
    expect(matchLang(['it', 'pl'])).toBeNull();
  });
  it('saved choice first, then the browser languages, else Dutch', () => {
    expect(detectLang(nav(['es-ES', 'en']))).toBe('es');
    expect(detectLang(nav(['it-IT']))).toBe('nl');
    expect(detectLang(nav([]))).toBe('nl');
    localStorage.setItem(LANG_KEY, 'fr');
    expect(detectLang(nav(['es-ES']))).toBe('fr');
    localStorage.setItem(LANG_KEY, 'xx');
    expect(detectLang(nav(['de']))).toBe('de');
  });
});

describe('catalogs', () => {
  const all = { en, fr, de, es };
  const ph = (m: unknown) => {
    const s = typeof m === 'string' ? m : Object.values(m as object).join(' ');
    return new Set([...s.matchAll(/\{(\w+)\}|<\/?(\w+)\s*\/?>/g)].map(x => x[1] ?? x[2]).filter(x => x !== 'count'));
  };
  it('every language has every Dutch key, with the same placeholders and tags', () => {
    for (const [lang, cat] of Object.entries(all)) {
      for (const k of Object.keys(nl) as Key[]) {
        expect(cat[k], `${lang} ${k}`).toBeDefined();
        expect([...ph(cat[k])].sort(), `${lang} ${k}`).toEqual([...ph(nl[k])].sort());
      }
      expect(Object.keys(cat).filter(k => !(k in nl)), lang).toEqual([]);
    }
  });
  it('Dutch moment labels are the engine labels', () => {
    for (const [kind, label] of Object.entries(ENGINE_MOMENTS)) expect(translate('nl', `moment.${kind}` as Key)).toBe(label);
  });
  it('a key missing in a language falls back to Dutch', () => {
    setCatalogForTest('en', { 'common.cancel': 'Cancel' });
    try {
      expect(translate('en', 'common.cancel')).toBe('Cancel');
      expect(translate('en', 'common.save')).toBe('Opslaan');
      expect(translate('en', 'trips.stopN', { n: 3 })).toBe('Stop 3');
    } finally { setCatalogForTest('en', en); }
  });
  it('plurals and placeholders', () => {
    expect(translate('nl', 'shop.clearText', { count: 1 })).toBe('1 item verdwijnt voor iedereen van de lijst.');
    expect(translate('en', 'shop.clearText', { count: 2 })).toBe('2 items disappear from the list for everyone.');
  });
});

function Probe() {
  const tt = useT();
  return <p>{tt('nav.trips')} · {tt('common.cancel')}</p>;
}

describe('switching', () => {
  it('updates the UI without reload, sets <html lang> and remembers the choice', async () => {
    render(<><Probe /><LanguageList /></>);
    expect(screen.getByText('Trips · Annuleren')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Deutsch/ })); await setLang('de'); });
    expect(screen.getByText(/· Abbrechen/)).toBeTruthy();
    expect(document.documentElement.lang).toBe('de');
    expect(localStorage.getItem(LANG_KEY)).toBe('de');
    expect(t('common.cancel')).toBe('Abbrechen');
  });

  it('renders a screen in English', async () => {
    await act(() => setLang('en', { save: false }));
    render(<MemoryRouter><GuideList /></MemoryRouter>);
    expect(screen.getByPlaceholderText('Search the guide')).toBeTruthy();
    expect(screen.getAllByText('Safety').length).toBeGreaterThan(0);
    expect(screen.queryByText('Veiligheid')).toBeNull();
  });
});

describe('content overlays', () => {
  afterEach(() => setOverlayForTest('en', 'items', undefined));
  it('apply before the vehicle placeholders are filled; keys and non-text fields stay', () => {
    const src = itemsFor('nl').find(i => i.key === 'gasflessen-vol')!;
    setOverlayForTest('en', 'items', { 'gasflessen-vol': { text: 'Gas bottles full: {gasBottles.count}× {gasBottles.kg} kg', moment: 'thuis', key: 'x' } });
    const item = itemsFor('en').find(i => i.key === 'gasflessen-vol')!;
    expect(item.moment).toBe(src.moment);
    expect(item.text).toBe('Gas bottles full: {gasBottles.count}× {gasBottles.kg} kg');
    const v = { ...vehicle, equipment: { ...vehicle.equipment, gasBottles: { count: 2, kg: 11, material: 'alu' as const } } };
    expect(fillVehicleText(item.text, v)).toBe('Gas bottles full: 2× 11 kg');
    expect(itemsFor('nl').find(i => i.key === 'gasflessen-vol')!.text).toBe(src.text);
  });
  it('a missing overlay entry or field stays Dutch', () => {
    setOverlayForTest('en', 'items', { 'gasflessen-vol': { detail: '' } });
    const nlItems = itemsFor('nl');
    expect(itemsFor('en').map(i => i.text)).toEqual(nlItems.map(i => i.text));
  });
});

it('every language has a name in its own language', () => expect(LANGS).toEqual(['nl', 'en', 'fr', 'de', 'es']));
