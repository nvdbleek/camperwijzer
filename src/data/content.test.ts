import { describe, expect, it } from 'vitest';
import { CONTENT_ITEMS, COUNTRIES, TOPICS } from './index';
import { DEFAULT_PROFILES, type ContentItem, type ListItem, type MomentKind, type Source, type Trip, type Vehicle } from '../model/types';
import type { DocFacts } from '../model/documents';
import { DEPARTURE_KINDS, listFor, momentKey, momentsOf, placeholdersOf } from '../engine';
import { genericVehicle, ownerLikeVehicle, skiTrip, summerTrip, vehicle } from '../engine/fixtures';

const MOMENTS: MomentKind[] = [
  'vooraf-14', 'vooraf-7', 'vooraf-2', 'inpakken', 'vertrek',
  'aankomst-tussenstop', 'vertrek-tussenstop', 'aankomst-bestemming',
  'dagelijks', 'vertrek-bestemming', 'thuis',
];
/** Put-out moment → the departure moment where the take-back half belongs. */
const PAIR_MOMENT: Partial<Record<MomentKind, MomentKind>> = {
  'aankomst-tussenstop': 'vertrek-tussenstop',
  'aankomst-bestemming': 'vertrek-bestemming',
};
const SOURCE_KINDS = ['oude-app', 'extern', 'correctie', 'eigen', 'camping'];
const SEASONS = ['zomer', 'winter', 'tussen'];
const STOP_TYPES = ['tussenstop', 'bestemming'];
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const byKey = new Map(CONTENT_ITEMS.map(i => [i.key, i]));
const topicIds = new Set(TOPICS.map(t => t.id));
const countryCodes = new Set(COUNTRIES.map(c => c.code));
const profileIds = new Set(DEFAULT_PROFILES.map(p => p.id));

function checkSource(s: Source | undefined, where: string) {
  expect(s, `${where}: source`).toBeDefined();
  expect(SOURCE_KINDS, `${where}: source.kind`).toContain(s!.kind);
  expect(typeof s!.checked, `${where}: source.checked`).toBe('boolean');
  if (s!.ref) {
    // A public URL or an audit/repo file name, never a local path.
    expect(s!.ref, `${where}: ref`).not.toMatch(/^(\/|~|[A-Za-z]:\\)|\/Users\/|\/home\//);
  }
}

/** All human-readable strings of the content (not keys, refs or `updated`). */
function texts(): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = [];
  for (const i of CONTENT_ITEMS) {
    out.push({ where: `item ${i.key}`, text: i.text });
    if (i.detail) out.push({ where: `item ${i.key}`, text: i.detail });
    if (i.source?.note) out.push({ where: `item ${i.key} note`, text: i.source.note });
  }
  for (const t of TOPICS) {
    for (const s of [t.title, t.sum, t.intro, t.warn ?? '', ...(t.steps ?? []), ...(t.tips ?? []), ...(t.sources ?? []).map(s => s.note ?? '')]) {
      out.push({ where: `topic ${t.id}`, text: s });
    }
  }
  for (const c of COUNTRIES) {
    for (const s of [c.name, c.toll, c.alcohol, c.lights, c.winter, c.overnight, c.emergency ?? '', ...(c.extra ?? []), ...(c.todo ?? []), ...(c.winterTodo ?? [])]) {
      out.push({ where: `country ${c.code}`, text: s });
    }
  }
  return out;
}

