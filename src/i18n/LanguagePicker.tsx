/** Language pickers: a compact select (welcome screen) and a list (Meer → Taal). */
import { LANGS, LANG_NAMES, isLang, setLang, useI18n, type Lang } from './index';
import { Icon, haptic } from '../ui';

/** Compact select with the language names in their own language. */
export function LanguageSelect({ className }: { className?: string }) {
  const { lang, t } = useI18n();
  return (
    <label className={className ?? 'lang-select'}>
      <Icon name="globe" size={18} />
      <select aria-label={t('lang.label')} value={lang} onChange={e => { if (isLang(e.target.value)) void setLang(e.target.value); }}>
        {LANGS.map(l => <option key={l} value={l} lang={l}>{LANG_NAMES[l]}</option>)}
      </select>
    </label>
  );
}

/** Radio list of the languages; `onPick` after the switch (e.g. close the sheet). */
export function LanguageList({ onPick }: { onPick?(lang: Lang): void }) {
  const { lang, t } = useI18n();
  return (
    <ul className="sheet-list" aria-label={t('lang.label')}>
      {LANGS.map(l => (
        <li key={l}>
          <button type="button" lang={l} aria-current={l === lang} onClick={() => { haptic(); void setLang(l).then(() => onPick?.(l)); }}>
            {l === lang ? <Icon name="check" /> : <span style={{ width: 24 }} />}{LANG_NAMES[l]}
          </button>
        </li>
      ))}
    </ul>
  );
}
