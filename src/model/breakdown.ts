/**
 * Breakdown assistance ("pechhulp") presets for NL/BE/DE/AT motorhome owners, and helpers for the
 * vehicle's `breakdown` data. Pure (no Firebase): shared by the app, the engine and the Cloud Functions.
 *
 * Every prefilled number was checked on the provider's own website (`sources`, `checked`). A preset
 * without a verified number has no `phone`: the user fills it in from their own card or policy.
 * Membership numbers never belong in this file (the repository is public).
 */
import type { VehicleBreakdown } from './types';

export interface BreakdownPreset {
  id: string; // stored as VehicleBreakdown.provider
  /** Shown in the provider select. */
  label: string;
  /** Stored as VehicleBreakdown.name (what the trip card and the task show). */
  name: string;
  /** Number to call from abroad (international format), verified on `sources`. */
  phone?: string;
  /** Number within the home country, verified on `sources`. */
  phoneHome?: string;
  /** Country where `phoneHome` works. */
  homeCountry?: 'NL' | 'BE' | 'DE' | 'AT';
  /** Official pages the numbers were read from. */
  sources?: string[];
  /** Date the numbers were checked (YYYY-MM-DD). */
  checked?: string;
  /** Dutch hint shown in the editor under the numbers. */
  hint?: string;
}

export const BREAKDOWN_PRESETS: BreakdownPreset[] = [
  {
    id: 'anwb', label: 'ANWB Wegenwacht (Europa)', name: 'ANWB Alarmcentrale',
    phone: '+31 70 314 14 14', phoneHome: '088 269 28 88', homeCountry: 'NL',
    sources: ['https://www.anwb.nl/contact-en-service/telefoonnummers', 'https://www.anwb.nl/alarmcentrale/pech-tijdens-je-reis'],
    checked: '2026-12-06',
    hint: 'Buitenland: ANWB Alarmcentrale (24/7). In Nederland: Wegenwacht.',
  },
  {
    id: 'nkc', label: 'NKC camperverzekering (pechhulp)', name: 'NKC SOS Alarmcentrale',
    phone: '+31 33 467 70 88', homeCountry: 'NL',
    sources: ['https://www.nkc.nl/verzekeringen/schade/'],
    checked: '2026-12-06',
    hint: 'SOS Alarmcentrale, 24/7, in Nederland en in het buitenland. Het nummer staat ook op de groene kaart.',
  },
  {
    id: 'touring', label: 'Touring (BE)', name: 'Touring',
    phone: '+32 2 233 23 45', phoneHome: '078 178 178', homeCountry: 'BE',
    sources: ['https://www.touring.be/nl/node/5920', 'https://www.touring.be/nl/pech'],
    checked: '2026-12-06',
    hint: 'Buitenland: Touring alarmcentrale (24/7). In België: pechverhelping. Hou je nummerplaat bij de hand.',
  },
  {
    id: 'vab', label: 'VAB (BE)', name: 'VAB',
    phone: '+32 3 253 65 65', phoneHome: '078 22 22 22', homeCountry: 'BE',
    sources: ['https://vab.be/nl/over-vab/contact/pechverhelping-en-reisverzekering/'],
    checked: '2026-12-06',
    hint: 'Buitenland: VAB-Alarmcentrale (24/7, alleen voor klanten). In België: pechverhelping.',
  },
  {
    id: 'adac', label: 'ADAC (DE)', name: 'ADAC',
    phone: '+49 89 22 22 22', phoneHome: '089 20 20 40 00', homeCountry: 'DE',
    sources: ['https://www.adac.de/services/pannenhilfe/'],
    checked: '2026-12-06',
    hint: 'Buitenland: ADAC Pannenhilfe Ausland. In Duitsland: Pannenhilfe Inland.',
  },
  {
    id: 'oeamtc', label: 'ÖAMTC (AT)', name: 'ÖAMTC',
    phone: '+43 1 25 120 00', phoneHome: '120', homeCountry: 'AT',
    sources: ['https://www.oeamtc.at/pannenhilfe', 'https://www.oeamtc.at/mitgliedschaft/leistungen/schutzbrief/oeamtc-notrufstationen-im-ausland-18404179'],
    checked: '2026-12-06',
    hint: 'Buitenland: ÖAMTC-Schutzbrief-Nothilfe (24/7). In Oostenrijk: Pannenhilfe 120.',
  },
  {
    id: 'verzekering', label: 'Via mijn autoverzekering', name: 'Pechhulp verzekering',
    hint: 'Vul het alarmnummer van je verzekeraar in. Het staat op je polis of je groene kaart.',
  },
  {
    id: 'anders', label: 'Anders', name: '',
    hint: 'Vul de naam en het nummer van je pechhulpdienst in.',
  },
];

export const presetOf = (id: string | undefined): BreakdownPreset | undefined => BREAKDOWN_PRESETS.find(p => p.id === id);

/** Same pattern as isValidBreakdown() in firestore.rules. */
export const PHONE_RE = /^\+?[0-9 ()-]{3,25}$/;

/** Name to show: the stored name, else the preset's, else "Pechhulp". */
export function breakdownName(b: Pick<VehicleBreakdown, 'provider' | 'name'>): string {
  return b.name?.trim() || presetOf(b.provider)?.name || 'Pechhulp';
}

/** A tel: link for a number as typed ("+31 70 314 14 14" → "tel:+31703141414"). */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

/**
 * Breakdown data after choosing a provider in the editor: name and numbers come from the preset
 * (empty when it has none); membership and note are kept. '' removes the breakdown data.
 */
export function pickProvider(prev: VehicleBreakdown | undefined, id: string): VehicleBreakdown | undefined {
  if (!id) return undefined;
  const p = presetOf(id);
  return {
    ...prev,
    provider: id,
    name: id === 'anders' ? (prev?.provider === 'anders' ? prev.name ?? '' : '') : p?.name ?? '',
    phone: p?.phone ?? '',
    phoneHome: p?.phoneHome ?? '',
  };
}

/** Dutch error for the editor, or null when the data can be saved. */
export function breakdownError(b: VehicleBreakdown | undefined): string | null {
  if (!b) return null;
  if (!b.phone.trim()) return 'Vul het pechhulpnummer in (of kies "geen" bij Pechhulp).';
  if (!PHONE_RE.test(b.phone.trim())) return 'Pechhulpnummer: alleen cijfers, spaties, + ( ) en -.';
  if (b.phoneHome?.trim() && !PHONE_RE.test(b.phoneHome.trim())) return 'Nummer in het thuisland: alleen cijfers, spaties, + ( ) en -.';
  if ((b.membership ?? '').trim().length > 40) return 'Lidmaatschapsnummer: maximaal 40 tekens.';
  if ((b.note ?? '').trim().length > 200) return 'Notitie bij pechhulp: maximaal 200 tekens.';
  if ((b.name ?? '').trim().length > 60) return 'Naam pechhulp: maximaal 60 tekens.';
  return null;
}

/** Trimmed copy without empty optional fields (Firestore rules: hasOnly, lengths); undefined without a provider. */
export function cleanBreakdown(b: VehicleBreakdown | undefined): VehicleBreakdown | undefined {
  if (!b?.provider) return undefined;
  const out: VehicleBreakdown = { provider: b.provider, phone: b.phone.trim() };
  const name = b.name?.trim() || (b.provider === 'anders' ? '' : presetOf(b.provider)?.name ?? '');
  if (name) out.name = name;
  for (const k of ['phoneHome', 'membership', 'note'] as const) {
    const v = b[k]?.trim();
    if (v) out[k] = v;
  }
  return out;
}
