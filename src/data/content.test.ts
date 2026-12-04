import { describe, expect, it } from 'vitest';
import { CONTENT_ITEMS, COUNTRIES, TOPICS } from './index';
import { DEFAULT_PROFILES, type MomentKind, type Source } from '../model/types';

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

  it('has valid conditions', () => {
    for (const i of CONTENT_ITEMS) {
      const w = i.when;
      if (!w) continue;
      for (const s of w.season ?? []) expect(SEASONS, i.key).toContain(s);
      for (const s of w.stopType ?? []) expect(STOP_TYPES, i.key).toContain(s);
      for (const c of w.countries ?? []) expect(countryCodes.has(c), `${i.key}: country ${c}`).toBe(true);
      for (const [path, values] of Object.entries(w.vehicle ?? {})) {
        expect(Array.isArray(values) && values.length > 0, `${i.key}: vehicle.${path}`).toBe(true);
      }
      for (const [field, cond] of Object.entries(w.site ?? {})) {
        expect(Object.keys(cond).length > 0, `${i.key}: site.${field}`).toBe(true);
      }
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
