/** Push texts per recipient language, content overlays and translated weather texts. */
import { describe, expect, it } from 'vitest';
import type { ContentItem, ListItem, Member, MomentRef, Trip } from '../../src/model/types';
import type { DayForecast, WeatherWarning } from '../../src/model/weather';
import { weatherCodeInfo } from '../../src/model/weather';
import { engine } from '../../src/engine/index';
import { skiTrip, summerTrip, vehicle as fixtureVehicle } from '../../src/engine/fixtures';
import { estimateGas } from '../../src/engine/gas';
import { CONTENT_ITEMS } from '../../src/data/index';
import { amsterdamWinter as at, item, member, profile } from './fixtures.test-util';
import { isLang, LANGS, langOf, perLang, t, TEXTS, TR_LANGS, weatherCodeText, type Lang } from './i18n';
import { applyOverlay, contentFor, OVERLAYS } from './content';
import { exitMessage, firstMessage, reminderMessage, summaryMessage, testMessage, whoLabel } from './messages';
import { planExit, planPhase, type TripCtx } from './plan';
import { gasMessage, planGasReminder } from './gas';
import { maintenanceLabel, maintenanceMessage, type DueReminder } from './maintenance';
import { requestAccess, requestMessage, type AccessStore } from './access';
import type { OutMessage } from './send';
import { buildRoute } from './weather/route';
import { evaluate, type Forecasts } from './weather/rules';
import { roadWarnings } from './weather/autobahn';
import { dangerMessage, eveningFor, eveningMessage, forecastMessage, weatherAudience } from './weather/plan';

const withLang = (m: Member, lang?: string) => ({ ...m, ...(lang ? { lang } : {}) }) as Member;

describe('language of a member', () => {
  it('missing or unknown → Dutch', () => {
    expect(langOf(member('a', 'lid', []))).toBe('nl');
    expect(langOf(withLang(member('a', 'lid', []), 'xx'))).toBe('nl');
    expect(langOf(null)).toBe('nl');
    expect(langOf(withLang(member('a', 'lid', []), 'de'))).toBe('de');
    expect(LANGS.every(isLang)).toBe(true);
  });
  it('perLang builds each language once', () => {
    let n = 0;
    const f = perLang(l => { n++; return l.toUpperCase(); });
    expect([f('en'), f('en'), f('nl'), f('en')]).toEqual(['EN', 'EN', 'NL', 'EN']);
    expect(n).toBe(2);
  });
  it('every catalog has every moment and weather code', () => {
    for (const l of LANGS) {
      expect(Object.keys(TEXTS[l].due).sort()).toEqual(Object.keys(TEXTS.nl.due).sort());
      expect(Object.keys(TEXTS[l].name).sort()).toEqual(Object.keys(TEXTS.nl.name).sort());
      expect(Object.keys(TEXTS[l].codes).sort()).toEqual(Object.keys(TEXTS.nl.codes).sort());
    }
  });
  it('Dutch weather code texts match the app (weatherCodeInfo)', () => {
    for (const code of [null, ...Array.from({ length: 100 }, (_, i) => i)]) expect(weatherCodeText(code, 'nl')).toBe(weatherCodeInfo(code).text);
    expect(weatherCodeText(71, 'en')).toBe('Snow');
    expect(weatherCodeText(71, 'de')).toBe('Schnee');
  });
});

/* ---------------- Moment pushes ---------------- */

const trip: Pick<Trip, 'id' | 'stops'> = { id: 't1', stops: [{ id: 's2', type: 'bestemming', name: 'Skidorp', country: 'AT', arrive: '2030-12-21T15:00', depart: '2030-12-27T10:00' }] };
const vertrek: MomentRef = { kind: 'vertrek' };
const items = (n: number) => Array.from({ length: n }, (_, i) => item(`k${i}`, 'vertrek', profile('chauffeur'), { text: `Taak ${i}` }));

