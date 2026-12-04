/**
 * Content loader (DESIGN §9). The content workstream fills the JSON files in this folder;
 * everything else imports content ONLY through these functions.
 */
import type { ContentItem, Country, Topic } from '../model/types';
import items from './items.json';
import topics from './topics.json';
import countries from './countries.json';

export const CONTENT_ITEMS = items as ContentItem[];
export const TOPICS = topics as Topic[];
export const COUNTRIES = countries as Country[];

export const topicById = (id: string) => TOPICS.find(t => t.id === id);
export const countryByCode = (code: string) => COUNTRIES.find(c => c.code === code);
