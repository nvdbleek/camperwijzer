import type { DueInfo } from './helpers';

const CLS: Record<DueInfo['state'], string> = { onbekend: '', verlopen: 'bad', vandaag: 'bad', binnenkort: 'soon', ok: 'ok' };

/** Status chip of a maintenance item: Te laat / Vandaag / Binnen 30 dagen / Ok. */
export function DueBadge({ info }: { info: DueInfo }) {
  return <span className={`k-badge ${CLS[info.state]}`} title={info.label}>{info.chip}</span>;
}