describe('content items', () => {
  it('has unique, slug-like keys', () => {
    const keys = CONTENT_ITEMS.map(i => i.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k, k).toMatch(SLUG);
  });

  it('uses known moments, profiles, topics and sources', () => {
    for (const i of CONTENT_ITEMS) {
      expect(MOMENTS, i.key).toContain(i.moment);
      expect(profileIds.has(i.profile), `${i.key}: profile ${i.profile}`).toBe(true);
      if (i.topic) expect(topicIds.has(i.topic), `${i.key}: topic ${i.topic}`).toBe(true);
      checkSource(i.source, i.key);
      expect(i.text.trim().length, i.key).toBeGreaterThan(3);
    }
  });

  // Owner-like vehicle plus the optional parts it lacks (breakdown assistance), all fields filled in.
  const describedVehicle: Vehicle = {
    ...ownerLikeVehicle,
    breakdown: { provider: 'anders', name: 'Pechhulp', phone: '+31 0', phoneHome: '0', membership: 'TEST', note: 'Notitie' },
  };

  it('has valid conditions', () => {
    for (const i of CONTENT_ITEMS) {
      const w = i.when;
      if (!w) continue;
      for (const s of w.season ?? []) expect(SEASONS, i.key).toContain(s);
      for (const s of w.stopType ?? []) expect(STOP_TYPES, i.key).toContain(s);
      for (const c of w.countries ?? []) expect(countryCodes.has(c), `${i.key}: country ${c}`).toBe(true);
      for (const [path, values] of Object.entries(w.vehicle ?? {})) {
        if (Array.isArray(values)) {
          expect(values.length > 0, `${i.key}: vehicle.${path}`).toBe(true);
        } else if ('set' in values) {
          // Presence check: exactly {set: boolean}.
          expect(Object.keys(values), `${i.key}: vehicle.${path}`).toEqual(['set']);
          expect(typeof values.set, `${i.key}: vehicle.${path}`).toBe('boolean');
        } else {
          expect(Object.keys(values).length > 0 && Object.keys(values).every(k => k === 'lt' || k === 'gt'), `${i.key}: vehicle.${path}`).toBe(true);
          for (const n of Object.values(values)) expect(typeof n, `${i.key}: vehicle.${path}`).toBe('number');
        }
        // The path must exist on a fully described vehicle (catches typos such as "bikeRackKg").
        const p = path.replace(/^(vehicle\.)?(equipment\.)?/, '');
        const known = p.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], ownerLikeVehicle.equipment)
          ?? p.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], describedVehicle);
        expect(known, `${i.key}: unknown vehicle path ${path}`).toBeDefined();
      }
      for (const [field, cond] of Object.entries(w.site ?? {})) {
        expect(Object.keys(cond).length > 0, `${i.key}: site.${field}`).toBe(true);
        if (field === 'kind') for (const v of Object.values(cond)) expect(['camping', 'camperplaats'], i.key).toContain(v);
      }
      for (const f of w.weather ?? []) expect(['sneeuw', 'gladheid', 'storm'], `${i.key}: weather`).toContain(f);
      // Weather flags are only computed for travel (departure) moments.
      if (w.weather) expect(['vertrek', 'vertrek-tussenstop', 'vertrek-bestemming'], i.key).toContain(i.moment);
    }
  });

  it('has at least 3 items for every moment', () => {
    for (const m of MOMENTS) {
      expect(CONTENT_ITEMS.filter(i => i.moment === m).length, m).toBeGreaterThanOrEqual(3);
    }
  });

  it('pairs point both ways, from arrival to the matching departure', () => {
    const paired = CONTENT_ITEMS.filter(i => i.pair);
    expect(paired.length).toBeGreaterThanOrEqual(2);
    for (const i of paired) {
      const other = byKey.get(i.pair!);
      expect(other, `${i.key}: pair ${i.pair} exists`).toBeDefined();
      expect(other!.pair, `${other!.key} points back to ${i.key}`).toBe(i.key);
      const [out, back] = PAIR_MOMENT[i.moment] ? [i, other!] : [other!, i];
      expect(PAIR_MOMENT[out.moment], `${out.key}: put-out half on an arrival moment`).toBeDefined();
      expect(back.moment, `${back.key}: take-back half on the matching departure`).toBe(PAIR_MOMENT[out.moment]);
      expect(back.urgent, `${back.key}: take-back is urgent`).toBe(true);
      expect(back.when ?? null, `${back.key}: same condition as ${out.key}`).toEqual(out.when ?? null);
    }
  });
});

