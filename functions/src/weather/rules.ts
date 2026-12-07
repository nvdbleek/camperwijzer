/**
 * Rule-based weather warnings (DESIGN §7.5). Pure: forecasts in, legs + warnings out.
 * Thresholds are deliberately simple and conservative for a 3.5 t motorhome.
 */
import type { DayForecast, WarningLevel, WeatherFlag, WeatherLeg, WeatherWarning } from '../../../src/model/weather';
import type { VehicleEquipment } from '../../../src/model/types';
import { addDays } from '../../../src/engine/time';
import type { RouteLeg, RoutePoint } from './route';
import { num, TR_LANGS, type Lang } from '../i18n';
import { inAllLangs, type WeatherTexts } from './texts';

export const T = {
  snowLegCm: 0.5, // any real snowfall on the route
  snowLegHeavyCm: 8,
  // Staying at a stop (one night): wind for the awning and a parked motorhome, frost for water and
  // heating, snow for the roof and the heater flue.
  snowStayHeavyCm: 15,
  snowStaySevereCm: 30,
  frostStay: -2,
  frostStayGevaar: -10,
  gustStayLetOp: 50,
  gustStayGevaar: 70,
  slipMin: 0.5, // min temp (°C) at/below which wet roads can freeze
  slipPrecipMm: 0.5,
  gustLetOp: 70, // km/h; high-sided vehicle
  gustGevaar: 90,
} as const;

const FREEZING_RAIN = new Set([56, 57, 66, 67]);
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);

export const isSnowDay = (d: DayForecast) => (d.snowCm ?? 0) >= T.snowLegCm || (d.code != null && SNOW_CODES.has(d.code));
export const isFreezingRain = (d: DayForecast) => d.code != null && FREEZING_RAIN.has(d.code);
export const isSlippery = (d: DayForecast) =>
  isFreezingRain(d) || (d.min != null && d.min <= T.slipMin && (d.precipMm ?? 0) >= T.slipPrecipMm);

/** 1 Nov – 15 Apr: Austrian situational winter-equipment duty (KFG §102 Abs. 8a). */
export function inAustrianWinterPeriod(date: string): boolean {
  const md = date.slice(5);
  return md >= '11-01' || md <= '04-15';
}

const maxOf = (xs: (number | null | undefined)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? Math.max(...v) : null; };
const minOf = (xs: (number | null | undefined)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? Math.min(...v) : null; };

export interface Forecasts { [pointId: string]: { elevation: number | null; days: DayForecast[] } }

const dayAt = (f: Forecasts, pointId: string, date: string) => f[pointId]?.days.find(d => d.date === date);

type Texts = { title: string; detail: string };

/** A warning with the Dutch texts in title/detail and the other languages in `tr`. */
function warn(id: string, level: WarningLevel, texts: (T: WeatherTexts, lang: Lang) => Texts, extra: Partial<WeatherWarning>): WeatherWarning {
  const all = inAllLangs(texts);
  return { id, level, title: all.nl.title, detail: all.nl.detail, day: null, stopId: null, moment: null, source: 'open-meteo', url: null, ...extra, tr: all.tr };
}

const labelIn = (p: Pick<RoutePoint, 'label' | 'labelTr'> | undefined, lang: Lang): string | undefined =>
  p ? (lang === 'nl' ? p.label : p.labelTr?.[lang] ?? p.label) : undefined;

