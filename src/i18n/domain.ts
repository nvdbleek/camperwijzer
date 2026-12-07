/**
 * Display texts for shared model data whose Dutch source lives in src/model (also used by the Cloud
 * Functions): default profiles, maintenance items, breakdown presets, shopping categories.
 * Stored values stay as they are; a stored text that is still the Dutch default is shown translated.
 */
import { DEFAULT_PROFILES, type MaintenanceItem, type Profile, type VehicleBreakdown } from '../model/types';
import { MAINTENANCE_DEFAULTS, MAINTENANCE_HINTS, type DueInfo, type TripDue } from '../model/maintenance';
import { breakdownError, presetOf, type BreakdownPreset } from '../model/breakdown';
import { SHOP_CATEGORIES } from '../model/shopping';
import { t, type Key } from './index';

const has = (prefix: string, id: string): Key | null => {
  const k = `${prefix}.${id}` as Key;
  return t(k) === k ? null : k;
};

/* ---------------- profiles ---------------- */

/** Name of a profile: a default profile that still has its Dutch default name is shown in the app language. */
export function profileName(p: Pick<Profile, 'id' | 'name'>): string {
  const d = DEFAULT_PROFILES.find(x => x.id === p.id);
  if (d && (!p.name || p.name === d.name)) return t(`profile.${d.id}` as Key);
  return p.name;
}

/** Profiles with display names (same objects otherwise). */
export function withProfileNames<T extends Pick<Profile, 'id' | 'name'>>(ps: T[]): T[] {
  return ps.map(p => { const name = profileName(p); return name === p.name ? p : { ...p, name }; });
}

/* ---------------- maintenance ---------------- */

/** Label of a maintenance item: a default item with its Dutch default label is shown translated. */
export function maintLabel(item: Pick<MaintenanceItem, 'key' | 'label'>): string {
  const d = MAINTENANCE_DEFAULTS.find(x => x.key === item.key);
  if (d && item.label === d.label) return t(`maint.item.${d.key}` as Key);
  return item.label;
}

export function maintHint(key: string): string | undefined {
  if (!MAINTENANCE_HINTS[key]) return undefined;
  const k = has('maint.hint', key);
  return k ? t(k) : MAINTENANCE_HINTS[key];
}

/** Relative text of a due date ("Verloopt over 12 dagen"). */
export function dueLabel(info: DueInfo): string {
  const d = info.days;
  switch (info.state) {
    case 'onbekend': return t('maint.fillDate');
    case 'verlopen': return d === -1 ? t('maint.expiredYesterday') : t('maint.expiredDays', { count: -(d ?? 0) });
    case 'vandaag': return t('maint.expiresToday');
    default: return d === 1 ? t('maint.expiresTomorrow') : t('maint.expiresIn', { count: d ?? 0 });
  }
}

/** Status chip ("Te laat", "Binnen 30 dagen", …). */
export function dueChip(info: DueInfo): string {
  switch (info.state) {
    case 'onbekend': return t('maint.fillDate');
    case 'verlopen': return t('maint.chip.late');
    case 'vandaag': return t('maint.chip.today');
    case 'binnenkort': return t('maint.chip.soon', { n: 30 });
    default: return t('maint.chip.ok');
  }
}

/** "Gaskeuring verloopt tijdens de reis". */
export function tripDueLabel(x: TripDue): string {
  const label = maintLabel(x.item);
  return x.when === 'verlopen' ? t('maint.tripExpired', { label })
    : x.when === 'voor-vertrek' ? t('maint.tripBeforeDepart', { label }) : t('maint.tripDuring', { label });
}

/* ---------------- breakdown ---------------- */

export function presetLabel(p: BreakdownPreset): string {
  const k = has('pech.preset.label', p.id);
  return k ? t(k) : p.label;
}

export function presetHint(p: BreakdownPreset | undefined): string {
  if (!p?.hint) return '';
  const k = has('pech.preset.hint', p.id);
  return k ? t(k) : p.hint;
}

/** Name to show for the breakdown service (client twin of breakdownName, with translated defaults). */
export function breakdownLabel(b: Pick<VehicleBreakdown, 'provider' | 'name'>): string {
  const p = presetOf(b.provider);
  const name = b.name?.trim();
  if (name && name !== p?.name) return name;
  if (p?.name) {
    const k = has('pech.preset.name', p.id);
    return k ? t(k) : p.name;
  }
  return t('pech.fallbackName');
}

const BREAKDOWN_ERRORS: Record<string, Key> = {
  'Vul het pechhulpnummer in (of kies "geen" bij Pechhulp).': 'pech.err.phone',
  'Pechhulpnummer: alleen cijfers, spaties, + ( ) en -.': 'pech.err.phoneChars',
  'Nummer in het thuisland: alleen cijfers, spaties, + ( ) en -.': 'pech.err.homeChars',
  'Lidmaatschapsnummer: maximaal 40 tekens.': 'pech.err.membership',
  'Notitie bij pechhulp: maximaal 200 tekens.': 'pech.err.note',
  'Naam pechhulp: maximaal 60 tekens.': 'pech.err.name',
};

/** breakdownError in the app language (null when the data can be saved). */
export function breakdownErrorText(b: VehicleBreakdown | undefined): string | null {
  const e = breakdownError(b);
  if (!e) return null;
  const k = BREAKDOWN_ERRORS[e];
  return k ? t(k) : e;
}

/* ---------------- shopping ---------------- */

/** Category heading: suggested categories translated, free categories as typed (capitalised). */
export function shopCategoryLabel(c?: string): string {
  const id = c || 'overig';
  if (SHOP_CATEGORIES.some(x => x.id === id)) return t(`shop.cat.${id}` as Key);
  return id.charAt(0).toUpperCase() + id.slice(1);
}
