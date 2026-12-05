import { Link } from 'react-router-dom';
import { Icon } from '../../ui';
import { useShopping } from './shoppingData';

/** Link from the trip detail to the shared shopping list, with the number of open items. */
export function ShoppingCard({ g, tripId }: { g: string; tripId: string }) {
  const { data } = useShopping(g, tripId);
  const open = data.filter(i => !i.done).length;
  const claimed = data.filter(i => !i.done && i.claimedBy).length;
  const sub = open ? `${open} nog te kopen${claimed ? ` · ${claimed} opgepakt` : ''}`
    : data.length ? 'Alles gekocht' : 'Wat er nog gekocht of meegenomen moet worden';
  return (
    <Link to={`/trips/${tripId}/boodschappen`} className="card shop-card">
      <Icon name="bag" />
      <span className="grow">
        <div className="t">Boodschappen</div>
        <div className="s">{sub}</div>
      </span>
      {open > 0 && <span className="progress-pill" aria-label={`${open} open`}>{open}</span>}
    </Link>
  );
}
