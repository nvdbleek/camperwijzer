/**
 * Gezin tab: the other groups I am in (e.g. the personal space that stayed behind after joining a family,
 * DESIGN §3.1a). Tapping one makes it the active group.
 */
import { useSession } from '../../../app/session';
import { useDoc } from '../../../lib/hooks';
import { setActiveGroup } from '../../../lib/groupOps';
import { P } from '../../../model/paths';
import { SectionHeader } from '../../../ui';
import { List, Row, errText } from '../kit';

export function OtherSpaces({ onDone }: { onDone(msg: string): void }) {
  const { user, groupIds } = useSession();
  const others = groupIds.slice(1);
  if (!user || !others.length) return null;
  const open = async (g: string, name: string) => {
    try { await setActiveGroup(user.uid, groupIds, g); onDone(`Je bent nu in ${name}`); } catch (e) { onDone(errText(e)); }
  };
  return (<>
    <SectionHeader>Wisselen</SectionHeader>
    <List>{others.map(g => <OtherRow key={g} g={g} onOpen={open} />)}</List>
  </>);
}

function OtherRow({ g, onOpen }: { g: string; onOpen(g: string, name: string): void }) {
  const doc = useDoc<{ name: string }>(P.group(g));
  // A group that no longer exists (or that I can no longer read) is skipped.
  if (doc.loading || !doc.data) return null;
  const name = doc.data.name;
  return <Row icon="swap" title={name} sub="Tik om hierheen te wisselen" onClick={() => onOpen(g, name)} />;
}
