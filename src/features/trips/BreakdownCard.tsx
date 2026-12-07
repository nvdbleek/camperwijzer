/** "Pech onderweg?": calm, always-visible breakdown card while a trip is under way (trip screen and trips list). */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, haptic } from '../../ui';
import type { Vehicle } from '../../model/types';
import { presetOf, telHref } from '../../model/breakdown';
import { useT, type Key } from '../../i18n';
import { rich } from '../../i18n/rich';
import { breakdownLabel } from '../../i18n/domain';

const HOME_COUNTRY: Record<string, Key> = { NL: 'pech.inNL', BE: 'pech.inBE', DE: 'pech.inDE', AT: 'pech.inAT' };

export function BreakdownCard({ vehicle, tripName, docs }: {
  vehicle: Vehicle | null;
  /** Shown on the trips list, where the card belongs to one of several trips. */
  tripName?: string;
  /** Link to the breakdown card / insurance documents (adults only: kids can't see documents). */
  docs?: boolean;
}) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const b = vehicle?.breakdown;
  const phone = b?.phone?.trim();

  async function copy(text: string) {
    haptic();
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* selectable text stays */ }
  }

  return (
    <section className="form-card pech-card" aria-label={t('pech.cardAria')}>
      <div className="pech-head">
        <Icon name="tool" size={20} /><b>{t('pech.cardTitle')}</b>
        {tripName && <span className="muted pech-trip">{tripName}</span>}
      </div>

      {b && phone ? (<>
        <div className="pech-call">
          <a className="btn filled" href={telHref(phone)} onClick={() => haptic(20)} aria-label={t('pech.callAria', { name: breakdownLabel(b), phone })}>
            <Icon name="phone" size={18} />{t('pech.call', { name: breakdownLabel(b) })}
          </a>
          <span className="pech-num">{phone}</span>
        </div>
        {b.phoneHome && (
          <p className="pech-line">
            {t(HOME_COUNTRY[presetOf(b.provider)?.homeCountry ?? ''] ?? 'pech.inHome')}: <a href={telHref(b.phoneHome)}>{b.phoneHome}</a>
          </p>
        )}
        {b.membership && (
          <p className="pech-line">
            {t('pech.membership')}: <span className="pech-member">{b.membership}</span>
            <button type="button" className="btn text pech-copy" onClick={() => copy(b.membership!)} aria-label={t('pech.copyAria')}>
              <Icon name="copy" size={16} />{copied ? t('pech.copied') : t('pech.copy')}
            </button>
          </p>
        )}
        {b.note && <p className="pech-line muted">{b.note}</p>}
      </>) : (
        <p className="pech-line">
          {rich(t('pech.none'), { link: c => <Link to={vehicle ? `/camper/${vehicle.id}` : '/camper'}>{c}</Link> })}
        </p>
      )}

      {docs && (
        <p className="pech-line">
          <Link to={vehicle ? `/documenten?vehicle=${encodeURIComponent(vehicle.id)}` : '/documenten'}>
            <Icon name="doc" size={16} /> {t('docs.breakdownLink')}
          </Link>
        </p>
      )}

      <p className="pech-line muted">{rich(t('pech.emergency'), { tel: c => <a href="tel:112">{c}</a> })}</p>
    </section>
  );
}
