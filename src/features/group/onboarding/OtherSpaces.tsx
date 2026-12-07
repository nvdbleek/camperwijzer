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
import { t as tr, useT } from '../../../i18n';
import { settle } from '../../../lib/sync';

export function OtherSpaces({ onDone }: { onDone(msg: string): void }) {
  const { user, groupIds } = useSession();
  const others = groupIds.slice(1);
  const t = useT();
  if (!user || !others.length) return null;
  const open = async (g: string, name: string) => {
    try { await settle(setActiveGroup(user.uid, groupIds, g), e => onDone(errText(e))); onDone(tr('spaces.now', { name })); } catch (e) { onDone(errText(e)); }
  };
  return (<>
    <SectionHeader>{t('spaces.switch')}</SectionHeader>
    <List>{others.map(g => <OtherRow key={g} g={g} onOpen={open} />)}</List>
  </>);
}

function OtherRow({ g, onOpen }: { g: string; onOpen(g: string, name: string): void }) {
  const t = useT();
  const doc = useDoc<{ name: string }>(P.group(g));
  // A group that no longer exists (or that I can no longer read) is skipped.
  if (doc.loading || !doc.data) return null;
  const name = doc.data.name;
  return <Row icon="swap" title={name} sub={t('spaces.tap')} onClick={() => onOpen(g, name)} />;
}
