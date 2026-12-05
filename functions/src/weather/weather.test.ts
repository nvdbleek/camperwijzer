import { describe, expect, it } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import type { Messaging } from 'firebase-admin/messaging';
import type { Trip } from '../../../src/model/types';
import type { DayForecast, TripWeather, WeatherWarning } from '../../../src/model/weather';
import { weatherFlagsByMoment, warningsForMoment } from '../../../src/model/weather';
import { member } from '../fixtures.test-util';
import { buildRoute, distanceKm, HOME_MARGIN_KM, intermediateCount, interpolate } from './route';
import { evaluate, evaluateLeg, inAustrianWinterPeriod, type Forecasts } from './rules';
import { forecastUrl, parseDaily, roadElevation, type Fetch } from './openmeteo';
import { roadWarnings, touchesGermany } from './autobahn';
import { dangerMessage, eveningFor, eveningMessage, forecastMessage, isEveningRun, newDangers, travelWarnings, underway, weatherAudience, weatherRecipients, weatherWindow } from './plan';
import { buildTripWeather, sendWeatherPushes } from './refresh';

/* Fictional trip: home in the Netherlands, one night in Germany, a week in an Alpine valley. */
const HOME = { lat: 52.05, lng: 5.12 };
const trip: Trip = {
  id: 't1', name: 'Wintertrip', vehicleId: null, season: 'winter', ski: true, countries: ['NL', 'DE', 'AT'],
  people: { adults: 2, children: 2 }, depart: '2030-12-20T07:00', returnHome: '2030-12-28T18:00', timezone: 'Europe/Amsterdam',
  stops: [
    { id: 's1', type: 'tussenstop', name: 'Tussenstop', country: 'DE', arrive: '2030-12-20T16:00', depart: '2030-12-21T09:00', location: { lat: 49.01, lng: 8.4 } },
    { id: 's2', type: 'bestemming', name: 'Skidorp', country: 'AT', arrive: '2030-12-21T15:00', depart: '2030-12-27T10:00', location: { lat: 47.12, lng: 10.95 } },
  ],
  phase: { kind: 'voorbereiding' }, assignments: {}, created: 0, createdBy: 'a',
};
const TZ = 'Europe/Amsterdam';
const at = (local: string) => Date.parse(`${local}:00+01:00`);

const day = (date: string, over: Partial<DayForecast> = {}): DayForecast =>
  ({ date, min: 2, max: 6, snowCm: 0, precipMm: 0, gustKmh: 20, code: 3, ...over });

describe('route', () => {
  const r = buildRoute(trip, HOME);
  it('legs per travel day with their departure moment', () => {
    expect(r.legs.map(l => [l.moment, l.date, l.label])).toEqual([
      ['vertrek', '2030-12-20', 'Thuis → Tussenstop'],
      ['vertrek-tussenstop@s1', '2030-12-21', 'Tussenstop → Skidorp'],
      ['vertrek-bestemming@s2', '2030-12-27', 'Skidorp → thuis'],
    ]);
  });
  it('never puts home (or anything near it) in the points', () => {
    for (const p of r.points) expect(distanceKm(p, HOME), p.id).toBeGreaterThanOrEqual(HOME_MARGIN_KM);
    expect(r.legs[0]!.pointIds[0]).not.toBe('home');
    expect(r.legs[0]!.pointIds.at(-1)).toBe('s1');
  });
  it('1–3 intermediate points by distance', () => {
    expect([30, 100, 300, 600].map(intermediateCount)).toEqual([0, 1, 2, 3]);
    expect(r.points.filter(p => p.id.startsWith('leg2-'))).toHaveLength(2);
    expect(interpolate({ lat: 0, lng: 0 }, { lat: 10, lng: 20 }, 0.5)).toEqual({ lat: 5, lng: 10 });
  });
  it('stop points cover arrival to departure day', () => {
    expect(r.points.find(p => p.id === 's1')!.dates).toEqual(['2030-12-20', '2030-12-21']);
    expect(r.points.find(p => p.id === 's2')!.dates).toHaveLength(7);
  });
  it('without a home location, home legs use only the stop end', () => {
    const r2 = buildRoute(trip, null);
    expect(r2.legs[0]!.pointIds).toEqual(['s1']);
    expect(r2.legs[2]!.pointIds).toEqual(['s2']);
  });
});

