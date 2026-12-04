/**
 * Thin adapter over the shared checklist engine (src/engine). The engine workstream exports
 * momentsOf, listFor, schedule and currentMoment as plain functions from src/engine/index.ts;
 * we look them up by name so this compiles before they exist and needs no change once they do.
 */
import * as engineModule from '../../src/engine/index';
import type { EngineApi } from '../../src/engine/index';

const mod = engineModule as unknown as Partial<Record<keyof EngineApi, unknown>>;

function need<K extends keyof EngineApi>(name: K): EngineApi[K] {
  const f = mod[name];
  if (typeof f !== 'function') throw new Error(`src/engine exporteert ${name}() nog niet`);
  return f as EngineApi[K];
}

export const engine: EngineApi = {
  momentsOf: trip => need('momentsOf')(trip),
  listFor: (ref, input) => need('listFor')(ref, input),
  schedule: (trip, group) => need('schedule')(trip, group),
  currentMoment: (trip, now) => need('currentMoment')(trip, now),
};

export { momentKey, checkId, parseMomentKey } from '../../src/engine/index';
export type { EngineInput } from '../../src/engine/index';
