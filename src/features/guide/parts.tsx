import type { Video } from '../../model/types';
import { Icon, SectionHeader } from '../../ui';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Content text may contain <b>/<i>; everything else is escaped. */
export function Rich({ text }: { text: string }) {
  const html = esc(text).replace(/&lt;(\/?)(b|i)&gt;/g, '<$1$2>');
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Plain text of a content string, for search. */
export const plain = (s: string) => s.replace(/<\/?(b|i)>/g, '');


const LANG: Record<Video['lang'], string> = { en: 'Engels', nl: 'Nederlands', de: 'Duits' };

export function VideoList({ videos }: { videos?: Video[] }) {
  if (!videos?.length) return null;
  return (
    <>
      <SectionHeader aside="opent YouTube">Video's</SectionHeader>
      {videos.map(v => (
        <a key={v.url} className="card" href={v.url} target="_blank" rel="noopener noreferrer">
          <div className="row" style={{ flexWrap: 'nowrap', gap: 14, alignItems: 'flex-start' }}>
            <span style={{ color: 'var(--c-primary)', flex: 'none' }}><Icon name="play" size={32} /></span>
            <div style={{ minWidth: 0 }}>
              <div className="t">{v.title}</div>
              <div className="s row" style={{ gap: 6, marginTop: 4 }}>
                <span className="badge">{LANG[v.lang]}</span>
                {v.channel && <span>{v.channel}</span>}
              </div>
            </div>
          </div>
        </a>
      ))}
    </>
  );
}