describe('open-meteo helpers', () => {
  it('caps straight-line points at the higher leg end (≥ 1000 m)', () => {
    expect(roadElevation(2900, [110, 1180])).toBe(1180);
    expect(roadElevation(2900, [110, null])).toBe(1000);
    expect(roadElevation(400, [110, 1180])).toBe(400);
    expect(roadElevation(null, [1])).toBeNull();
  });
  it('parses daily data and builds one multi-location URL', () => {
    const p = parseDaily({ elevation: 1180, daily: { time: ['2030-12-21'], temperature_2m_min: [-5], temperature_2m_max: [1], snowfall_sum: [4.2], precipitation_sum: [3], weathercode: [73], wind_gusts_10m_max: [40] } });
    expect(p).toEqual({ elevation: 1180, days: [{ date: '2030-12-21', min: -5, max: 1, snowCm: 4.2, precipMm: 3, gustKmh: 40, code: 73 }] });
    const url = forecastUrl([{ lat: 1.234, lng: 2 }, { lat: 3, lng: 4 }], [100, null], '2030-12-20', '2030-12-21');
    expect(url).toContain('latitude=1.23,3&longitude=2,4&elevation=100,nan');
  });
});

describe('warning rules', () => {
  const r = buildRoute(trip, HOME);
  const leg2 = r.legs[1]!;
  const f = (over: Partial<DayForecast>): Forecasts =>
    Object.fromEntries(leg2.pointIds.map(id => [id, { elevation: 900, days: [day('2030-12-21', id === 's2' ? over : {})] }]));

  it('snow at one point → let-op + flag + Austrian winter duty', () => {
    const { leg, warnings } = evaluateLeg(leg2, r.points, f({ snowCm: 3, code: 73, min: -3, precipMm: 3 }), 'winter');
    expect(leg.flags).toEqual(['sneeuw', 'gladheid']);
    expect(warnings.map(w => [w.id, w.level])).toEqual([
      ['sneeuw_vertrek-tussenstop@s1', 'let-op'],
      ['at-winter-plicht_vertrek-tussenstop@s1', 'let-op'],
    ]);
    expect(warnings[0]!.detail).toContain('Skidorp');
  });
  it('heavy snow, freezing rain and storm → gevaar', () => {
    expect(evaluateLeg(leg2, r.points, f({ snowCm: 12 }), 'winter').warnings[0]!.level).toBe('gevaar');
    const ice = evaluateLeg(leg2, r.points, f({ code: 67, min: -1, precipMm: 2 }), 'winter').warnings;
    expect(ice.find(w => w.id.startsWith('ijzel'))!.level).toBe('gevaar');
    expect(evaluateLeg(leg2, r.points, f({ gustKmh: 95 }), 'winter').leg.flags).toEqual(['storm']);
  });
  it('dry and mild: only the Austrian info in winter, nothing in summer', () => {
    expect(evaluateLeg(leg2, r.points, f({}), 'winter').warnings.map(w => w.level)).toEqual(['info']);
    expect(evaluateLeg(leg2, r.points, f({}), 'zomer').warnings).toEqual([]);
    expect(inAustrianWinterPeriod('2031-04-15')).toBe(true);
    expect(inAustrianWinterPeriod('2031-04-16')).toBe(false);
    expect(inAustrianWinterPeriod('2030-11-01')).toBe(true);
  });
  it('stay warnings skip the departure day', () => {
    const forecasts: Forecasts = { s2: { elevation: 1180, days: [day('2030-12-23', { snowCm: 30, min: -18 }), day('2030-12-27', { snowCm: 30 })] } };
    const { warnings } = evaluate({ points: r.points.filter(p => p.id === 's2'), legs: [] }, forecasts, 'winter');
    expect(warnings.map(w => w.id)).toEqual(['stop-sneeuw_s2_2030-12-23', 'stop-vorst_s2_2030-12-23', 'stop-sneeuw_s2_2030-12-27']);
    const withLeg = evaluate({ points: r.points.filter(p => p.id === 's2'), legs: [r.legs[2]!] }, forecasts, 'winter');
    expect(withLeg.warnings.some(w => w.id === 'stop-sneeuw_s2_2030-12-27')).toBe(false);
  });
  it('flags per moment and warnings per moment for the app', () => {
    const w = { legs: [{ moment: 'vertrek', flags: ['sneeuw'] }], warnings: [{ moment: 'vertrek', level: 'info' }, { moment: 'vertrek', level: 'gevaar' }, { moment: 'x', level: 'gevaar' }] } as unknown as TripWeather;
    expect(weatherFlagsByMoment(w)).toEqual({ vertrek: ['sneeuw'] });
    expect(warningsForMoment(w, 'vertrek').map(x => x.level)).toEqual(['gevaar', 'info']);
  });
});