describe('moment pushes', () => {
  it('first push in Dutch and English', () => {
    expect(firstMessage(trip, vertrek, items(4), false).title).toBe('Vertrek over 2 uur: 4 taken voor jou');
    expect(firstMessage(trip, vertrek, items(4), false).body).toBe('Taak 0 · Taak 1 · Taak 2 en nog 1');
    const en = firstMessage(trip, vertrek, items(4), false, 'en');
    expect(en.title).toBe('Departure in 2 hours: 4 tasks for you');
    expect(en.body).toBe('Taak 0 · Taak 1 · Taak 2 and 1 more');
    expect(firstMessage(trip, vertrek, items(1), false, 'de').title).toBe('Abfahrt in 2 Stunden: 1 Aufgabe für dich');
    expect(firstMessage(trip, vertrek, items(2), false, 'fr').title).toBe('Départ dans 2 heures : 2 tâches pour vous');
    expect(firstMessage(trip, vertrek, items(2), false, 'es').title).toBe('Salida en 2 horas: 2 tareas para ti');
  });
  it('arrival title with the stop name', () => {
    const ref: MomentRef = { kind: 'aankomst-bestemming', stopId: 's2' };
    expect(firstMessage(trip, ref, items(2), false).title).toBe('Aangekomen in Skidorp: 2 taken voor jou');
    expect(firstMessage(trip, ref, items(2), false, 'en').title).toBe('Arrived in Skidorp: 2 tasks for you');
  });
  it('reminder in Dutch and English', () => {
    const ref: MomentRef = { kind: 'vertrek-bestemming', stopId: 's2' };
    const nl = reminderMessage(trip, ref, items(2), false);
    expect([nl.title, nl.body]).toEqual(['Nog open: 2 taken voor jou', 'Vertrek Skidorp · Taak 0 · Taak 1']);
    const en = reminderMessage(trip, ref, items(2), false, 'en');
    expect([en.title, en.body]).toEqual(['Still open: 2 tasks for you', 'Departure from Skidorp · Taak 0 · Taak 1']);
  });
  it('parents summary in Dutch and English, with translated profile names', () => {
    const i = item('x', 'vertrek', profile('chauffeur'));
    expect(whoLabel(i, null, [], 'en')).toBe('Driver');
    expect(whoLabel(i, null, [])).toBe('Chauffeur');
    expect(summaryMessage(trip, vertrek, ['a (Driver)'], false, 'en').title).toBe('Still open: 1 task');
    expect(summaryMessage(trip, vertrek, ['a (Chauffeur)'], false).title).toBe('Nog open: 1 taak');
  });
  it('exit alert in Dutch and English', () => {
    const one = [item('slot', 'vertrek', profile('ouders'), { text: 'Slotontdooier pakken', pair: true })];
    expect(exitMessage(trip, vertrek, one).title).toBe('Vergeten? Slotontdooier pakken');
    expect(exitMessage(trip, vertrek, one, 'en').body).toBe('You just drove off. Tap to tick it off.');
    expect(exitMessage(trip, vertrek, items(2), 'en').title).toBe('Forgot something? 2 things not packed yet');
    expect(exitMessage(trip, vertrek, items(2)).title).toBe('Vergeten? 2 dingen nog niet mee');
  });
  it('test push', () => {
    expect(testMessage().title).toBe('Testmelding');
    expect(testMessage('en')).toMatchObject({ title: 'Test notification', body: 'Notifications work on this device.', tag: 'test' });
  });
});

/* ---------------- Grouping by language in the plans ---------------- */

/** A trip context whose list texts depend on the language, like contentFor + listFor. */
function ctxFor(members: Member[], listItems: ListItem[], checks: TripCtx['checks'] = {}): TripCtx {
  const tr: Record<Lang, string> = { nl: '', en: ' [en]', fr: ' [fr]', de: ' [de]', es: ' [es]' };
  return {
    trip: { ...skiTrip(), id: 't1' } as Trip,
    members, checks, timezone: 'Europe/Amsterdam',
    list: (_ref, lang = 'nl') => listItems.map(i => ({ ...i, item: { ...i.item, text: i.item.text + tr[lang] } })),
  };
}

