import type { Topic } from '../model/types';
import topics from './topics.json';

export const TOPICS = topics as Topic[];
export const topicById = (id: string) => TOPICS.find(t => t.id === id);
