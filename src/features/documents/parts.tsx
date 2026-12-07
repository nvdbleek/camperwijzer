/** Small shared pieces of the documents feature (light: no Storage SDK). */
import { useLang, type Key } from '../../i18n';
import { t } from '../../i18n';
import { fmtIsoDate } from '../../i18n/format';
import { expiryState, type DocType, type TravelDoc } from '../../model/documents';
import { isoDate } from '../../model/maintenance';

export const typeLabel = (type: DocType): string => t(`docs.type.${type}` as Key);

/** "Verlopen" / "Verloopt binnenkort" chip (nothing for a far or missing date). */
export function ExpiryBadge({ expires, today = isoDate(new Date()) }: { expires?: string; today?: string }) {
  useLang();
  const s = expiryState(expires, today);
  if (s === 'verlopen') return <span className="k-badge bad" title={t('docs.validUntil', { date: fmtIsoDate(expires!) })}>{t('docs.expired')}</span>;
  if (s === 'binnenkort') return <span className="k-badge soon" title={t('docs.validUntil', { date: fmtIsoDate(expires!) })}>{t('docs.expiresSoon')}</span>;
  return null;
}

export function OfflineBadge({ on }: { on: boolean }) {
  useLang();
  return on ? <span className="k-badge ok">{t('docs.offlineBadge')}</span> : null;
}

/** Second line of a document row: type · valid until. */
export function docSub(d: TravelDoc): string {
  return [typeLabel(d.type), d.expires ? t('docs.validUntil', { date: fmtIsoDate(d.expires) }) : ''].filter(Boolean).join(' · ');
}

export function fmtBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} kB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