describe('autobahn', () => {
  const r = buildRoute(trip, HOME);
  it('keeps only messages near the leg, closures as let-op', () => {
    const items = [
      { identifier: 'near', title: 'A5 | X - Y', display_type: 'CLOSURE', isBlocked: 'true', coordinate: { lat: '48.5', long: '9.1' }, description: ['Vollsperrung', '', 'Ereignisnummer: 1'] },
      { identifier: 'far', title: 'A2 | Ost', display_type: 'WARNING', coordinate: { lat: '52.4', long: '13.4' } },
      { identifier: 'info', title: 'A8 | Z', display_type: 'WARNING', coordinate: { lat: 48.1, long: 9.7 } },
    ];
    const w = roadWarnings(items, r.legs[1]!);
    expect(w.map(x => [x.title, x.level])).toEqual([['Afsluiting: A5 | X - Y', 'let-op'], ['Melding: A8 | Z', 'info']]);
    expect(w[0]!.detail).toBe('Vollsperrung');
    expect(w[0]!.moment).toBe('vertrek-tussenstop@s1');
  });
  it('asks only for legs through Germany', () => {
    expect(touchesGermany(r.legs[1]!)).toBe(true);
    expect(touchesGermany({ countries: ['AT'], line: [{ lat: 47.1, lng: 11 }, { lat: 47.2, lng: 12.5 }] })).toBe(false);
  });
});

