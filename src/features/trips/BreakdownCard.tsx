/** "Pech onderweg?": calm, always-visible breakdown card while a trip is under way (trip screen and trips list). */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, haptic } from '../../ui';
import type { Vehicle } from '../../model/types';
import { breakdownName, presetOf, telHref } from '../../model/breakdown';

const HOME_COUNTRY: Record<string, string> = { NL: 'In Nederland', BE: 'In België', DE: 'In Duitsland', AT: 'In Oostenrijk' };

export function BreakdownCard({ vehicle, tripName }: {
  vehicle: Vehicle | null;
  /** Shown on the trips list, where the card belongs to one of several trips. */
  tripName?: string;
}) {
  const [copied, setCopied] = useState(false);
  const b = vehicle?.breakdown;
  const phone = b?.phone?.trim();

  async function copy(text: string) {
    haptic();
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* selectable text stays */ }
  }

  return (
    <section className="form-card pech-card" aria-label="Pech onderweg">
      <div className="pech-head">
        <Icon name="tool" size={20} /><b>Pech onderweg?</b>
        {tripName && <span className="muted pech-trip">{tripName}</span>}
      </div>

      {b && phone ? (<>
        <div className="pech-call">
          <a className="btn filled" href={telHref(phone)} onClick={() => haptic(20)} aria-label={`Bel ${breakdownName(b)}: ${phone}`}>
            <Icon name="phone" size={18} />Bel {breakdownName(b)}
          </a>
          <span className="pech-num">{phone}</span>
        </div>
        {b.phoneHome && (
          <p className="pech-line">
            {HOME_COUNTRY[presetOf(b.provider)?.homeCountry ?? ''] ?? 'In eigen land'}: <a href={telHref(b.phoneHome)}>{b.phoneHome}</a>
          </p>
        )}
        {b.membership && (
          <p className="pech-line">
            Lid-/polisnummer: <span className="pech-member">{b.membership}</span>
            <button type="button" className="btn text pech-copy" onClick={() => copy(b.membership!)} aria-label="Lidnummer kopiëren">
              <Icon name="copy" size={16} />{copied ? 'Gekopieerd' : 'Kopieer'}
            </button>
          </p>
        )}
        {b.note && <p className="pech-line muted">{b.note}</p>}
      </>) : (
        <p className="pech-line">
          Nog geen pechhulp ingesteld. <Link to={vehicle ? `/camper/${vehicle.id}` : '/camper'}>Vul je pechhulpdienst in</Link> bij de camper.
        </p>
      )}

      <p className="pech-line muted">Gevaar of gewonden? Bel <a href="tel:112">112</a>, overal in Europa.</p>
    </section>
  );
}