/** Summary + flags + warnings of one leg on its travel day. */
export function evaluateLeg(leg: RouteLeg, points: RoutePoint[], f: Forecasts, season?: string): { leg: WeatherLeg; warnings: WeatherWarning[] } {
  const days = leg.pointIds.map(id => dayAt(f, id, leg.date)).filter((d): d is DayForecast => !!d);
  const snow = maxOf(days.map(d => d.snowCm));
  const gust = maxOf(days.map(d => d.gustKmh));
  const flags: WeatherFlag[] = [];
  if (days.some(isSnowDay)) flags.push('sneeuw');
  if (days.some(isSlippery)) flags.push('gladheid');
  if ((gust ?? 0) >= T.gustLetOp) flags.push('storm');

  const out: WeatherWarning[] = [];
  const base = { day: leg.date, moment: leg.moment, stopId: leg.toStopId };
  const snowyPoint = leg.pointIds.find(id => { const d = dayAt(f, id, leg.date); return d && isSnowDay(d); });
  const where = (X: WeatherTexts, lang: Lang) => (snowyPoint
    ? X.where(labelIn(points.find(p => p.id === snowyPoint), lang) ?? X.underway, f[snowyPoint]?.elevation ?? null)
    : '');
  if ((snow ?? 0) >= T.snowLegHeavyCm) {
    out.push(warn(`sneeuw-veel_${leg.moment}`, 'gevaar', (X, l) => ({ title: X.snowHeavy.title, detail: X.snowHeavy.detail(num(snow!, l), where(X, l)) }), base));
  } else if (flags.includes('sneeuw')) {
    out.push(warn(`sneeuw_${leg.moment}`, 'let-op', (X, l) => ({
      title: X.snow.title, detail: X.snow.detail(X.snow.amount(snow ? num(snow, l) : null), where(X, l)),
    }), base));
  }
  if (days.some(isFreezingRain)) {
    out.push(warn(`ijzel_${leg.moment}`, 'gevaar', X => ({ title: X.ice.title, detail: X.ice.detail }), base));
  } else if (flags.includes('gladheid') && !flags.includes('sneeuw')) {
    const min = minOf(days.map(d => d.min));
    out.push(warn(`glad_${leg.moment}`, 'let-op', (X, l) => ({ title: X.slippery.title, detail: X.slippery.detail(min != null ? `${num(min, l)} °C` : null) }), base));
  }
  if ((gust ?? 0) >= T.gustGevaar) {
    out.push(warn(`wind-zwaar_${leg.moment}`, 'gevaar', X => ({ title: X.windHeavy.title, detail: X.windHeavy.detail(Math.round(gust!)) }), base));
  } else if (flags.includes('storm')) {
    out.push(warn(`wind_${leg.moment}`, 'let-op', X => ({ title: X.wind.title, detail: X.wind.detail(Math.round(gust!)) }), base));
  }
  if (leg.countries.includes('AT') && season !== 'zomer' && inAustrianWinterPeriod(leg.date)) {
    const wintry = flags.includes('sneeuw') || flags.includes('gladheid');
    out.push(warn(wintry ? `at-winter-plicht_${leg.moment}` : `at-winter-info_${leg.moment}`, wintry ? 'let-op' : 'info',
      X => ({ title: wintry ? X.atWintry : X.atInfo, detail: X.atDetail }),
      { ...base, source: 'regel', url: 'https://www.oeamtc.at/thema/vorschriften-strafen/winterausruestungspflicht-welche-bestimmungen-gelten-16186948' }));
  }
  return {
    leg: {
      moment: leg.moment, date: leg.date, fromStopId: leg.fromStopId, toStopId: leg.toStopId, label: leg.label,
      ...(leg.labelTr ? { tr: Object.fromEntries(TR_LANGS.map(l => [l, { label: leg.labelTr![l] }])) } : {}),
      pointIds: leg.pointIds, flags,
      min: minOf(days.map(d => d.min)), max: maxOf(days.map(d => d.max)), snowCm: snow, gustKmh: gust,
      code: maxOf(days.map(d => d.code)),
    },
    warnings: out,
  };
}

/** The vehicle equipment the stay advice depends on (no vehicle → generic advice, no awning). */
export type StayEquipment = Partial<Pick<VehicleEquipment, 'awning' | 'heating' | 'battery' | 'insulatedWasteTank'>>;

/** Conditions of one night at a stop (the afternoon and evening before included). */
export interface NightValues { min: number | null; gustKmh: number | null; snowCm: number | null }

/**
 * Night `date` from daily data: the lowest temperature is that of the next morning (the next day's
 * minimum when known, else the day's own); gusts and snow are those of the day itself.
 */
export function nightFromDaily(days: DayForecast[], date: string): NightValues {
  const d = days.find(x => x.date === date);
  const next = days.find(x => x.date === addDays(date, 1));
  return { min: next?.min ?? d?.min ?? null, gustKmh: d?.gustKmh ?? null, snowCm: d?.snowCm ?? null };
}

/** Truma Combi heaters (gas, E and diesel) have the FrostControl drain valve. */
const isTrumaCombi = (h: StayEquipment['heating']) => h === 'combi-gas' || h === 'combi-e' || h === 'combi-diesel';
const sentences = (xs: (string | null | false | undefined)[]) => xs.filter((x): x is string => !!x).join(' ');

/** Wind advice; the awning only when the vehicle has one. */
export const windAdvice = (X: WeatherTexts, gust: number, severe: boolean, e: StayEquipment) => sentences([
  X.stay.gusts(Math.round(gust)),
  e.awning && (severe ? X.stay.awningStorm : X.stay.awning),
  severe ? X.stay.storm : X.stay.wind,
]);