describe('which trips and pushes', () => {
  it('weather window: from 14 days before departure until return, at most 15 days ahead', () => {
    expect(weatherWindow(trip, at('2030-12-05T12:00'), TZ)).toBeNull();
    expect(weatherWindow(trip, at('2030-12-06T12:00'), TZ)).toEqual({ start: '2030-12-20', end: '2030-12-21', today: '2030-12-06' });
    expect(weatherWindow(trip, at('2030-12-13T12:00'), TZ)).toEqual({ start: '2030-12-20', end: '2030-12-28', today: '2030-12-13' });
    expect(weatherWindow(trip, at('2030-12-24T12:00'), TZ)).toEqual({ start: '2030-12-24', end: '2030-12-28', today: '2030-12-24' });
    expect(weatherWindow(trip, at('2030-12-29T12:00'), TZ)).toBeNull();
    expect(weatherWindow({ ...trip, phase: { kind: 'thuis' } }, at('2030-12-24T12:00'), TZ)).toBeNull();
  });
  it('evening run and under way', () => {
    expect(isEveningRun(at('2030-12-19T18:00'), TZ)).toBe(true);
    expect(isEveningRun(at('2030-12-19T15:00'), TZ)).toBe(false);
    expect(underway(trip, '2030-12-19')).toBe(false);
    expect(underway(trip, '2030-12-22')).toBe(true);
    expect(underway({ ...trip, phase: { kind: 'onderweg', nextStopId: 's1' } }, '2030-12-19')).toBe(true);
  });
  const ws: WeatherWarning[] = [
    { id: 'at', level: 'let-op', title: 'Oostenrijk: winterbanden verplicht, kettingen mogelijk', detail: 'Regel.', day: '2030-12-21', moment: 'm', source: 'regel' },
    { id: 'sn', level: 'gevaar', title: 'Veel sneeuw op de route', detail: 'Tot 12 cm.', day: '2030-12-21', moment: 'm', source: 'open-meteo' },
    { id: 'i', level: 'info', title: 'Info', detail: '', day: '2030-12-21', moment: 'm', source: 'regel' },
    { id: 'st', level: 'let-op', title: 'Strenge vorst', detail: '', day: '2030-12-21', moment: null, source: 'open-meteo' },
  ];
  it('evening message: worst first, travel warnings only', () => {
    const t = travelWarnings({ warnings: ws }, '2030-12-21');
    expect(t.map(w => w.id)).toEqual(['sn', 'at']);
    const m = eveningMessage('t1', t);
    expect(m).toMatchObject({ title: 'Morgen veel sneeuw op de route', url: '/trips/t1', tag: 't1_weer', urgent: '1' });
    expect(m.body).toBe('Tot 12 cm.\nOok: Oostenrijk: winterbanden verplicht, kettingen mogelijk');
    expect(eveningMessage('t1', [ws[0]!]).title).toBe('Morgen: Oostenrijk: winterbanden verplicht, kettingen mogelijk');
  });
  it('new dangers only against a previous doc', () => {
    expect(newDangers(null, { warnings: ws }, '2030-12-20')).toEqual([]);
    expect(newDangers({ warnings: [] }, { warnings: ws }, '2030-12-20').map(w => w.id)).toEqual(['sn']);
    expect(newDangers({ warnings: [ws[1]!] }, { warnings: ws }, '2030-12-20')).toEqual([]);
    expect(newDangers({ warnings: [] }, { warnings: ws }, '2030-12-22')).toEqual([]);
    expect(dangerMessage('t1', ws[1]!, '2030-12-20').body).toBe('Morgen · Tot 12 cm.');
  });
  it('recipients: grown-ups with notifications on, outside quiet hours', () => {
    const ms = [member('a', 'beheerder', ['ouders']), member('k', 'kind', ['kinderen']), member('b', 'lid', ['ouders'], { enabled: false })];
    expect(weatherRecipients(ms, at('2030-12-19T18:00'), TZ)).toEqual(['a']);
    expect(weatherRecipients(ms, at('2030-12-19T23:00'), TZ)).toEqual([]);
  });
  it('info and alarm can be switched off separately', () => {
    const ms = [
      member('a', 'beheerder', ['ouders']),
      member('i', 'lid', ['ouders'], { mutedMoments: ['weer-alarm'] }),
      member('x', 'lid', ['ouders'], { mutedMoments: ['weer-info'] }),
      member('n', 'lid', ['ouders'], { mutedMoments: ['weer-info', 'weer-alarm'] }),
    ];
    const now = at('2030-12-19T18:00');
    expect(weatherAudience(ms, now, TZ).map(a => a.uid)).toEqual(['a', 'i', 'x']);
    expect(weatherRecipients(ms, now, TZ, 'weer-alarm')).toEqual(['a', 'x']);
    expect(weatherRecipients(ms, now, TZ, 'weer-info')).toEqual(['a', 'i']);
    const leg = { moment: 'vertrek', date: '2030-12-21', fromStopId: null, toStopId: 's1', label: 'Thuis → Tussenstop', pointIds: [], flags: [], min: -4.2, max: 0.4, snowCm: 3, gustKmh: 30, code: 73 };
    const [a, i, x] = weatherAudience(ms, now, TZ);
    const t = travelWarnings({ warnings: ws }, '2030-12-21');
    expect(eveningFor(a!, 't1', t, [leg])!.title).toBe('Morgen veel sneeuw op de route');
    expect(eveningFor(i!, 't1', t, [leg])!.title).toBe('Morgen: Oostenrijk: winterbanden verplicht, kettingen mogelijk');
    expect(eveningFor(x!, 't1', t, [leg])!.urgent).toBe('1');
    expect(eveningFor(x!, 't1', [], [leg])).toBeNull();
    expect(eveningFor(i!, 't1', [], [leg])).toEqual(forecastMessage('t1', [leg]));
    expect(forecastMessage('t1', [leg])).toMatchObject({ title: 'Morgen reisdag: Thuis → Tussenstop', body: 'Sneeuw, -4° tot 0°, 3 cm sneeuw. Geen weerswaarschuwingen.' });
  });
});

