import type { DueInfo } from './helpers';
import { useLang } from '../../i18n';
import { dueChip, dueLabel } from '../../i18n/domain';

const CLS: Record<DueInfo['state'], string> = { onbekend: '', verlopen: 'bad', vandaag: 'bad', binnenkort: 'soon', ok: 'ok' };

/** Status chip of a maintenance item: Te laat / Vandaag / Binnen 30 dagen / Ok. */
export function DueBadge({ info }: { info: DueInfo }) {
  useLang();
  return <span className={`k-badge ${CLS[info.state]}`} title={dueLabel(info)}>{dueChip(info)}</span>;
}
