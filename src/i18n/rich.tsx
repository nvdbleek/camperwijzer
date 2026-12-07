import { Fragment, type ReactNode } from 'react';

export type RichTags = Record<string, (children: ReactNode) => ReactNode>;

const DEFAULT_TAGS: RichTags = {
  b: c => <b>{c}</b>,
  i: c => <i>{c}</i>,
};

interface Node { tag: string | null; children: ReactNode[] }

/**
 * Renders a translated message with simple markup: `<b>…</b>`, `<i>…</i>`, `<br/>` and any tag given in
 * `tags` (e.g. `<link>…</link>` → a router Link), plus `{name}` placeholders filled with React nodes.
 * Unknown tags stay as text. Placeholders are filled after the markup is parsed, so a name that contains
 * "<b>" is shown as typed.
 */
export function rich(text: string, tags: RichTags = {}, params: Record<string, ReactNode> = {}): ReactNode {
  const all = { ...DEFAULT_TAGS, ...tags };
  const root: Node = { tag: null, children: [] };
  const stack: Node[] = [root];
  const top = () => stack[stack.length - 1]!;
  let n = 0;
  const push = (x: ReactNode) => { top().children.push(<Fragment key={n++}>{x}</Fragment>); };
  const re = /<(\/?)([a-zA-Z]\w*)\s*(\/?)>|\{(\w+)\}/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) push(text.slice(last, m.index));
    last = re.lastIndex;
    const [whole, close, tag, selfClose, param] = m;
    if (param !== undefined) { push(param in params ? params[param] : whole); continue; }
    if (tag === 'br') { push(<br />); continue; }
    if (!all[tag!]) { push(whole); continue; }
    if (selfClose) { push(all[tag!]!(null)); continue; }
    if (!close) { stack.push({ tag: tag!, children: [] }); continue; }
    // Closing tag: close up to the matching open tag (ignore a stray one).
    if (!stack.some(s => s.tag === tag)) { push(whole); continue; }
    while (stack.length > 1) {
      const node = stack.pop()!;
      const el = node.tag && all[node.tag] ? all[node.tag]!(node.children) : node.children;
      push(el);
      if (node.tag === tag) break;
    }
  }
  if (last < text.length) push(text.slice(last));
  while (stack.length > 1) { const node = stack.pop()!; push(node.children); }
  return root.children;
}