/** Fake fetch: answers Open-Meteo and Autobahn, records URLs. */
function fakeFetch(snow: number) {
  const urls: string[] = [];
  const fn: Fetch = async url => {
    urls.push(url);
    const q = new URL(url);
    const n = (q.searchParams.get('latitude') ?? '').split(',').length;
    let body: unknown;
    if (url.includes('/elevation')) body = { elevation: Array.from({ length: n }, (_, i) => [110, 1180][i] ?? 2600) }; // stops first, then straight-line points
    else if (url.includes('/forecast')) {
      const one = { elevation: 1000, daily: { time: ['2030-12-20', '2030-12-21'], temperature_2m_min: [-2, -4], temperature_2m_max: [3, 0], snowfall_sum: [0, snow], precipitation_sum: [0, 4], weathercode: [3, 73], wind_gusts_10m_max: [30, 40] } };
      body = n === 1 ? one : Array.from({ length: n }, () => one);
    } else body = { warning: [], closure: [] };
    return { ok: true, status: 200, json: async () => body };
  };
  return { fn, urls };
}

describe('buildTripWeather', () => {
  it('two Open-Meteo calls, capped elevations, no home coordinates, Autobahn only near travel days', async () => {
    const { fn, urls } = fakeFetch(3);
    const win = { start: '2030-12-20', end: '2030-12-21', today: '2030-12-20' };
    let roadCalls = 0;
    const doc = await buildTripWeather(fn, trip, HOME, win, 1, async () => { roadCalls++; return []; });
    expect(urls).toHaveLength(2);
    for (const u of urls) {
      expect(u).not.toContain(String(HOME.lat));
      expect(u).not.toContain(String(HOME.lng));
    }
    expect(urls[1]).toContain('elevation=110,1180,1000,1000,1000,1180,1180');
    expect(urls[1]).not.toContain('2600');
    expect(roadCalls).toBe(1);
    expect(doc.legs.map(l => [l.moment, l.flags])).toEqual([['vertrek', []], ['vertrek-tussenstop@s1', ['sneeuw', 'gladheid']]]);
    expect(doc.warnings.some(w => w.id === 'sneeuw_vertrek-tussenstop@s1')).toBe(true);
    expect(JSON.stringify(doc)).not.toContain('undefined');
  });
  it('no stop locations → a doc with an explanation, no calls', async () => {
    const { fn, urls } = fakeFetch(0);
    const doc = await buildTripWeather(fn, { ...trip, stops: trip.stops.map(s => ({ ...s, location: undefined })) }, HOME,
      { start: '2030-12-20', end: '2030-12-21', today: '2030-12-20' }, 1, async () => []);
    expect(urls).toEqual([]);
    expect(doc.error).toMatch(/locatie/);
  });
});

