/**
 * Catalogue of predefined vehicles ("Kies je camper"). Loaded lazily by the picker, so it stays out of the
 * start-up bundle.
 *
 * Rules for entries (see also catalogue.test.ts):
 * - Only values stated in the cited manufacturer sources for the STANDARD version of that model year.
 *   Options, packages and "ab"-prices are not used. Unknown values stay out (the app default applies).
 * - Masses: `massKg` = technically permissible maximum laden mass, `emptyKg` = mass in running order
 *   (type-approval nominal value, ±5 %).
 * - `seats` = permitted seats while driving incl. driver, `berths` = standard berths (without optional beds).
 * - `freshWaterL` = total fresh water tank, `wasteWaterL` = waste water tank.
 * - Every entry names its model year and source(s). Checked December 2026.
 */
import type { VehicleTemplate } from './helpers';

// ---- Sources (official manufacturer price lists with technical data) ----
/** Carado price list Germany, "Stand 08/2026, gültig ab 01.08.2026" (model year 2027). */
const CARADO_2027 = 'https://carado.com/carado/0-website-relaunch/seiten/service/downloads/preisliste/carado-preisliste-de.pdf';
/** Sunlight price lists (international), version 08/2026, valid from 01.08.2026 (model year 2027). */
const SUNLIGHT_INFO = 'https://www.sunlight.de/en-int/info-material/';
const SUNLIGHT_RM_2027 = 'https://www.dropbox.com/scl/fi/k9j0bn00bzbmhyx0kbm4v/reisemobile-mj27-intl.pdf';
const SUNLIGHT_CV_2027 = 'https://www.dropbox.com/scl/fi/y1wqfa8gdkj52eqxd8bxo/camper-vans-mj27-intl.pdf';
/** Dethleffs price list Just Camp Teilintegriert 01/2026 (model year 2026). */
const DETHLEFFS_JUST_CAMP_2026 = 'https://www.dethleffs.de/dethleffs/01_DE/02_pdfs/00_mj26/02_wohnmobile/preisliste/de-pl-just-camp-2026.pdf';
/** Hymer price lists 2027, valid from 01.07.2026 (Stand 01.09.2026). */
const HYMER_RM_2027 = 'https://www.hymer.com/hymer/drucksachen/preislisten/motorhomes/de_de_hymer_motorhomes_preisliste.pdf';
const HYMER_CV_2027 = 'https://www.hymer.com/hymer/drucksachen/preislisten/campervans/int_de_en_hymer_campervans_preisliste.pdf';
/** Etrusco price list 2027 (Alkoven, Integrierte, Teilintegrierte, Vans). */
const ETRUSCO_2027 = 'https://www.etrusco.com/etrusco/pricelist/de/etrusco_pim_pricelist_2027_atvi_d.pdf';
/** Knaus price list model year 2027-1, motorhomes (linked from knaus.com/en/catalogs-downloads). */
const KNAUS_DOWNLOADS = 'https://www.knaus.com/en/catalogs-downloads';
const KNAUS_RM_2027 = 'https://konfigurator.knaustabbert.de/rest/1/downloadPriceList/eNrbn5iU6u3nGBqcmJzk4pqYk-Tql5gryf46MTspyPc_AKyZC4A2a91cd15';
/** Weinsberg price lists model year 2027-1. */
const WEINSBERG_RM_2027 = 'https://weinsberg.com/fileadmin/media/mj2026-2027/global/service/kataloge-preislisten/preislisten/wohnmobile/Preisliste_Modelljahr_2027-1_RM_DE-DE__05-08_13-30-59_.pdf';
const WEINSBERG_CV_2027 = 'https://weinsberg.com/fileadmin/media/mj2026-2027/global/service/kataloge-preislisten/preislisten/camper-van/Preisliste_Modelljahr_2027-1_CAVA_DE-DE__05-08_13-30-59_.pdf';
/** Hobby Reisemobile 2027, technische Daten, Ausstattung und Preise (Stand 17.08.2026). */
const HOBBY_RM_2027 = 'https://www.hobby-caravan.de/fileadmin/user_upload/Service/Kataloge/2027/Hobby_Preisliste_RM_2027_DE.pdf';
/** Adria model page, season 2026/27. */
const ADRIA_TWIN_640SLB = 'https://www.adria-mobil.com/vans/twin/100583-2627-vnac-t4100a041-03';