describe('recipients are grouped by language', () => {
  const ann = withLang(member('ann', 'beheerder', ['ouders', 'chauffeur'], { quietHours: null }), 'en');
  const bob = member('bob', 'lid', ['ouders', 'chauffeur'], { quietHours: null }); // no lang → Dutch
  const now = at('12:00');

  it('first push: two members, two languages, translated task texts', () => {
    const plan = planPhase(ctxFor([ann, bob], items(2)), vertrek, 'first', now);
    const by = Object.fromEntries(plan.messages.map(m => [m.uid, m.data]));
    expect(by.ann!.title).toBe('Departure in 2 hours: 2 tasks for you');
    expect(by.ann!.body).toBe('Taak 0 [en] · Taak 1 [en]');
    expect(JSON.parse(by.ann!.checks!)).toEqual([{ id: 'vertrek:k0', t: 'Taak 0 [en]' }, { id: 'vertrek:k1', t: 'Taak 1 [en]' }]);
    expect(by.bob!.title).toBe('Vertrek over 2 uur: 2 taken voor jou');
    expect(by.bob!.body).toBe('Taak 0 · Taak 1');
  });
  it('reminder + parents summary per language', () => {
    const own = [item('mine', 'vertrek', { type: 'member', uid: 'ann' }, { text: 'Spiegels' }), item('his', 'vertrek', { type: 'member', uid: 'bob' }, { text: 'Kabel' })];
    const plan = planPhase(ctxFor([ann, bob], own), vertrek, 'remind', now);
    const texts = plan.messages.map(m => `${m.uid}|${m.data.title}|${m.data.body}`);
    expect(texts).toContain('ann|Still open: 1 task for you|Departure · Spiegels [en]');
    expect(texts).toContain('bob|Nog open: 1 taak voor jou|Vertrek · Kabel');
    expect(texts).toContain('ann|Still open: 1 task|Departure · Kabel [en] (Lid)');
    expect(texts).toContain('bob|Nog open: 1 taak|Vertrek · Spiegels (Lid)');
  });
  it('exit alert: same list, one text per language', () => {
    const forgot = [item('slot', 'vertrek', profile('ouders'), { text: 'Slotontdooier', pair: true })];
    const plan = planExit(ctxFor([ann, bob], forgot), vertrek);
    const by = Object.fromEntries(plan.messages.map(m => [m.uid, m.data.title]));
    expect(by).toEqual({ ann: 'Forgot something? Slotontdooier [en]', bob: 'Vergeten? Slotontdooier' });
  });
  it('gas reminder per language', () => {
    const v = { ...fixtureVehicle, equipment: { ...fixtureVehicle.equipment, gasBottles: { count: 2, kg: 11, material: 'staal' as const } } };
    const gTrip: Trip = {
      ...skiTrip(), id: 't1', timezone: 'Europe/Amsterdam', phase: { kind: 'op-stop', stopId: skiTrip().stops.at(-1)!.id },
      gas: { bottlesFull: 1, inUseSince: at('15:00', '2030-12-08') },
    };
    const est = { ...estimateGas({ trip: gTrip, vehicle: v, now: at('12:00'), timezone: 'Europe/Amsterdam' })!, currentEmpty: true };
    const plan = planGasReminder({ trip: gTrip, vehicle: v, members: [ann, bob], est, now: at('12:00'), timezone: 'Europe/Amsterdam' });
    if (plan === 'wait') throw new Error('unexpected wait');
    const by = Object.fromEntries(plan.messages.map(m => [m.uid, m.data]));
    expect(by.ann!.title).toBe('Gas bottle almost empty — swap or exchange it');
    expect(by.ann!.body).toContain('The bottle in use is probably empty.');
    expect(by.bob!.title).toBe('Gasfles bijna leeg — wissel of ruil om');
    expect(by.bob!.body).toContain('De fles in gebruik is naar schatting leeg.');
  });
  it('access request: each admin in their own language', async () => {
    const pushed: OutMessage[] = [];
    const store: AccessStore = {
      getAccount: async () => null, createAccount: async () => true, updateAccount: async () => {},
      isMember: async () => false, hasInvite: async () => false, adminUids: async () => ['adm1', 'adm2'],
      langOf: async uid => (uid === 'adm1' ? 'fr' : 'nl'), push: async m => { pushed.push(...m); },
    };
    await requestAccess(store, { uid: 'u', email: 'nieuw@example.org', emailVerified: true, name: 'Nieuw' }, 0);
    expect(pushed.map(p => [p.uid, p.data.title])).toEqual([['adm1', 'Nouvelle demande'], ['adm2', 'Nieuwe aanvraag']]);
    expect(requestMessage({ name: 'Nieuw', email: 'n@example.org' }, 'en').body).toBe('Nieuw (n@example.org) is asking for access to Camperwijzer.');
  });
});