describe('sendWeatherPushes', () => {
  function fakeEnv() {
    const logs = new Map<string, Record<string, unknown>>();
    const sent: { tokens: string[]; data: Record<string, string> }[] = [];
    const db = {
      doc: (path: string) => ({
        create: async (d: Record<string, unknown>) => { if (logs.has(path)) throw Object.assign(new Error('exists'), { code: 6 }); logs.set(path, d); },
        update: async (d: Record<string, unknown>) => { logs.set(path, { ...logs.get(path), ...d }); },
      }),
      collection: (path: string) => ({ get: async () => ({ docs: [{ id: 'tk', data: () => ({ token: `tok-${path.split('/')[1]}`, platform: 'android' }) }] }) }),
    } as unknown as Firestore;
    const messaging = {
      sendEachForMulticast: async (m: { tokens: string[]; data: Record<string, string> }) => {
        sent.push(m);
        return { responses: m.tokens.map(() => ({ success: true })), successCount: m.tokens.length, failureCount: 0 };
      },
    } as unknown as Messaging;
    return { env: { db, messaging }, logs, sent };
  }
  const members = async () => [member('a', 'beheerder', ['ouders']), member('k', 'kind', ['kinderen'])];
  const doc = (warnings: WeatherWarning[]): TripWeather => ({ fetchedAt: 1, points: [], legs: [], warnings });
  const snow: WeatherWarning = { id: 'sneeuw-veel_vertrek', level: 'gevaar', title: 'Veel sneeuw op de route', detail: 'Tot 10 cm.', day: '2030-12-20', moment: 'vertrek', source: 'open-meteo' };

  it('evening before departure: one push to grown-ups, once', async () => {
    const { env, logs, sent } = fakeEnv();
    const now = at('2030-12-19T18:00');
    await sendWeatherPushes(env, 'g', trip, null, doc([snow]), '2030-12-19', now, TZ, members);
    await sendWeatherPushes(env, 'g', trip, null, doc([snow]), '2030-12-19', now, TZ, members);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.tokens).toEqual(['tok-a']);
    expect(sent[0]!.data).toMatchObject({ title: 'Morgen veel sneeuw op de route', url: '/trips/t1', groupId: 'g' });
    expect([...logs.keys()]).toEqual(['groups/g/notifications/t1_weer_2030-12-20']);
  });
  it('new danger while under way, not in the evening push it was already in', async () => {
    const { env, sent, logs } = fakeEnv();
    const later = { ...snow, id: 'ijzel_vertrek-bestemming@s2', day: '2030-12-27', moment: 'vertrek-bestemming@s2', title: 'IJzel op de route' };
    await sendWeatherPushes(env, 'g', trip, doc([]), doc([later]), '2030-12-23', at('2030-12-23T11:00'), TZ, members);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.data.title).toBe('Waarschuwing: IJzel op de route');
    expect([...logs.keys()]).toEqual(['groups/g/notifications/t1_weer_gevaar_ijzel_vertrek-bestemming@s2']);
    // Not under way yet → no danger pushes outside the evening run.
    const f = fakeEnv();
    await sendWeatherPushes(f.env, 'g', trip, doc([]), doc([snow]), '2030-12-15', at('2030-12-15T11:00'), TZ, members);
    expect(f.sent).toHaveLength(0);
    // Alarm switched off → no danger push.
    const m = fakeEnv();
    await sendWeatherPushes(m.env, 'g', trip, doc([]), doc([later]), '2030-12-23', at('2030-12-23T11:00'), TZ,
      async () => [member('a', 'beheerder', ['ouders'], { mutedMoments: ['weer-alarm'] })]);
    expect(m.sent).toHaveLength(0);
  });
  it('evening before a travel day without warnings: forecast for those who want info', async () => {
    const { env, sent } = fakeEnv();
    const leg = { moment: 'vertrek', date: '2030-12-20', fromStopId: null, toStopId: 's1', label: 'Thuis → Tussenstop', pointIds: [], flags: [], min: 1, max: 6, snowCm: 0, gustKmh: 20, code: 3 };
    await sendWeatherPushes(env, 'g', trip, null, { ...doc([]), legs: [leg] }, '2030-12-19', at('2030-12-19T18:00'), TZ,
      async () => [member('a', 'beheerder', ['ouders']), member('b', 'lid', ['ouders'], { mutedMoments: ['weer-info'] })]);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.tokens).toEqual(['tok-a']);
    expect(sent[0]!.data).toMatchObject({ title: 'Morgen reisdag: Thuis → Tussenstop', body: 'Bewolkt, 1° tot 6°. Geen weerswaarschuwingen.' });
  });
});