// ---- Shared standard equipment per range ----
const CARADO_BASE = {
  chassis: 'Fiat Ducato', engine: '2.2 diesel, 140 pk', fuel: 'diesel', gearbox: 'handmatig', gears: 6, massKg: 3500,
} as const;
const AGM_95 = 'AGM 95 Ah';

export const VEHICLE_CATALOGUE: VehicleTemplate[] = [
  // ---------------- Carado (model year 2027) ----------------
  {
    id: 'carado-i338', make: 'Carado', model: 'I338', bodyType: 'integraal', modelYear: 2027, sources: [CARADO_2027],
    specs: { ...CARADO_BASE, emptyKg: 2899, lengthM: 6.99, widthM: 2.32, heightM: 2.9, seats: 4, berths: 4, freshWaterL: 122, wasteWaterL: 92 },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, battery: 'agm', dropDownBed: true },
    heatingLabel: 'Truma Combi 6 (gas)', fridgeLabel: '78 l (vriesvak 11 l)', batteryLabel: AGM_95,
  },
  {
    id: 'carado-i447', make: 'Carado', model: 'I447', bodyType: 'integraal', modelYear: 2027, sources: [CARADO_2027],
    specs: { ...CARADO_BASE, emptyKg: 2976, lengthM: 7.43, widthM: 2.32, heightM: 2.9, seats: 4, berths: 4, freshWaterL: 122, wasteWaterL: 92 },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, battery: 'agm', dropDownBed: true },
    heatingLabel: 'Truma Combi 6 (gas)', fridgeLabel: '78 l (vriesvak 11 l)', batteryLabel: AGM_95,
  },
  {
    id: 'carado-t135', make: 'Carado', model: 'T135', bodyType: 'halfintegraal', modelYear: 2027, sources: [CARADO_2027],
    specs: { ...CARADO_BASE, emptyKg: 2717, lengthM: 5.96, widthM: 2.32, heightM: 2.9, seats: 4, berths: 2, freshWaterL: 122, wasteWaterL: 92 },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, battery: 'agm' },
    heatingLabel: 'Truma Combi 4 (gas)', fridgeLabel: '78 l (vriesvak 11 l)', batteryLabel: AGM_95,
  },
  {
    id: 'carado-t328', make: 'Carado', model: 'T328', bodyType: 'halfintegraal', modelYear: 2027, sources: [CARADO_2027],
    specs: { ...CARADO_BASE, emptyKg: 2811, lengthM: 6.98, widthM: 2.32, heightM: 2.9, seats: 4, berths: 2, freshWaterL: 122, wasteWaterL: 92 },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, battery: 'agm' },
    heatingLabel: 'Truma Combi 6 (gas)', fridgeLabel: '137 l (vriesvak 15 l)', batteryLabel: AGM_95,
  },
  {
    id: 'carado-t338-ed27', make: 'Carado', model: 'T338 Edition27', bodyType: 'halfintegraal', modelYear: 2027, sources: [CARADO_2027],
    specs: {
      chassis: 'Ford Transit', engine: '2.0 diesel, 130 pk', fuel: 'diesel', gearbox: 'handmatig', gears: 6, massKg: 3500,
      emptyKg: 2906, lengthM: 6.99, widthM: 2.32, heightM: 2.93, seats: 4, berths: 2, freshWaterL: 122, wasteWaterL: 92,
    },
    equipment: {
      heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, battery: 'lithium', awning: true, insulatedWasteTank: true, electricParkingBrake: true,
    },
    heatingLabel: 'Truma Combi 6 (gas)', fridgeLabel: '156 l (vriesvak 29 l)', batteryLabel: 'Lithium 104 Ah',
    note: 'In modeljaar 2027 is de T338 er alleen als Edition27 op Ford Transit; de T-modellen op Fiat Ducato zijn T135, T328, T447 en T448.',
  },
  {
    id: 'carado-t447', make: 'Carado', model: 'T447', bodyType: 'halfintegraal', modelYear: 2027, sources: [CARADO_2027],
    specs: { ...CARADO_BASE, emptyKg: 2911, lengthM: 7.41, widthM: 2.32, heightM: 2.9, seats: 4, berths: 2, freshWaterL: 122, wasteWaterL: 92 },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, battery: 'agm' },
    heatingLabel: 'Truma Combi 6 (gas)', fridgeLabel: '78 l (vriesvak 11 l)', batteryLabel: AGM_95,
  },
  {
    id: 'carado-t448', make: 'Carado', model: 'T448', bodyType: 'halfintegraal', modelYear: 2027, sources: [CARADO_2027],
    specs: { ...CARADO_BASE, emptyKg: 2869, lengthM: 7.31, widthM: 2.32, heightM: 2.9, seats: 4, berths: 2, freshWaterL: 122, wasteWaterL: 92 },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, battery: 'agm' },
    heatingLabel: 'Truma Combi 6 (gas)', fridgeLabel: '78 l (vriesvak 11 l)', batteryLabel: AGM_95,
  },
  {
    id: 'carado-v132', make: 'Carado', model: 'V132', bodyType: 'buscamper', modelYear: 2027, sources: [CARADO_2027],
    specs: { ...CARADO_BASE, emptyKg: 2593, lengthM: 5.96, widthM: 2.14, heightM: 2.71, seats: 4, berths: 2, freshWaterL: 116, wasteWaterL: 92 },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, battery: 'agm' },
    heatingLabel: 'Truma Combi 4 (gas)', fridgeLabel: '78 l (vriesvak 11 l)', batteryLabel: AGM_95,
  },
  {
    id: 'carado-v337', make: 'Carado', model: 'V337', bodyType: 'buscamper', modelYear: 2027, sources: [CARADO_2027],
    specs: { ...CARADO_BASE, emptyKg: 2648, lengthM: 6.66, widthM: 2.14, heightM: 2.71, seats: 4, berths: 2, freshWaterL: 116, wasteWaterL: 92 },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, battery: 'agm' },
    heatingLabel: 'Truma Combi 4 (gas)', fridgeLabel: '78 l (vriesvak 11 l)', batteryLabel: AGM_95,
  },
  {
    id: 'carado-v347', make: 'Carado', model: 'V347', bodyType: 'buscamper', modelYear: 2027, sources: [CARADO_2027],
    specs: { ...CARADO_BASE, emptyKg: 2733, lengthM: 6.98, widthM: 2.14, heightM: 2.71, seats: 4, berths: 2, freshWaterL: 116, wasteWaterL: 92 },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, battery: 'agm' },
    heatingLabel: 'Truma Combi 4 (gas)', fridgeLabel: '137 l (vriesvak 15 l)', batteryLabel: AGM_95,
  },
  {
    id: 'carado-a464', make: 'Carado', model: 'A464', bodyType: 'alkoof', modelYear: 2027, sources: [CARADO_2027],
    specs: {
      ...CARADO_BASE, chassis: 'Citroën Jumper',
      emptyKg: 3010, lengthM: 7.26, widthM: 2.32, heightM: 3.14, seats: 5, berths: 6, freshWaterL: 122, wasteWaterL: 92,
    },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, battery: 'agm' },
    heatingLabel: 'Truma Combi 6 (gas)', fridgeLabel: '156 l (vriesvak 29 l)', batteryLabel: AGM_95,
  },

  // ---------------- Sunlight (model year 2027) ----------------
  {
    id: 'sunlight-t68', make: 'Sunlight', model: 'T 68', bodyType: 'halfintegraal', modelYear: 2027, sources: [SUNLIGHT_RM_2027, SUNLIGHT_INFO],
    specs: {
      chassis: 'Citroën Jumper', engine: '2.2 diesel, 140 pk', fuel: 'diesel', gearbox: 'handmatig', gears: 6, massKg: 3500,
      emptyKg: 2911, lengthM: 7.41, widthM: 2.32, heightM: 2.9, seats: 4, berths: 2, freshWaterL: 122, wasteWaterL: 92,
    },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, battery: 'agm' },
    heatingLabel: 'Truma Combi 6 (gas)', fridgeLabel: '78 l (vriesvak 11 l)', batteryLabel: AGM_95,
  },
  {
    id: 'sunlight-i68', make: 'Sunlight', model: 'I 68', bodyType: 'integraal', modelYear: 2027, sources: [SUNLIGHT_RM_2027, SUNLIGHT_INFO],
    specs: {
      chassis: 'Fiat Ducato', engine: '2.2 diesel, 140 pk', fuel: 'diesel', gearbox: 'handmatig', gears: 6, massKg: 3500,
      emptyKg: 3028, lengthM: 7.43, widthM: 2.32, heightM: 2.93, seats: 4, berths: 4, freshWaterL: 122, wasteWaterL: 92,
    },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, battery: 'agm', dropDownBed: true },
    heatingLabel: 'Truma Combi 6 (gas)', fridgeLabel: '156 l (vriesvak 29 l)', batteryLabel: AGM_95,
  },
  {
    id: 'sunlight-cliff-600', make: 'Sunlight', model: 'CLIFF 600 Adventure', bodyType: 'buscamper', modelYear: 2027, sources: [SUNLIGHT_CV_2027, SUNLIGHT_INFO],
    specs: {
      chassis: 'Fiat Ducato', engine: '2.2 diesel, 140 pk', fuel: 'diesel', gearbox: 'handmatig', gears: 6, massKg: 3500,
      emptyKg: 2825, lengthM: 5.99, widthM: 2.05, heightM: 2.61, seats: 4, berths: 2, freshWaterL: 100, wasteWaterL: 90,
    },
    equipment: { heating: 'combi-gas', fridge: 'compressor' },
    heatingLabel: 'Truma Combi 4 (gas)', fridgeLabel: 'Compressor, 84 l',
  },

  // ---------------- Dethleffs (model year 2026) ----------------
  {
    id: 'dethleffs-just-camp-t7052eb', make: 'Dethleffs', model: 'Just Camp T 7052 EB', bodyType: 'halfintegraal', modelYear: 2026,
    sources: [DETHLEFFS_JUST_CAMP_2026],
    specs: {
      chassis: 'Fiat Ducato', engine: '2.2 diesel, 140 pk', fuel: 'diesel', gearbox: 'handmatig', gears: 6, massKg: 3499,
      emptyKg: 2800, lengthM: 7.4, widthM: 2.33, heightM: 2.94, seats: 4, berths: 2, freshWaterL: 116, wasteWaterL: 90,
    },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, fridge: 'absorber', battery: 'agm' },
    heatingLabel: 'Gas-warmeluchtverwarming 6 kW met boiler', fridgeLabel: 'Absorptie (AES), 137 l', batteryLabel: AGM_95,
  },

  // ---------------- Hymer (model year 2027) ----------------
  {
    id: 'hymer-exsis-t-580', make: 'Hymer', model: 'Exsis-t 580', bodyType: 'halfintegraal', modelYear: 2027, sources: [HYMER_RM_2027],
    specs: {
      chassis: 'Fiat Ducato', engine: '2.2 diesel, 140 pk', fuel: 'diesel', gearbox: 'automaat', gears: 8, massKg: 3500,
      emptyKg: 2984, lengthM: 6.94, widthM: 2.22, heightM: 2.83, seats: 4, berths: 2, freshWaterL: 120, wasteWaterL: 90,
    },
    equipment: {
      heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, battery: 'agm', insulatedWasteTank: true, electricParkingBrake: true,
    },
    heatingLabel: 'Gas-warmeluchtverwarming 6 kW met boiler 10 l', fridgeLabel: '142 l', batteryLabel: AGM_95,
  },
  {
    id: 'hymer-ml-t-580', make: 'Hymer', model: 'ML-T 580', bodyType: 'halfintegraal', modelYear: 2027, sources: [HYMER_RM_2027],
    specs: {
      chassis: 'Mercedes-Benz Sprinter', engine: '417 CDI, 170 pk', fuel: 'diesel', gearbox: 'handmatig', gears: 6,
      massKg: 3500, emptyKg: 2962, lengthM: 6.98, widthM: 2.22, heightM: 2.92, seats: 4, berths: 2, freshWaterL: 120, wasteWaterL: 100,
    },
    equipment: {
      heating: 'combi-diesel', gasBottles: { count: 2, kg: 5 }, fridge: 'compressor', battery: 'lithium', insulatedWasteTank: true,
    },
    heatingLabel: 'Diesel-warmeluchtverwarming 6 kW met boiler 10 l', fridgeLabel: 'Compressor, 133 l (vriesvak 17 l)', batteryLabel: 'Lithium (LFP) 80 Ah',
  },
  {
    id: 'hymer-b-mc-t-580', make: 'Hymer', model: 'B-MC T 580', bodyType: 'halfintegraal', modelYear: 2027, sources: [HYMER_RM_2027],
    specs: {
      chassis: 'Mercedes-Benz Sprinter', engine: '315 CDI, 150 pk', fuel: 'diesel', gearbox: 'automaat', gears: 9, massKg: 3500,
      emptyKg: 2979, lengthM: 6.99, widthM: 2.29, heightM: 2.98, seats: 4, berths: 2, freshWaterL: 180, wasteWaterL: 150,
    },
    equipment: {
      heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, fridge: 'compressor', battery: 'lithium', insulatedWasteTank: true,
      electricParkingBrake: true,
    },
    heatingLabel: 'Gas-warmeluchtverwarming 6 kW met boiler 10 l, plus elektrische bijverwarming', fridgeLabel: 'Compressor, 150 l (vriesvak 17 l)',
    batteryLabel: 'Lithium (LFP) 80 Ah',
  },
  {
    id: 'hymer-redwood-600', make: 'Hymer', model: 'Redwood 600', bodyType: 'buscamper', modelYear: 2027, sources: [HYMER_CV_2027],
    specs: {
      chassis: 'Fiat Ducato', engine: '2.2 diesel, 140 pk', fuel: 'diesel', gearbox: 'handmatig', gears: 6, massKg: 3500,
      emptyKg: 2900, lengthM: 5.99, widthM: 2.08, heightM: 2.6, seats: 4, berths: 2, freshWaterL: 100, wasteWaterL: 90,
    },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, fridge: 'compressor', battery: 'agm' },
    heatingLabel: 'Gas-warmeluchtverwarming 4 kW met boiler 10 l', fridgeLabel: 'Compressor, 90 l', batteryLabel: AGM_95,
  },

  // ---------------- Etrusco (model year 2027) ----------------
  {
    id: 'etrusco-t7400sb', make: 'Etrusco', model: 'T 7400 SB', bodyType: 'halfintegraal', modelYear: 2027, sources: [ETRUSCO_2027],
    specs: {
      chassis: 'Fiat Ducato', engine: '2.2 diesel, 140 pk', fuel: 'diesel', gearbox: 'handmatig', massKg: 3500,
      emptyKg: 2965, lengthM: 7.4, widthM: 2.32, heightM: 2.95, seats: 4, berths: 2, freshWaterL: 110, wasteWaterL: 90,
    },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 } },
    heatingLabel: 'Truma Combi 6 (gas)', fridgeLabel: '137 l (vriesvak 15 l)',
  },

  // ---------------- Knaus (model year 2027) ----------------
  {
    id: 'knaus-van-ti-650meg', make: 'Knaus', model: 'VAN TI 650 MEG', bodyType: 'halfintegraal', modelYear: 2027,
    sources: [KNAUS_RM_2027, KNAUS_DOWNLOADS],
    specs: {
      chassis: 'Fiat Ducato', engine: '120 pk (88 kW)', fuel: 'diesel', gearbox: 'handmatig', gears: 6, massKg: 3500,
      emptyKg: 2865, lengthM: 6.96, widthM: 2.2, heightM: 2.76, seats: 4, berths: 3, freshWaterL: 95, wasteWaterL: 95,
    },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, fridge: 'absorber' },
    heatingLabel: 'Truma Combi 6 (gas)', fridgeLabel: 'Absorptie (AES), 142 l', batteryLabel: '80 Ah',
  },
  {
    id: 'knaus-live-ti-650meg', make: 'Knaus', model: "L!VE TI 650 MEG", bodyType: 'halfintegraal', modelYear: 2027,
    sources: [KNAUS_RM_2027, KNAUS_DOWNLOADS],
    specs: {
      chassis: 'Fiat Ducato', engine: '120 pk (88 kW)', fuel: 'diesel', gearbox: 'handmatig', gears: 6, massKg: 3500,
      emptyKg: 2895, lengthM: 6.94, widthM: 2.32, heightM: 2.79, seats: 4, berths: 2, freshWaterL: 100, wasteWaterL: 95,
    },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, fridge: 'absorber' },
    heatingLabel: 'Truma Combi 6 (gas)', fridgeLabel: 'Absorptie (AES), 142 l', batteryLabel: '80 Ah',
  },

  // ---------------- Weinsberg (model year 2027) ----------------
  {
    id: 'weinsberg-caracompact-600meg', make: 'Weinsberg', model: 'CaraCompact 600 MEG', bodyType: 'halfintegraal', modelYear: 2027,
    sources: [WEINSBERG_RM_2027],
    specs: {
      chassis: 'Fiat Ducato', engine: '120 pk (88 kW)', fuel: 'diesel', gearbox: 'handmatig', gears: 6, massKg: 3500,
      emptyKg: 2773, lengthM: 6.75, widthM: 2.2, heightM: 2.8, seats: 4, berths: 2, freshWaterL: 110, wasteWaterL: 95,
    },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, fridge: 'compressor' },
    heatingLabel: 'Truma Combi 6 (gas)', fridgeLabel: 'Compressor, 153 l', batteryLabel: '95 Ah',
  },
  {
    id: 'weinsberg-carabus-600mq', make: 'Weinsberg', model: 'CaraBus 600 MQ', bodyType: 'buscamper', modelYear: 2027,
    sources: [WEINSBERG_CV_2027],
    specs: {
      chassis: 'Fiat Ducato', engine: '120 pk (88 kW)', fuel: 'diesel', gearbox: 'handmatig', gears: 6, massKg: 3500,
      emptyKg: 2750, lengthM: 5.99, widthM: 2.05, heightM: 2.58, seats: 4, berths: 3, freshWaterL: 102, wasteWaterL: 90,
    },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, fridge: 'compressor' },
    heatingLabel: 'Truma Combi 4 (gas)', fridgeLabel: 'Compressor, 95 l', batteryLabel: '95 Ah',
  },

  // ---------------- Hobby (model year 2027) ----------------
  {
    id: 'hobby-ontour-t-700f', make: 'Hobby', model: 'ONTOUR T 700 F', bodyType: 'halfintegraal', modelYear: 2027, sources: [HOBBY_RM_2027],
    specs: {
      chassis: 'Fiat Ducato', engine: '2.2 diesel, 140 pk', fuel: 'diesel', gearbox: 'handmatig', gears: 6, massKg: 3500,
      emptyKg: 3024, lengthM: 7.01, widthM: 2.4, heightM: 2.84, seats: 4, berths: 2, freshWaterL: 100, wasteWaterL: 96,
    },
    equipment: { heating: 'combi-gas', gasBottles: { count: 2, kg: 11 }, fridge: 'absorber', battery: 'agm', awning: true },
    heatingLabel: 'Truma Combi 6 (gas)', fridgeLabel: 'Absorptie (AES), 133 l', batteryLabel: 'Dual AGM 95 Ah',
  },

  // ---------------- Adria (season 2026/27) ----------------
  {
    id: 'adria-twin-supreme-640slb', make: 'Adria', model: 'Twin Supreme 640 SLB', bodyType: 'buscamper', modelYear: 2027,
    sources: [ADRIA_TWIN_640SLB],
    specs: {
      chassis: 'Fiat Ducato', fuel: 'diesel', massKg: 3500,
      emptyKg: 2920, lengthM: 6.36, widthM: 2.1, heightM: 2.6, seats: 4, berths: 2,
    },
    note: 'Adria-seizoen 2026/27. Alleen basisgegevens: motorkeuze, tanks, verwarming en uitrusting staan niet eenduidig op de modelpagina.',
  },
];
