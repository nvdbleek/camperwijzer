/** Guide topics in the user's language (overlay applied, ids unchanged). */
import type { Topic } from '../../model/types';
import type { Lang } from '../../i18n/lang';
import { localizedList } from '../overlay';
import { TOPICS } from '../topics';

export function topicsFor(lang: Lang): Topic[] {
  return localizedList(TOPICS, lang, 'topics', t => t.id);
}
export const topicByIdFor = (id: string, lang: Lang) => topicsFor(lang).find(t => t.id === id);
