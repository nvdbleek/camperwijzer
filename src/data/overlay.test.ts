/**
 * Validates every content overlay that exists (src/data/i18n/<lang>/{items,topics,countries,restrictions}.json) against the
 * Dutch source: every key exists, arrays keep their length, every {placeholder} and HTML tag of the source is
 * kept, and URLs are unchanged. Runs over whatever files are there (empty `{}` overlays pass).
 */
import { describe, expect, it } from 'vitest';
import { CONTENT_ITEMS } from './items';
import { TOPICS } from './topics';
import { COUNTRIES } from './countries';
import { RESTRICTIONS } from './restrictions';
import { applyOverlay } from './overlay';

const files = import.meta.glob<Record<string, unknown>>('./i18n/*/*.json', { eager: true, import: 'default' });

const SOURCES: Record<string, Map<string, unknown>> = {
  items: new Map(CONTENT_ITEMS.map(i => [i.key, i])),
  topics: new Map(TOPICS.map(t => [t.id, t])),
  countries: new Map(COUNTRIES.map(c => [c.code, c])),
  restrictions: new Map(RESTRICTIONS.map(r => [r.id, r])),
};

const tokens = (s: string) => [
  ...[...s.matchAll(/\{[A-Za-z][\w.]*\}/g)].map(m => m[0]),
  ...[...s.matchAll(/<\/?[a-z]+\s*\/?>/gi)].map(m => m[0].toLowerCase()),
].sort();
const urls = (s: string) => [...s.matchAll(/https?:\/\/[^\s)"'<>]+/g)].map(m => m[0]).sort();

/** Problems of one overlay value against its source value, as "path: message". */
function check(src: unknown, ov: unknown, path: string, out: string[]) {
  if (ov === undefined || ov === null) return;
  if (typeof src === 'string') {
    if (typeof ov !== 'string') { out.push(`${path}: expected a string`); return; }
    if (!ov.trim()) return; // empty = stays Dutch
    const missing = tokens(src).filter(t => !tokens(ov).includes(t));
    if (missing.length) out.push(`${path}: lost ${missing.join(' ')}`);
    if (urls(src).join(' ') !== urls(ov).join(' ')) out.push(`${path}: URLs changed`);
    return;
  }
  if (Array.isArray(src)) {
    if (!Array.isArray(ov)) { out.push(`${path}: expected an array`); return; }
    if (ov.length !== src.length) out.push(`${path}: ${ov.length} entries instead of ${src.length}`);
    src.forEach((x, i) => check(x, ov[i], `${path}[${i}]`, out));
    return;
  }
  if (src && typeof src === 'object') {
    if (typeof ov !== 'object' || Array.isArray(ov)) { out.push(`${path}: expected an object`); return; }
    for (const [k, v] of Object.entries(ov as Record<string, unknown>)) {
      if (!(k in (src as object))) { out.push(`${path}.${k}: not in the source`); continue; }
      check((src as Record<string, unknown>)[k], v, `${path}.${k}`, out);
    }
    return;
  }
  if (ov !== src) out.push(`${path}: non-text value differs`);
}

describe('content overlays', () => {
  const entries = Object.entries(files);
  it('exist for every language and kind', () => {
    for (const lang of ['en', 'fr', 'de', 'es']) for (const kind of ['items', 'topics', 'countries', 'restrictions']) {
      expect(files[`./i18n/${lang}/${kind}.json`], `${lang}/${kind}`).toBeDefined();
    }
  });
  for (const [file, overlay] of entries) {
    const kind = /\/(\w+)\.json$/.exec(file)![1]!;
    it(`${file} matches the Dutch source`, () => {
      const source = SOURCES[kind];
      expect(source, `unknown overlay kind ${kind}`).toBeDefined();
      const problems: string[] = [];
      for (const [id, ov] of Object.entries(overlay ?? {})) {
        if (!source!.has(id)) { problems.push(`${id}: no such ${kind} key`); continue; }
        check(source!.get(id), ov, id, problems);
        // Applying never changes ids or links.
        const applied = applyOverlay(source!.get(id), ov) as Record<string, unknown>;
        for (const f of ['key', 'id', 'code', 'url', 'sources', 'when', 'moment', 'profile', 'rules', 'location', 'countries'] as const) {
          expect(applied[f], `${id}.${f}`).toEqual((source!.get(id) as Record<string, unknown>)[f]);
        }
      }
      expect(problems).toEqual([]);
    });
  }
});
