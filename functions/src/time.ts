/** Small timezone helpers on Intl (no dependencies). */

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string, kind: 'hm' | 'date'): Intl.DateTimeFormat {
  const key = `${tz}|${kind}`;
  let f = fmtCache.get(key);
  if (!f) {
    f = kind === 'hm'
      ? new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      : new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    fmtCache.set(key, f);
  }
  return f;
}

/** Minutes since local midnight in `tz`. */
export function localMinutes(ms: number, tz: string): number {
  const parts = fmt(tz, 'hm').formatToParts(new Date(ms));
  const h = Number(parts.find(p => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find(p => p.type === 'minute')?.value ?? 0);
  return (h % 24) * 60 + m;
}

/** Local calendar date "YYYY-MM-DD" in `tz`. */
export function localDate(ms: number, tz: string): string {
  return fmt(tz, 'date').format(new Date(ms));
}

/** "22:00" → 1320. */
export function parseHm(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** One calendar day before "YYYY-MM-DD". */
export function previousDate(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
