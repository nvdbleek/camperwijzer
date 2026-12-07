import { useId, useState, type ReactNode } from 'react';
import { haptic } from '../../ui';
import { useI18n, type Key } from '../../i18n';
import { usePlaceSearch } from './search';
import type { Place, PlaceKind } from './photon';
import './places.css';

const KIND_LABEL: Partial<Record<PlaceKind, Key>> = {
  camping: 'place.kind.camping',
  camperplaats: 'place.kind.camperplaats',
  parking: 'place.kind.parking',
  town: 'place.kind.town',
  address: 'place.kind.address',
};

const STATUS_MSG: Partial<Record<string, Key>> = {
  loading: 'place.loading',
  empty: 'place.empty',
  offline: 'place.offline',
  error: 'place.error',
};

/**
 * Search box with suggestions from OpenStreetMap (Photon). Picking a suggestion calls `onPick` and clears the box.
 * `bias` (a stop's location, never home) and `countries` (ranking only) are optional.
 */
export function PlaceSearch({ label, hint, bias, countries, onPick }: {
  label: string;
  hint?: ReactNode;
  bias?: { lat: number; lng: number } | null;
  countries?: string[];
  onPick(place: Place): void;
}) {
  const { t, lang } = useI18n();
  const id = useId();
  const [text, setText] = useState('');
  const [state, search, reset] = usePlaceSearch();
  const msg = STATUS_MSG[state.status];

  return (
    <div className="place-search">
      <div className="field">
        <label htmlFor={id} className="l">{label}</label>
        <input id={id} type="search" value={text} autoComplete="off" enterKeyHint="search" placeholder={t('place.searchPh')}
          onChange={e => { setText(e.target.value); search(e.target.value, { lang, bias, countries }); }} />
        {hint && <span className="hint">{hint}</span>}
      </div>
      {msg && <p className={`hint place-msg ${state.status === 'loading' ? '' : 'warn'}`} role="status">{t(msg)}</p>}
      {state.results.length > 0 && (
        <ul className="place-results" aria-label={t('place.results')}>
          {state.results.map(p => {
            const kind = KIND_LABEL[p.kind];
            const where = [p.locality, p.country].filter(Boolean).join(', ');
            return (
              <li key={p.id}>
                <button type="button" onClick={() => { haptic(); onPick(p); setText(''); reset(); }}>
                  <span className="n">{p.name}</span>
                  <span className="s">{[kind ? t(kind) : null, where].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {state.status !== 'idle' && (
        <p className="place-attr">
          {t('place.attribution')}{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">{t('place.osm')}</a>
        </p>
      )}
    </div>
  );
}
