import type { DueInfo } from './helpers';

const CLS: Record<DueInfo['state'], string> = { onbekend: '', verlopen: 'bad', vandaag: 'bad', binnenkort: 'soon', ok: 'ok' };

export function DueBadge({ info }: { info: DueInfo }) {
  return <span className={`k-badge ${CLS[info.state]}`}>{info.label}</span>;
}
