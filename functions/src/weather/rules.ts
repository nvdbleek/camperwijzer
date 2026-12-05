/**
 * Rule-based weather warnings (DESIGN §7.5). Pure: forecasts in, legs + warnings out.
 * Thresholds are deliberately simple and conservative for a 3.5 t motorhome.
 */
import type { DayForecast, WarningLevel, WeatherFlag, WeatherLeg, WeatherWarning } from '../../../src/model/weather';
import type { RouteLeg, RoutePoint } from './route';

export const T = {
  snowLegCm: 0.5, // any real snowfall on the route
  snowLegHeavyCm: 8,
  snowStayHeavyCm: 15,
  frostSevere: -15,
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
const fmt = (n: number) => (Math.round(n * 10) / 10).toString().replace('.', ',');

export interface Forecasts { [pointId: string]: { elevation: number | null; days: DayForecast[] } }

const dayAt = (f: Forecasts, pointId: string, date: string) => f[pointId]?.days.find(d => d.date === date);

function warn(id: string, level: WarningLevel, title: string, detail: string, extra: Partial<WeatherWarning>): WeatherWarning {
  return { id, level, title, detail, day: null, stopId: null, moment: null, source: 'open-meteo', url: null, ...extra };
}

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
  const where = snowyPoint ? ` (o.a. ${points.find(p => p.id === snowyPoint)?.label ?? 'onderweg'}${f[snowyPoint]?.elevation != null ? `, ± ${Math.round(f[snowyPoint]!.elevation!)} m` : ''})` : '';
  if ((snow ?? 0) >= T.snowLegHeavyCm) {
    out.push(warn(`sneeuw-veel_${leg.moment}`, 'gevaar', 'Veel sneeuw op de route',
      `Tot ${fmt(snow!)} cm verse sneeuw${where}. Kettingen klaarleggen, ruim extra reistijd, overweeg later te vertrekken.`, base));
  } else if (flags.includes('sneeuw')) {
    out.push(warn(`sneeuw_${leg.moment}`, 'let-op', 'Sneeuw op de route',
      `${snow ? `Tot ${fmt(snow)} cm sneeuw` : 'Sneeuwval'}${where}. Winterbanden, kettingen bij de hand, extra reistijd.`, base));
  }
  if (days.some(isFreezingRain)) {
    out.push(warn(`ijzel_${leg.moment}`, 'gevaar', 'IJzel op de route', 'Onderkoelde regen voorspeld: spiegelglad. Stel de rit uit als het kan.', base));
  } else if (flags.includes('gladheid') && !flags.includes('sneeuw')) {
    const min = minOf(days.map(d => d.min));
    out.push(warn(`glad_${leg.moment}`, 'let-op', 'Kans op gladheid', `Neerslag bij ${min != null ? `${fmt(min)} °C` : 'temperaturen rond het vriespunt'}: bevriezende natte wegen mogelijk.`, base));
  }
  if ((gust ?? 0) >= T.gustGevaar) {
    out.push(warn(`wind-zwaar_${leg.moment}`, 'gevaar', 'Zware windstoten', `Windstoten tot ${Math.round(gust!)} km/u: gevaarlijk voor een camper. Rijden afraden op open stukken en bruggen.`, base));
  } else if (flags.includes('storm')) {
    out.push(warn(`wind_${leg.moment}`, 'let-op', 'Harde windstoten', `Windstoten tot ${Math.round(gust!)} km/u: rustig rijden, let op bruggen en open stukken.`, base));
  }
  if (leg.countries.includes('AT') && season !== 'zomer' && inAustrianWinterPeriod(leg.date)) {
    const wintry = flags.includes('sneeuw') || flags.includes('gladheid');
    out.push(warn(wintry ? `at-winter-plicht_${leg.moment}` : `at-winter-info_${leg.moment}`, wintry ? 'let-op' : 'info',
      wintry ? 'Oostenrijk: winterbanden verplicht, kettingen mogelijk' : 'Oostenrijk: situatieve winteruitrustingsplicht',
      'Van 1 november tot 15 april zijn bij sneeuw, sneeuwmodder of ijs winterbanden verplicht (min. 4 mm profiel). '
      + 'Bij het bord "Schneeketten" moeten kettingen op de aandrijfwielen. Live: ÖAMTC en ASFINAG.',
      { ...base, source: 'regel', url: 'https://www.oeamtc.at/thema/vorschriften-strafen/winterausruestungspflicht-welche-bestimmungen-gelten-16186948' }));
  }
  return {
    leg: {
      moment: leg.moment, date: leg.date, fromStopId: leg.fromStopId, toStopId: leg.toStopId, label: leg.label,
      pointIds: leg.pointIds, flags,
      min: minOf(days.map(d => d.min)), max: maxOf(days.map(d => d.max)), snowCm: snow, gustKmh: gust,
      code: maxOf(days.map(d => d.code)),
    },
    warnings: out,
  };
}

/** Warnings for staying at a stop (days that are not the departure day). */
export function evaluateStay(point: RoutePoint, f: Forecasts, travelDates: Set<string>): WeatherWarning[] {
  const out: WeatherWarning[] = [];
  for (const d of f[point.id]?.days ?? []) {
    if (!point.dates.includes(d.date) || travelDates.has(`${point.stopId}|${d.date}`)) continue;
    const base = { day: d.date, stopId: point.stopId ?? null };
    if ((d.snowCm ?? 0) >= T.snowStayHeavyCm) {
      out.push(warn(`stop-sneeuw_${point.id}_${d.date}`, 'let-op', `Veel sneeuw in ${point.label}`,
        `Tot ${fmt(d.snowCm!)} cm: sneeuw op tijd van het dak, schoorsteen en ventilatie vrijhouden.`, base));
    }
    if (d.min != null && d.min <= T.frostSevere) {
      out.push(warn(`stop-vorst_${point.id}_${d.date}`, 'let-op', `Strenge vorst in ${point.label}`,
        `Tot ${fmt(d.min)} °C: verwarming aan houden, waterleidingen en accu in de gaten.`, base));
    }
    if ((d.gustKmh ?? 0) >= T.gustLetOp) {
      out.push(warn(`stop-wind_${point.id}_${d.date}`, 'let-op', `Harde wind in ${point.label}`,
        `Windstoten tot ${Math.round(d.gustKmh!)} km/u: luifel in, losse spullen binnen.`, base));
    }
  }
  return out;
}

/** All legs and warnings of a trip. */
export function evaluate(route: { points: RoutePoint[]; legs: RouteLeg[] }, f: Forecasts, season?: string): { legs: WeatherLeg[]; warnings: WeatherWarning[] } {
  const legs: WeatherLeg[] = [];
  const warnings: WeatherWarning[] = [];
  // A stop's departure day belongs to the leg, not to the stay.
  const travel = new Set(route.legs.filter(l => l.fromStopId).map(l => `${l.fromStopId}|${l.date}`));
  for (const l of route.legs) {
    const r = evaluateLeg(l, route.points, f, season);
    legs.push(r.leg);
    warnings.push(...r.warnings);
  }
  for (const p of route.points) if (p.kind === 'stop') warnings.push(...evaluateStay(p, f, travel));
  return { legs, warnings };
}
