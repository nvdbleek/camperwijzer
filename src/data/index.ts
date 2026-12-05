/**
 * Content loader (DESIGN §9). The content workstream fills the JSON files in this folder;
 * everything else imports content ONLY through these modules. Screens import the specific
 * module (./items, ./topics, ./countries) so each JSON file lands only in the chunk that needs it.
 */
export { CONTENT_ITEMS } from './items';
export { TOPICS, topicById } from './topics';
export { COUNTRIES, countryByCode } from './countries';
