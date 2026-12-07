/** Small Material 3–style primitives used only by the trips screens. */
import type { ReactNode } from 'react';
import { Icon } from '../../ui';
import type { Assignee, Profile } from '../../model/types';
import type { PersonLite } from './tripUtils';
import { useT } from '../../i18n';

export function Switch({ label, checked, onChange, hint }: { label: ReactNode; checked: boolean; onChange(v: boolean): void; hint?: ReactNode }) {
  return (
    <label className="switch-row">
      <span>{label}{hint && <div className="hint">{hint}</div>}</span>
      <span className="switch">
        <input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} />
        <span className="track" />
      </span>
    </label>
  );
}

export function Counter({ label, value, min = 0, max = 20, onChange }: { label: string; value: number; min?: number; max?: number; onChange(v: number): void }) {
  const t = useT();
  return (
    <div className="switch-row" role="group" aria-label={label}>
      <span>{label}</span>
      <span className="counter">
        <button type="button" aria-label={t('ui.less', { label })} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>−</button>
        <output aria-live="polite">{value}</output>
        <button type="button" aria-label={t('ui.more', { label })} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>+</button>
      </span>
    </div>
  );
}

/** Ja / Nee / Onbekend for optional booleans (unknown ≠ false for the checklist conditions). */
export function TriState({ label, value, onChange }: { label: string; value: boolean | undefined; onChange(v: boolean | undefined): void }) {
  const t = useT();
  const opts: [string, boolean | undefined][] = [[t('common.unknown'), undefined], [t('common.yes'), true], [t('common.no'), false]];
  return (
    <div className="field">
      <span className="l">{label}</span>
      <div className="chips">
        {opts.map(([l, v]) => (
          <button type="button" key={l} className="chip" aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>
        ))}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return <label className="field"><span className="l">{label}</span>{children}{hint && <span className="hint">{hint}</span>}</label>;
}

export function NumberInput({ value, onChange, step = 'any', ...rest }: { value: number | undefined; onChange(v: number | undefined): void; step?: string; placeholder?: string; min?: number }) {
  return (
    <input type="number" inputMode="decimal" step={step} value={value ?? ''} {...rest}
      onChange={e => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
  );
}

export function Progress({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return <div className={`progress ${total && done === total ? 'ok' : ''}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${pct}%` }} /></div>;
}

export function ProgressPill({ done, total }: { done: number; total: number }) {
  if (!total) return <span className="progress-pill">—</span>;
  return <span className={`progress-pill ${done === total ? 'ok' : ''}`}>{done}/{total}</span>;
}

export function RouteChips({ countries }: { countries: string[] }) {
  const t = useT();
  if (!countries?.length) return null;
  return (
    <span className="route" aria-label={t('ui.route', { route: countries.join(', ') })}>
      {countries.map((c, i) => (
        <span key={`${c}${i}`} className="row" style={{ gap: 4 }}>
          {i > 0 && <span className="arrow">›</span>}<span className="cc">{c}</span>
        </span>
      ))}
    </span>
  );
}

export function AssigneeChip({ a, profiles, members, onClick }: { a: Assignee; profiles: Profile[]; members: PersonLite[]; onClick?(): void }) {
  const t = useT();
  let name: string, color: string, letter: string;
  if (a.type === 'member') {
    name = members.find(m => m.uid === a.uid)?.name ?? t('common.someone');
    color = 'var(--c-secondary)';
    letter = name.slice(0, 1).toUpperCase();
  } else {
    const p = profiles.find(x => x.id === a.id);
    name = p?.name ?? a.id;
    color = p?.color ?? 'var(--c-secondary)';
    letter = '';
  }
  return (
    <button type="button" className="a-chip" onClick={onClick} aria-label={t('ui.assignedTo', { name })}>
      <span className="sw" style={{ background: color }}>{letter || <Icon name="people" size={13} />}</span>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
    </button>
  );
}

export function StickyActions({ children }: { children: ReactNode }) {
  return <><div className="sticky-spacer" /><div className="sticky-actions">{children}</div></>;
}