describe('topics and countries', () => {
  it('topics have unique ids, known categories and sources', () => {
    const ids = TOPICS.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TOPICS) {
      expect(t.id).toMatch(SLUG);
      expect(['basis', 'zomer', 'winter', 'reis', 'voertuig', 'veiligheid']).toContain(t.cat);
      expect(t.sources?.length, `${t.id}: sources`).toBeGreaterThan(0);
      t.sources!.forEach(s => checkSource(s, t.id));
      for (const v of t.videos ?? []) {
        expect(v.url, `${t.id}: video`).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
        expect(['en', 'nl', 'de']).toContain(v.lang);
      }
    }
  });

  it('countries have unique codes and sources', () => {
    const codes = COUNTRIES.map(c => c.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const c of COUNTRIES) {
      expect(c.code).toMatch(/^[A-Z]{2}$/);
      c.sources?.forEach(s => checkSource(s, c.code));
      if (c.updated) expect(c.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    for (const code of ['AT', 'CH', 'IT']) expect(COUNTRIES.find(c => c.code === code)?.updated, code).toBeDefined();
  });
});

describe('privacy (the repository is public)', () => {
  const all = texts();

  it('contains no trip dates (years only in vignette context)', () => {
    for (const { where, text } of all) {
      if (/\b202[67]\b/.test(text)) expect(text, `${where}: year outside vignette context`).toMatch(/vignet/i);
    }
  });

  it('contains no e-mail addresses', () => {
    for (const { where, text } of all) expect(text, where).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
  });

  it('does not name the booked campsite or its valley', () => {
    for (const { where, text } of all) expect(text, where).not.toMatch(/Längenfeld|Laengenfeld|Ötztal|Oetztal|Sölden|Soelden/i);
    const json = JSON.stringify([CONTENT_ITEMS, TOPICS, COUNTRIES]);
    expect(json).not.toMatch(/camping-oetztal|soelden\.com/i);
  });
});

describe('daily winter routine', () => {
  const routine = CONTENT_ITEMS.filter(i => i.key.startsWith('dag-w-'));
  const daily = (trip: ReturnType<typeof skiTrip>) =>
    listFor({ kind: 'dagelijks', stopId: 's2', date: '2030-01-07' }, { trip, vehicle, content: CONTENT_ITEMS, custom: [], done: {} })
      .map(l => l.item.key);

  it('has a winter guide topic and routine items on the daily moment', () => {
    expect(TOPICS.find(t => t.id === 'winter-dagelijks')?.cat).toBe('winter');
    expect(routine.length).toBeGreaterThanOrEqual(10);
    for (const i of routine) {
      expect(i.moment, i.key).toBe('dagelijks');
      expect(i.when?.season, i.key).toEqual(['winter']);
      expect(i.when?.stopType, i.key).toEqual(['bestemming']);
    }
  });

  it('shows on a daily moment of a winter destination stop, not in summer', () => {
    const winter = daily(skiTrip());
    for (const k of ['dag-w-co-melder', 'dag-w-luchten', 'dag-w-skischoenen', 'dag-w-opstap', 'dag-schoorsteen']) {
      expect(winter, k).toContain(k);
    }
    const summer = daily(skiTrip({ season: 'zomer', ski: false }));
    expect(summer.filter(k => k.startsWith('dag-w-'))).toEqual([]);
    expect(summer).not.toContain('dag-schoorsteen');
  });

  it('gives children their own tasks only when there are children', () => {
    const noKids = daily(skiTrip({ people: { adults: 2, children: 0 } }));
    expect(noKids).not.toContain('dag-w-skischoenen');
    expect(noKids).toContain('dag-w-luchten');
  });
});

/* ---------------- Generic content: every task follows from trip, stop, vehicle or weather data ---------------- */

/** All list items of a whole trip (every moment), with snow and storm forecast on every travel moment. */
function wholeTrip(trip: Trip, v: Vehicle | null): ListItem[] {
  const weather: Record<string, string[]> = {};
  for (const m of momentsOf(trip)) if (DEPARTURE_KINDS.includes(m.kind)) weather[momentKey(m)] = ['sneeuw', 'gladheid', 'storm'];
  return momentsOf(trip).flatMap(ref => listFor(ref, { trip, vehicle: v, content: CONTENT_ITEMS, custom: [], done: {}, weather }));
}
const keysOf = (l: ListItem[]) => new Set(l.map(x => x.item.key));
const textOf = (l: ListItem[], key: string) => l.find(x => x.item.key === key)?.item.text;

describe('content for any family', () => {
  const generic = wholeTrip(summerTrip(), genericVehicle);
  const genericKeys = keysOf(generic);
  const owner = wholeTrip(skiTrip(), ownerLikeVehicle);
  const ownerKeys = keysOf(owner);

  it('gives a summer family without ski, kids, bike carrier or Truma no such tasks', () => {
    for (const l of generic) {
      const w = l.item.when ?? {};
      expect(w.season ?? ['zomer'], l.item.key).toContain('zomer');
      expect(w.ski, l.item.key).not.toBe(true);
      expect(w.children, l.item.key).not.toBe(true);
      expect(l.item.text, l.item.key).not.toMatch(/Truma|Combi|DuoControl|EisEx|FrostControl|alumin|fiets|\bski|kinder|ketting|winterband|\bP\b|AGM/i);
      // Children's chores go to everyone on a trip without children.
      expect(l.assignee, l.item.key).not.toEqual({ type: 'profile', id: 'kinderen' });
    }
  });

  it('gives that family the tasks that fit its own van and sites', () => {
    for (const k of ['tus-parkeren-hand', 'best-parkeren-hand', 'tus-geen-stroom', 'tus-camperplaats', 'best-camperplaats', 'best-cee', 'gasflessen-vol', 'th-accu-lithium']) {
      expect(genericKeys, k).toContain(k);
    }
    for (const k of ['tus-parkeren', 'best-parkeren', 'tus-stroom', 'best-inchecken', 'best-stoelen', 'best-luifel', 'koelkast-12v', 'gas-duocontrol-rijden', 'fietsen-gewicht', 'weer-kettingen-vertrek']) {
      expect(genericKeys, k).not.toContain(k);
    }
    expect(textOf(generic, 'gasflessen-vol')).toBe('Gasflessen vol: 1× 5 kg');
    expect(genericKeys).toContain('gas-dicht-rijden');
  });

  it('still gives the fully equipped family on a ski trip its equipment-specific tasks', () => {
    for (const k of [
      'eisex-aan', 'gas-duocontrol-rijden', 'best-frostcontrol', 'best-stroom-16a', 'tus-parkeren', 'best-parkeren',
      'kettingen-oefenen', 'pak-kettingen', 'winterbanden-profiel', 'camping-alu-ruil', 'dag-w-skischoenen', 'best-skirek',
      'best-cee', 'tus-stroom', 'best-inchecken', 'vignet-at', 'weer-kettingen-vertrek', 'dag-w-accu', 'best-sat',
    ]) expect(ownerKeys, k).toContain(k);
    for (const k of ['tus-parkeren-hand', 'kettingen-regelen', 'winterbanden-regelen', 'tol-zwaar-at', 'dag-w-lithium', 'best-boiler-vullen', 'gas-dicht-rijden']) {
      expect(ownerKeys, k).not.toContain(k);
    }
    // Winter: one gas task that also says propane (gasflessen-vol is the summer/between-season version).
    expect(textOf(owner, 'gas-propaan')).toBe('Gasflessen vol met propaan, geen butaan (butaan stopt rond 0 °C): 2× 11 kg');
    expect(textOf(owner, 'gasflessen-vol')).toBeUndefined();
    expect(textOf(wholeTrip(summerTrip(), ownerLikeVehicle), 'gasflessen-vol')).toBe('Gasflessen vol: 2× 11 kg');
    const summer = wholeTrip(summerTrip({ countries: ['NL', 'IT'], stops: [] }), ownerLikeVehicle);
    expect(textOf(summer, 'fietsen-gewicht')).toBe('Fietsen mee? Drager en fietsen samen max. 60 kg');
    expect(keysOf(summer)).toContain('land-it-es-fietsbord');
  });

  it('asks for winter tyres, chains and the right toll when the vehicle lacks them or is heavier', () => {
    const heavy: Vehicle = { ...genericVehicle, massKg: 4200 };
    const keys = keysOf(wholeTrip(skiTrip({ countries: ['NL', 'DE', 'AT', 'CH'] }), heavy));
    for (const k of ['kettingen-regelen', 'winterbanden-regelen', 'tol-zwaar-at', 'tol-zwaar-ch', 'dag-w-lithium', 'best-boiler-vullen']) expect(keys, k).toContain(k);
    for (const k of ['vignet-at', 'land-ch-vignet', 'kettingen-oefenen', 'pak-kettingen', 'best-frostcontrol']) expect(keys, k).not.toContain(k);
  });

  it('shows no gas bottle tasks for a vehicle without gas', () => {
    const noGas: Vehicle = { ...genericVehicle, equipment: { ...genericVehicle.equipment, gasBottles: { count: 0, kg: 0, material: 'staal' } } };
    for (const l of wholeTrip(skiTrip(), noGas)) expect(`${l.item.text} ${l.item.detail ?? ''}`, l.item.key).not.toMatch(/gasfles|propaan|butaan/i);
  });

  it('breakdown task: only a prompt when no number is set (the number itself is on the trip)', () => {
    const pech: Vehicle = { ...genericVehicle, breakdown: { provider: 'vab', name: 'VAB', phone: '+32 3 253 65 65' } };
    expect(keysOf(wholeTrip(skiTrip(), pech))).not.toContain('pechhulp-invullen');
    for (const v of [genericVehicle, null]) expect(keysOf(wholeTrip(skiTrip(), v))).toContain('pechhulp-invullen');
  });

  it('asks about MOT and gas inspection only while the camper has no due date for them', () => {
    const dated = (keys: string[]): Vehicle => ({ ...genericVehicle, maintenance: keys.map(key => ({ key, label: key, due: '2031-06-01', intervalMonths: 12 })) });
    for (const v of [genericVehicle, null]) for (const k of ['apk-onderhoud']) expect(keysOf(wholeTrip(skiTrip(), v)), k).toContain(k);
    expect(keysOf(wholeTrip(skiTrip(), genericVehicle))).toContain('gas-keuring');
    const all = keysOf(wholeTrip(skiTrip(), dated(['apk', 'onderhoud', 'gaskeuring', 'gasdrukregelaar'])));
    for (const k of ['apk-onderhoud', 'gas-keuring']) expect(all, k).not.toContain(k);
    // One date still missing: keep asking.
    expect(keysOf(wholeTrip(skiTrip(), dated(['apk', 'gaskeuring'])))).toContain('apk-onderhoud');
  });

  it('asks to email the campsite only while a stop still lacks site facts', () => {
    const known = { amps: 16, plug: 'cee' as const, waterAtPitch: true, drainAtPitch: false };
    const t = skiTrip();
    expect(keysOf(wholeTrip(t, genericVehicle))).toContain('camping-mailen');
    const filled = skiTrip({ stops: t.stops.map(s => ({ ...s, site: { ...s.site, ...known } })) });
    expect(keysOf(wholeTrip(filled, genericVehicle))).not.toContain('camping-mailen');
    // A camperplaats you can't email does not count.
    const aire = skiTrip({ stops: t.stops.map((s, i) => ({ ...s, site: i === 0 ? { kind: 'camperplaats' as const } : { ...s.site, ...known } })) });
    expect(keysOf(wholeTrip(aire, genericVehicle))).not.toContain('camping-mailen');
    expect(keysOf(wholeTrip(skiTrip({ stops: [] }), genericVehicle))).not.toContain('camping-mailen');
  });

  it('drops one-time tasks done for this camper on another trip, keeps them ticked on that trip', () => {
    const done: Vehicle = { ...ownerLikeVehicle, onceDone: { 'kettingen-oefenen': { tripId: 'elders', at: 1, by: 'u' } } };
    expect(keysOf(wholeTrip(skiTrip(), ownerLikeVehicle))).toContain('kettingen-oefenen');
    expect(keysOf(wholeTrip(skiTrip(), done))).not.toContain('kettingen-oefenen');
    const here: Vehicle = { ...ownerLikeVehicle, onceDone: { 'kettingen-oefenen': { tripId: skiTrip().id, at: 1, by: 'u' } } };
    expect(keysOf(wholeTrip(skiTrip(), here))).toContain('kettingen-oefenen');
  });

  it('sums up gear that stays in the camper in one packing task', () => {
    const fixed: Vehicle = { ...ownerLikeVehicle, fixedGear: ['pak-cee', 'pak-waterslang', 'pak-sneeuwschep'] };
    const before = keysOf(wholeTrip(skiTrip(), ownerLikeVehicle));
    expect(before).not.toContain('vaste-uitrusting');
    const list = wholeTrip(skiTrip(), fixed);
    const keys = keysOf(list);
    for (const k of fixed.fixedGear!) expect(keys, k).not.toContain(k);
    const summary = list.find(l => l.item.key === 'vaste-uitrusting')!;
    expect(summary.item.detail).toContain('CEE');
    expect(summary.item.detail).toContain('Sneeuwschep');
    // Only fixable packing tasks can be left out.
    expect(CONTENT_ITEMS.filter(i => i.fixable).every(i => i.moment === 'inpakken')).toBe(true);
  });

  it('drops document tasks once a valid document for the trip is stored', () => {
    const trip = skiTrip();
    const keys = (documents?: DocFacts[]) => new Set(momentsOf(trip).flatMap(ref =>
      listFor(ref, { trip, vehicle: ownerLikeVehicle, content: CONTENT_ITEMS, custom: [], done: {}, documents })).map(l => l.item.key));
    for (const k of ['imv-printen', 'reisverzekering', 'vignet-at', 'documenten-kopie']) expect(keys(undefined), k).toContain(k);
    for (const k of ['imv-printen', 'reisverzekering', 'vignet-at']) expect(keys([]), k).toContain(k);
    const stored = keys([
      { type: 'verzekering', vehicleId: trip.vehicleId ?? undefined },
      { type: 'kenteken' },
      { type: 'reisverzekering', expires: '2031-01-01' },
      { type: 'vignet', country: 'AT', expires: '2030-12-31' },
    ]);
    for (const k of ['imv-printen', 'reisverzekering', 'vignet-at', 'documenten-kopie']) expect(stored, k).not.toContain(k);
    // An expired vignette, or one for another country, does not count.
    expect(keys([{ type: 'vignet', country: 'AT', expires: '2030-01-05' }])).toContain('vignet-at');
    expect(keys([{ type: 'vignet', country: 'CH', expires: '2031-01-01' }])).toContain('vignet-at');
  });

  it('asks about snow chains only on routes through countries with chain rules', () => {
    const nl = skiTrip({ countries: ['NL'], stops: skiTrip().stops.map(s => ({ ...s, country: 'NL' })) });
    const keys = keysOf(wholeTrip(nl, ownerLikeVehicle));
    for (const k of ['kettingen-oefenen', 'pak-kettingen', 'dag-w-kettingen', 'weer-kettingen-vertrek', 'pak-hoofdlamp']) expect(keys, k).not.toContain(k);
    expect(keysOf(wholeTrip(skiTrip(), ownerLikeVehicle))).toContain('pak-kettingen');
  });

  it('fills every placeholder from a condition on the same vehicle path', () => {
    for (const i of CONTENT_ITEMS) {
      for (const p of placeholdersOf(`${i.text} ${i.detail ?? ''}`)) {
        // A condition on the path itself or on a sibling (e.g. gasBottles.count guards {gasBottles.kg}).
        const guarded = Object.keys(i.when?.vehicle ?? {}).some(k => k === p || k.split('.')[0] === p.split('.')[0]);
        expect(guarded, `${i.key}: {${p}} needs a vehicle condition`).toBe(true);
      }
    }
    for (const l of [...generic, ...owner]) expect(`${l.item.text} ${l.item.detail ?? ''}`, l.item.key).not.toMatch(/[{}]|\?\s?(kg|×)/);
  });
});

/**
 * Lint: brand names, owner-specific numbers and equipment words only in items conditioned on that equipment.
 * Pragmatic: a few patterns that caught real owner-specific texts.
 */
describe('content lint (no owner-specific wording)', () => {
  type W = NonNullable<ContentItem['when']>;
  const veh = (w: W, path: string) => w.vehicle?.[path];
  const only = (w: W, path: string, ok: (string | number | boolean)[]) => {
    const v = veh(w, path);
    return Array.isArray(v) && v.every(x => ok.includes(x));
  };
  const has = (w: W, path: string) => veh(w, path) !== undefined;
  const RULES: { re: RegExp; ok: (w: W, text: string) => boolean; why: string }[] = [
    { re: /Truma|\bCombi\b|FrostControl/, ok: w => only(w, 'heating', ['combi-gas', 'combi-e', 'combi-diesel']), why: 'Truma Combi heating' },
    { re: /DuoControl/, ok: w => only(w, 'duoControl', [true]), why: 'DuoControl' },
    { re: /EisEx/, ok: w => only(w, 'eisEx', [true]), why: 'EisEx' },
    { re: /alumin|Alugas|\balu\b/i, ok: w => only(w, 'gasBottles.material', ['alu']), why: 'aluminium bottles' },
    { re: /\b(in|dan) P\b|9-traps|Autostick/, ok: (w, t) => only(w, 'gearbox', ['automaat']) || /versnelling/.test(t), why: 'automatic gearbox' },
    { re: /fiets/i, ok: w => has(w, 'bikeRackMaxKg'), why: 'bike carrier' },
    { re: /\bski|skipas|skischoen|skibus/i, ok: w => w.ski === true, why: 'ski trip' },
    { re: /kinderen|kinderzitje/i, ok: w => w.children === true, why: 'children' },
    { re: /hefbed/i, ok: w => only(w, 'dropDownBed', [true]), why: 'drop-down bed' },
    { re: /luifel/i, ok: w => only(w, 'awning', [true]), why: 'awning' },
    { re: /\bSAT\b|\bTV\b/, ok: w => only(w, 'tvSat', [true]), why: 'TV/SAT' },
    { re: /AdBlue|diesel/i, ok: w => only(w, 'fuel', ['diesel']) || only(w, 'heating', ['combi-diesel']), why: 'diesel' },
    { re: /gasfles|propaan|butaan|gasadapter/i, ok: w => has(w, 'gasBottles.count') || only(w, 'duoControl', [true]) || only(w, 'gasBottles.material', ['alu']), why: 'gas bottles' },
    { re: /lithium/i, ok: w => only(w, 'battery', ['lithium']), why: 'lithium battery' },
    { re: /\bAGM\b/, ok: w => only(w, 'battery', ['agm', 'gel']), why: 'AGM battery' },
    { re: /sneeuwketting/i, ok: w => w.season?.every(s => s !== 'zomer') === true || has(w, 'snowChains'), why: 'snow chains' },
    { re: /Carado|Ducato|Fiat|Schaudt|Thetford|Dometic|Alde|Webasto/i, ok: () => false, why: 'brand or model name' },
    { re: /\b(60|11)\s?kg\b|\d\s?×|twee (volle )?gasflessen|± ?20 ?L\b/i, ok: () => false, why: 'owner-specific number (use a {placeholder})' },
    { re: /NKC/, ok: () => false, why: 'one club (belongs in the breakdown presets, src/model/breakdown.ts)' },
  ];

  it('flags owner-specific wording in task texts', () => {
    const bad: string[] = [];
    for (const i of CONTENT_ITEMS) {
      const w = i.when ?? {};
      const fields = [['text', i.text], ['detail', i.detail ?? '']] as const;
      for (const [field, raw] of fields) {
        const t = raw.replace(/\{[\w.]+\}/g, '');
        for (const r of RULES) {
          if (r.re.test(t) && !r.ok(w, t)) bad.push(`${i.key} (${field}): ${r.why}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