describe('gas and maintenance texts', () => {
  it('gas: date in the language, spares and exchange advice', () => {
    const gTrip = { ...skiTrip(), id: 't1' } as Trip;
    const est = { currentEmpty: false, currentEmptyAt: Date.parse('2030-12-10T17:30:00Z'), bottlesFull: 2, stopId: undefined } as never;
    const en = gasMessage(gTrip, est, 'alu', 'Europe/Amsterdam', false, 'en');
    expect(en.body).toMatch(/^The bottle in use will probably be empty around .*Tue.*18:30.*\. 2 full bottles left;/);
    expect(en.body).toContain('Aluminium bottles are rarely exchanged');
    const nl = gasMessage(gTrip, est, 'alu', 'Europe/Amsterdam', false);
    expect(nl.body).toMatch(/^De fles in gebruik is naar schatting rond di .*18:30 leeg\. Nog 2 volle flessen;/);
  });
  const r = (key: string, label: string, days: number): DueReminder =>
    ({ vehicleId: 'v1', vehicleName: 'Camper', item: { key, label, due: '2030-12-10', intervalMonths: 12 }, stage: 'vandaag', days, logId: key });
  it('maintenance in Dutch and English; default labels translated, own labels kept', () => {
    expect(maintenanceMessage([r('apk', 'APK', 7)]).title).toBe('APK verloopt over 7 dagen');
    expect(maintenanceMessage([r('apk', 'APK', 7)], 'en').title).toBe('MOT / roadworthiness test due in 7 days');
    expect(maintenanceMessage([r('apk', 'APK', -1), r('x', 'Eigen ding', 0)], 'en')).toMatchObject({
      title: 'Maintenance: 2 items', body: 'MOT / roadworthiness test 1 day overdue. Eigen ding due today.',
    });
    expect(maintenanceLabel({ key: 'apk', label: 'Keuring (eigen naam)' }, 'de')).toBe('Keuring (eigen naam)');
    expect(maintenanceLabel({ key: 'accu', label: 'Accu controleren' }, 'de')).toBe('Batterie prüfen');
  });
});

/* ---------------- Content overlays ---------------- */

describe('content overlays', () => {
  const base: ContentItem[] = [
    { key: 'a', moment: 'vooraf-7', text: 'Fietsen mee? Max. {bikeRackMaxKg} kg', detail: 'Uitleg', profile: 'ouders', when: { vehicle: { bikeRackMaxKg: { gt: 0 } } } },
    { key: 'b', moment: 'vooraf-7', text: 'Alleen Nederlands', detail: 'Detail NL', profile: 'ouders' },
  ];
  it('applies text/detail per item and field, falls back to Dutch', () => {
    const out = applyOverlay(base, { a: { text: 'Bikes? Max. {bikeRackMaxKg} kg' }, b: { detail: 'Detail EN' } });
    expect(out.map(i => [i.text, i.detail])).toEqual([['Bikes? Max. {bikeRackMaxKg} kg', 'Uitleg'], ['Alleen Nederlands', 'Detail EN']]);
    expect(applyOverlay(base, {})).toBe(base);
    expect(applyOverlay(base, { a: { text: '  ' } })[0]!.text).toBe(base[0]!.text);
  });
  it('the overlay comes before the vehicle placeholders are filled in', () => {
    const content = contentFor('en', base, { en: { a: { text: 'Bikes? Max. {bikeRackMaxKg} kg' } } });
    const v = { ...fixtureVehicle, bikeRackMaxKg: 60.5 };
    const list = engine.listFor({ kind: 'vooraf-7' }, { trip: summerTrip(), vehicle: v, content, custom: [], done: {} });
    expect(list.find(i => i.item.key === 'a')!.item.text).toBe('Bikes? Max. 60,5 kg');
    expect(list.find(i => i.item.key === 'b')!.item.text).toBe('Alleen Nederlands');
  });
  it('Dutch is the content itself; overlay files are bundled for every language', () => {
    expect(contentFor('nl')).toBe(CONTENT_ITEMS);
    expect(Object.keys(OVERLAYS).sort()).toEqual(['de', 'en', 'es', 'fr']);
    for (const l of TR_LANGS) {
      const c = contentFor(l);
      expect(c).toHaveLength(CONTENT_ITEMS.length);
      expect(c.map(i => i.key)).toEqual(CONTENT_ITEMS.map(i => i.key));
      // Every overlay key exists in the Dutch content.
      for (const key of Object.keys(OVERLAYS[l])) expect(CONTENT_ITEMS.some(i => i.key === key), `${l}:${key}`).toBe(true);
    }
  });
});

/* ---------------- Weather ---------------- */

