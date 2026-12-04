/** Fictional test data for the engine tests. */
import type { ContentItem, Trip, Vehicle } from '../model/types';

/** Winter ski trip NL → DE (one night) → AT (one week), all fictional. */
export function skiTrip(over: Partial<Trip> = {}): Trip {
  return {
    id: 't1',
    name: 'Skivakantie Voorbeeld',
    vehicleId: 'v1',
    season: 'winter',
    ski: true,
    countries: ['NL', 'DE', 'AT'],
    people: { adults: 2, children: 2 },
    depart: '2030-01-04T07:00',
    returnHome: '2030-01-13T18:00',
    timezone: 'Europe/Amsterdam',
    stops: [
      {
        id: 's1', type: 'tussenstop', name: 'Stellplatz Voorbeeld', place: 'Voorbeelddorf', country: 'DE',
        arrive: '2030-01-04T16:00', depart: '2030-01-05T09:00',
        site: { amps: 6, metered: true },
      },
      {
        id: 's2', type: 'bestemming', name: 'Camping Voorbeeld', place: 'Voorbeeldtal', country: 'AT',
        arrive: '2030-01-05T15:00', depart: '2030-01-12T10:00',
        site: { amps: 16, pitchGas: true, waterAtPitch: false },
      },
    ],
    phase: { kind: 'voorbereiding' },
    assignments: {},
    created: 0,
    createdBy: 'u1',
    ...over,
  };
}

export const vehicle: Vehicle = {
  id: 'v1', name: 'Voorbeeldcamper', make: 'Voorbeeld', model: 'X1', year: 2025, massKg: 3500,
  fuel: 'diesel', gearbox: 'automaat',
  equipment: {
    heating: 'combi-e', heatingElectricW: [900, 1800],
    gasBottles: { count: 2, kg: 11, material: 'staal' },
    duoControl: true, eisEx: true, externalGasInlet: false, fridge: 'absorber', battery: 'agm', solar: false,
    awning: true, dropDownBed: true, tvSat: false, tyres3pmsf: true, snowChains: true,
    electricParkingBrake: false, insulatedWasteTank: false,
  },
  maintenance: [],
};

export const content: ContentItem[] = [
  { key: 'vignet-at', moment: 'vooraf-14', text: 'Vignet AT', profile: 'ouders', when: { countries: ['AT'] } },
  { key: 'vignet-ch', moment: 'vooraf-14', text: 'Vignet CH', profile: 'ouders', when: { countries: ['CH'] } },
  { key: 'eigen-tas', moment: 'inpakken', text: 'Eigen tas', profile: 'iedereen' },
  { key: 'ski-tas', moment: 'inpakken', text: 'Skispullen', profile: 'iedereen', when: { ski: true } },
  { key: 'zomer-luifel', moment: 'inpakken', text: 'Luifelmatten', profile: 'ouders', when: { season: ['zomer'] } },
  { key: 'kinder-spel', moment: 'inpakken', text: 'Spelletjes', profile: 'kinderen', when: { children: true } },
  { key: 'rondje', moment: 'vertrek', text: 'Rondje om de camper', profile: 'chauffeur', urgent: true },
  { key: 'eisex', moment: 'vertrek', text: 'EisEx aan', profile: 'chauffeur', when: { vehicle: { eisEx: [true] } } },
  { key: 'alu-fles', moment: 'vooraf-7', text: 'Alu-flessen', profile: 'ouders', when: { vehicle: { 'gasBottles.material': ['alu'] } } },
  { key: 'e-stoken', moment: 'aankomst-bestemming', text: 'Elektrisch stoken 900 W', profile: 'ouders', when: { vehicle: { heatingElectricW: [900] }, site: { amps: { gt: 10 } } } },
  { key: 'zuinig-stroom', moment: 'aankomst-tussenstop', text: 'Weinig ampère: niet elektrisch stoken', profile: 'ouders', when: { site: { amps: { lt: 10 } } } },
  { key: 'gas-plek', moment: 'aankomst-bestemming', text: 'Gasaansluiting op de plek', profile: 'ouders', when: { site: { pitchGas: { eq: true } } } },
  { key: 'opstelling-kort', moment: 'aankomst-tussenstop', text: 'Korte opstelling', profile: 'chauffeur', when: { stopType: ['tussenstop'] } },
  { key: 'slotontdooier', moment: 'aankomst-bestemming', text: 'Slotontdooier neerleggen', profile: 'ouders', pair: 'slotontdooier-terug', when: { season: ['winter'] } },
  { key: 'slotontdooier-terug', moment: 'vertrek-bestemming', text: 'Slotontdooier terugpakken', profile: 'ouders', pair: 'slotontdooier', when: { season: ['winter'] }, urgent: true },
  { key: 'oprijblokken', moment: 'aankomst-tussenstop', text: 'Oprijblokken', profile: 'chauffeur', pair: 'oprijblokken-terug' },
  { key: 'oprijblokken-terug', moment: 'vertrek-tussenstop', text: 'Oprijblokken terug', profile: 'chauffeur', pair: 'oprijblokken', when: { season: ['zomer'] } },
  { key: 'sneeuw-dak', moment: 'dagelijks', text: 'Sneeuw van het dak', profile: 'chauffeur', when: { season: ['winter'] } },
  { key: 'opruimen', moment: 'vertrek-bestemming', text: 'Opruimen', profile: 'iedereen' },
  { key: 'legen', moment: 'thuis', text: 'Camper legen', profile: 'iedereen' },
];