/** Frost advice: heating, Truma FrostControl, waste and fresh water; when severe also gas and battery. */
export const frostAdvice = (X: WeatherTexts, lang: Lang, min: number, severe: boolean, e: StayEquipment) => sentences([
  X.stay.frost(num(min, lang)),
  severe ? X.stay.heatingSevere : X.stay.heating,
  isTrumaCombi(e.heating) && X.stay.frostControl,
  e.insulatedWasteTank ? X.stay.wasteInsulated : X.stay.waste,
  X.stay.freshWater,
  severe && X.stay.gas,
  severe && e.battery && (e.battery === 'lithium' ? X.stay.batteryLithium : X.stay.batteryLead),
]);

export const snowAdvice = (X: WeatherTexts, lang: Lang, cm: number, severe: boolean) =>
  sentences([X.stay.snow(num(cm, lang)), X.stay.snowRoof, severe && X.stay.snowSevere]);

/** Wind, frost and snow warnings for one night at a stop (ids `stop-{wind|vorst|sneeuw}_{point}_{date}`). */
export function stayWarnings(
  point: Pick<RoutePoint, 'id' | 'stopId' | 'label' | 'labelTr'>, date: string, v: NightValues, e: StayEquipment = {},
): WeatherWarning[] {
  const out: WeatherWarning[] = [];
  const name = (l: Lang) => labelIn(point, l)!;
  const base = { day: date, stopId: point.stopId ?? null };
  const level = (severe: boolean): WarningLevel => (severe ? 'gevaar' : 'let-op');
  if (v.gustKmh != null && v.gustKmh >= T.gustStayLetOp) {
    const severe = v.gustKmh >= T.gustStayGevaar;
    out.push(warn(`stop-wind_${point.id}_${date}`, level(severe),
      (X, l) => ({ title: X.stay.windTitle(name(l), severe), detail: windAdvice(X, v.gustKmh!, severe, e) }), base));
  }
  if (v.min != null && v.min <= T.frostStay) {
    const severe = v.min <= T.frostStayGevaar;
    out.push(warn(`stop-vorst_${point.id}_${date}`, level(severe),
      (X, l) => ({ title: X.stay.frostTitle(name(l), severe), detail: frostAdvice(X, l, v.min!, severe, e) }), base));
  }
  if (v.snowCm != null && v.snowCm >= T.snowStayHeavyCm) {
    const severe = v.snowCm >= T.snowStaySevereCm;
    out.push(warn(`stop-sneeuw_${point.id}_${date}`, level(severe),
      (X, l) => ({ title: X.stay.snowTitle(name(l), severe), detail: snowAdvice(X, l, v.snowCm!, severe) }), base));
  }
  return out;
}

/** Hourly values for one night at one stop (replace the daily estimate for that night). */
export interface NightOverride { pointId: string; date: string; values: NightValues }

export interface StayOptions { equipment?: StayEquipment; night?: NightOverride | null }

/** Warnings for staying at a stop: every night from arrival to the night before departure. */
export function evaluateStay(point: RoutePoint, f: Forecasts, travelDates: Set<string>, opts: StayOptions = {}): WeatherWarning[] {
  const days = f[point.id]?.days ?? [];
  const out: WeatherWarning[] = [];
  for (const d of days) {
    if (!point.dates.includes(d.date) || travelDates.has(`${point.stopId}|${d.date}`)) continue;
    const n = opts.night;
    const v = n && n.pointId === point.id && n.date === d.date ? n.values : nightFromDaily(days, d.date);
    out.push(...stayWarnings(point, d.date, v, opts.equipment));
  }
  return out;
}

/** All legs and warnings of a trip. */
export function evaluate(
  route: { points: RoutePoint[]; legs: RouteLeg[] }, f: Forecasts, season?: string, opts: StayOptions = {},
): { legs: WeatherLeg[]; warnings: WeatherWarning[] } {
  const legs: WeatherLeg[] = [];
  const warnings: WeatherWarning[] = [];
  // A stop's departure day belongs to the leg, not to the stay.
  const travel = new Set(route.legs.filter(l => l.fromStopId).map(l => `${l.fromStopId}|${l.date}`));
  for (const l of route.legs) {
    const r = evaluateLeg(l, route.points, f, season);
    legs.push(r.leg);
    warnings.push(...r.warnings);
  }
  for (const p of route.points) if (p.kind === 'stop') warnings.push(...evaluateStay(p, f, travel, opts));
  return { legs, warnings };
}