const HOME = { lat: 52.05, lng: 5.12 };
const wTrip: Trip = {
  id: 't1', name: 'Wintertrip', vehicleId: null, season: 'winter', ski: true, countries: ['NL', 'DE', 'AT'],
  people: { adults: 2, children: 0 }, depart: '2030-12-20T07:00', returnHome: '2030-12-28T18:00', timezone: 'Europe/Amsterdam',
  stops: [
    { id: 's1', type: 'tussenstop', name: 'Tussenstop', country: 'DE', arrive: '2030-12-20T16:00', depart: '2030-12-21T09:00', location: { lat: 49.01, lng: 8.4 } },
    { id: 's2', type: 'bestemming', name: 'Skidorp', country: 'AT', arrive: '2030-12-21T15:00', depart: '2030-12-27T10:00', location: { lat: 47.12, lng: 10.95 } },
  ],
  phase: { kind: 'voorbereiding' }, assignments: {}, created: 0, createdBy: 'a',
};
const day = (date: string, over: Partial<DayForecast> = {}): DayForecast =>
  ({ date, min: 2, max: 6, snowCm: 0, precipMm: 0, gustKmh: 20, code: 3, ...over });

/** Forecasts where every point has `over` on every date. */
function forecastAll(route: ReturnType<typeof buildRoute>, over: (date: string) => Partial<DayForecast>): Forecasts {
  return Object.fromEntries(route.points.map(p => [p.id, { elevation: 1200, days: p.dates.map(d => day(d, over(d))) }]));
}

