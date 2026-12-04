import type { Source, Video } from '../../model/types';
import { Icon, SectionHeader } from '../../ui';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Content text may contain <b>/<i>; everything else is escaped. */
export function Rich({ text }: { text: string }) {
  const html = esc(text).replace(/&lt;(\/?)(b|i)&gt;/g, '<$1$2>');
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Plain text of a content string, for search. */
export const plain = (s: string) => s.replace(/<\/?(b|i)>/g, '');

const KIND_LABEL: Record<Source['kind'], string> = {
  'oude-app': 'Oude app', extern: 'Extern', correctie: 'Correctie', eigen: 'Eigen', camping: 'Camping',
};

function refLabel(ref: string) {
  try { return new URL(ref).hostname.replace(/^www\./, ''); } catch { return ref; }
}

export function SourceList({ sources }: { sources?: Source[] }) {
  if (!sources?.length) return null;
  return (
    <>
      <SectionHeader>Bronnen</SectionHeader>
      {sources.map((s, i) => {
        const isUrl = !!s.ref && /^https?:\/\//.test(s.ref);
        const body = (
          <>
            <div className="row" style={{ gap: 6 }}>
              <span className="badge">{KIND_LABEL[s.kind]}</span>
              {s.checked && <span className="badge" style={{ background: 'var(--c-primary-container)', color: 'var(--c-on-primary-container)' }}>gecontroleerd</span>}
              {s.kind === 'correctie' && <span className="badge" style={{ background: 'var(--c-warn-bg)' }}>correctie</span>}
            </div>
            {s.ref && <div className="s" style={{ marginTop: 6, overflowWrap: 'anywhere' }}>{refLabel(s.ref)}</div>}
            {s.note && <div className="s" style={{ marginTop: 2 }}>{s.note}</div>}
          </>
        );
        return isUrl
          ? <a key={i} className="card" href={s.ref} target="_blank" rel="noopener noreferrer">{body}</a>
          : <div key={i} className="card" style={{ cursor: 'default' }}>{body}</div>;
      })}
    </>
  );
}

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
