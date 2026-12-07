import { Link } from 'react-router-dom';
import { Icon } from '../../ui';
import { useShopping } from './shoppingData';
import { useT } from '../../i18n';

/** Link from the trip detail to the shared shopping list, with the number of open items. */
export function ShoppingCard({ g, tripId }: { g: string; tripId: string }) {
  const { data } = useShopping(g, tripId);
  const t = useT();
  const open = data.filter(i => !i.done).length;
  const claimed = data.filter(i => !i.done && i.claimedBy).length;
  const sub = open ? `${t('shop.toBuy', { n: open })}${claimed ? ` · ${t('shop.claimed', { n: claimed })}` : ''}`
    : data.length ? t('shop.allBought') : t('shop.cardHint');
  return (
    <Link to={`/trips/${tripId}/boodschappen`} className="card shop-card">
      <Icon name="bag" />
      <span className="grow">
        <div className="t">{t('shop.title')}</div>
        <div className="s">{sub}</div>
      </span>
      {open > 0 && <span className="progress-pill" aria-label={t('shop.openAria', { n: open })}>{open}</span>}
    </Link>
  );
}