function expectTranslated(w: WeatherWarning, sameDetail = false) {
  for (const l of TR_LANGS) {
    const x = w.tr?.[l];
    expect(x, `${w.id} ${l}`).toBeDefined();
    expect(x!.title, `${w.id} ${l}`).not.toBe('');
    expect(x!.title, `${w.id} ${l} title`).not.toBe(w.title);
    if (sameDetail) expect(x!.detail).toBe(w.detail);
    else expect(x!.detail, `${w.id} ${l} detail`).not.toBe(w.detail);
    expect(`${x!.title} ${x!.detail}`).not.toMatch(/undefined|null|NaN|\{/);
  }
}

describe('weather texts in every language', () => {
  const route = buildRoute(wTrip, HOME);

  it('legs carry translated labels', () => {
    const { legs } = evaluate(route, forecastAll(route, () => ({})), 'winter');
    expect(legs.map(l => l.label)).toEqual(['Thuis → Tussenstop', 'Tussenstop → Skidorp', 'Skidorp → thuis']);
    expect(legs.map(l => l.tr?.en?.label)).toEqual(['Home → Tussenstop', 'Tussenstop → Skidorp', 'Skidorp → home']);
    expect(legs[2]!.tr?.de?.label).toBe('Skidorp → Zuhause');
    for (const l of legs) for (const lang of TR_LANGS) expect(l.tr?.[lang]?.label).toBeTruthy();
  });

  it('every warning kind has title and detail in en/fr/de/es', () => {
    const scenarios: [string, (d: string) => Partial<DayForecast>][] = [
      ['heavy snow + severe gusts + stay', () => ({ snowCm: 20, gustKmh: 95, min: -18 })],
      ['snow + strong gusts', () => ({ snowCm: 2, gustKmh: 75 })],
      ['freezing rain', () => ({ code: 66 })],
      ['slippery', () => ({ min: -1, precipMm: 3 })],
      ['dry (Austrian info)', () => ({})],
    ];
    const kinds = new Set<string>();
    for (const [, over] of scenarios) {
      const { warnings } = evaluate(route, forecastAll(route, over), 'winter');
      for (const w of warnings) {
        kinds.add(w.id.split('_')[0]!);
        expectTranslated(w);
      }
    }
    expect([...kinds].sort()).toEqual([
      'at-winter-info', 'at-winter-plicht', 'glad', 'ijzel', 'sneeuw', 'sneeuw-veel', 'stop-sneeuw', 'stop-vorst', 'stop-wind', 'wind', 'wind-zwaar',
    ]);
  });

  it('numbers and places follow the language', () => {
    const { warnings } = evaluate(route, forecastAll(route, () => ({ snowCm: 12.5 })), 'winter');
    const w = warnings.find(x => x.id === 'sneeuw-veel_vertrek')!;
    expect(w.detail).toMatch(/^Tot 12,5 cm verse sneeuw \(o\.a\. Onderweg naar Tussenstop \(\d\/\d\), ± 1200 m\)\./);
    expect(w.tr!.en!.detail).toMatch(/^Up to 12\.5 cm of fresh snow \(including On the way to Tussenstop \(\d\/\d\), ± 1200 m\)\./);
    expect(w.tr!.fr!.detail).toMatch(/^Jusqu’à 12,5 cm de neige fraîche \(notamment En route vers Tussenstop/);
    expect(w.tr!.de!.title).toBe('Viel Schnee auf der Strecke');
  });

  it('autobahn: German road text kept, own framing translated', () => {
    const items = [{ identifier: 'near', title: 'A5 | X - Y', display_type: 'CLOSURE', isBlocked: 'true', coordinate: { lat: '48.5', long: '9.1' }, description: ['Vollsperrung'] }];
    const [w] = roadWarnings(items, route.legs[1]!);
    expect(w!.title).toBe('Afsluiting: A5 | X - Y');
    expect(w!.tr).toMatchObject({ en: { title: 'Closure: A5 | X - Y', detail: 'Vollsperrung' }, fr: { title: 'Fermeture : A5 | X - Y' }, de: { title: 'Sperrung: A5 | X - Y' }, es: { title: 'Cierre: A5 | X - Y' } });
    expectTranslated(w!, true);
  });
});

describe('weather pushes per language', () => {
  const route = buildRoute(wTrip, HOME);
  const { legs, warnings } = evaluate(route, forecastAll(route, () => ({ snowCm: 2 })), 'winter');
  const legWarnings = warnings.filter(w => w.moment === 'vertrek' && w.level !== 'info');

  it('evening warning push in Dutch and English', () => {
    expect(eveningMessage('t1', legWarnings).title).toBe('Morgen sneeuw op de route');
    const en = eveningMessage('t1', legWarnings, 'en');
    expect(en.title).toBe('Tomorrow: Snow on the route');
    expect(en.body).toBe(legWarnings[0]!.tr!.en!.detail);
  });
  it('evening forecast push in Dutch and English', () => {
    const dry = evaluate(route, forecastAll(route, () => ({ code: 0, min: 1, max: 9 })), 'zomer').legs.filter(l => l.moment === 'vertrek');
    expect(forecastMessage('t1', dry)).toMatchObject({ title: 'Morgen reisdag: Thuis → Tussenstop', body: 'Zonnig, 1° tot 9°. Geen weerswaarschuwingen.' });
    expect(forecastMessage('t1', dry, 'en')).toMatchObject({ title: 'Travel day tomorrow: Home → Tussenstop', body: 'Sunny, 1° to 9°. No weather warnings.' });
  });
  it('danger push in Dutch and English', () => {
    const w = { ...legWarnings[0]!, level: 'gevaar' as const, day: '2030-12-20' };
    expect(dangerMessage('t1', w, '2030-12-19').title).toBe('Waarschuwing: Sneeuw op de route');
    expect(dangerMessage('t1', w, '2030-12-19', 'en')).toMatchObject({ title: 'Warning: Snow on the route' });
    expect(dangerMessage('t1', w, '2030-12-19', 'en').body.startsWith('Tomorrow · Up to 2 cm of snow')).toBe(true);
    expect(dangerMessage('t1', { ...w, day: '2030-12-25' }, '2030-12-19', 'de').body.startsWith('Am 25.12. · ')).toBe(true);
  });
  it('a warning without tr (older doc) falls back to Dutch', () => {
    const { tr: _tr, ...old } = legWarnings[0]!;
    expect(eveningMessage('t1', [old], 'en').body).toBe(old.detail);
  });
  it('audience carries the language; two members get different texts', () => {
    const ms = [withLang(member('a', 'beheerder', ['ouders']), 'en'), member('b', 'lid', ['ouders'])];
    const aud = weatherAudience(ms, at('18:00', '2030-12-19'), 'Europe/Amsterdam');
    expect(aud.map(a => [a.uid, a.lang])).toEqual([['a', 'en'], ['b', 'nl']]);
    const titles = aud.map(a => eveningFor(a, 't1', legWarnings, legs)!.title);
    expect(titles).toEqual(['Tomorrow: Snow on the route', 'Morgen sneeuw op de route']);
  });
});

describe('catalog sanity', () => {
  it('no Dutch leaks into the other catalogs for the simple strings', () => {
    const keys = ['gasTitle', 'gasEmptyNow', 'gasNoSpares', 'accessTitle', 'testTitle', 'testBody', 'noWarnings', 'maintToday', 'maintBody', 'forgotOneBody'] as const;
    for (const l of TR_LANGS) for (const k of keys) expect(t(l)[k], `${l}.${k}`).not.toBe(t('nl')[k]);
  });
});
