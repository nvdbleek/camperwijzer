/** Small UI building blocks shared by the group, vehicle and settings features (on top of src/ui). */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, haptic } from '../../ui';
import type { Profile } from '../../model/types';
import { t as tr, useT } from '../../i18n';
import { profileName } from '../../i18n/domain';
import './kit.css';
import { isOnline } from '../../lib/sync';

export function List({ children }: { children: ReactNode }) { return <div className="k-list">{children}</div>; }

interface RowProps { icon?: string; title: ReactNode; sub?: ReactNode; trail?: ReactNode; lead?: ReactNode }

/** A list row that navigates (to), acts (onClick) or is static. */
export function Row({ icon, title, sub, trail, lead, to, onClick, disabled }: RowProps & { to?: string; onClick?(): void; disabled?: boolean }) {
  const inner = (<>
    {lead ?? (icon && <Icon name={icon} />)}
    <span className="k-main"><span className="k-t">{title}</span>{sub && <span className="k-s" style={{ display: 'block' }}>{sub}</span>}</span>
    {trail !== undefined ? <span className="k-trail">{trail}</span> : (to || onClick) && <span className="k-trail" aria-hidden="true">›</span>}
  </>);
  if (to) return <Link className="k-row" to={to} onClick={() => haptic()}>{inner}</Link>;
  if (onClick) return <button type="button" className="k-row" disabled={disabled} onClick={() => { haptic(); onClick(); }}>{inner}</button>;
  return <div className="k-row k-static">{inner}</div>;
}

export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange(v: boolean): void; disabled?: boolean; label: string }) {
  return (
    <span className="k-switch">
      <input type="checkbox" role="switch" aria-label={label} checked={checked} disabled={disabled}
        onChange={e => { haptic(); onChange(e.target.checked); }} />
      <span className="k-track" /><span className="k-thumb" />
    </span>
  );
}

/** Row with a switch; tapping anywhere on the row toggles. */
export function SwitchRow({ icon, title, sub, checked, onChange, disabled }: RowProps & { checked: boolean; onChange(v: boolean): void; disabled?: boolean }) {
  return (
    <label className={`k-row${disabled ? ' k-static' : ''}`}>
      {icon && <Icon name={icon} />}
      <span className="k-main"><span className="k-t">{title}</span>{sub && <span className="k-s" style={{ display: 'block' }}>{sub}</span>}</span>
      <Switch label={typeof title === 'string' ? title : ''} checked={checked} onChange={onChange} disabled={disabled} />
    </label>
  );
}

export function SelectRow<T extends string>({ icon, title, sub, value, options, onChange, disabled }: RowProps & {
  value: T; options: { value: T; label: string }[]; onChange(v: T): void; disabled?: boolean;
}) {
  return (
    <div className="k-row k-static">
      {icon && <Icon name={icon} />}
      <span className="k-main"><span className="k-t">{title}</span>{sub && <span className="k-s" style={{ display: 'block' }}>{sub}</span>}</span>
      <select aria-label={typeof title === 'string' ? title : undefined} value={value} disabled={disabled} onChange={e => onChange(e.target.value as T)}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

/** Number input row; empty input → undefined. */
export function NumberRow({ icon, title, sub, value, onChange, unit, min, max, step, disabled }: RowProps & {
  value: number | undefined; onChange(v: number | undefined): void; unit?: string; min?: number; max?: number; step?: number; disabled?: boolean;
}) {
  return (
    <div className="k-row k-static">
      {icon && <Icon name={icon} />}
      <span className="k-main"><span className="k-t">{title}</span>{sub && <span className="k-s" style={{ display: 'block' }}>{sub}</span>}</span>
      <input type="number" inputMode="decimal" aria-label={typeof title === 'string' ? title : undefined} disabled={disabled}
        value={value ?? ''} min={min} max={max} step={step ?? 'any'}
        onChange={e => { const t = e.target.value.replace(',', '.'); onChange(t === '' ? undefined : Number(t)); }} />
      {unit && <span className="k-unit">{unit}</span>}
    </div>
  );
}

export function TextRow({ icon, title, sub, value, onChange, placeholder, disabled, type = 'text', maxLength }: RowProps & {
  value: string; onChange(v: string): void; placeholder?: string; disabled?: boolean; type?: 'text' | 'tel'; maxLength?: number;
}) {
  return (
    <div className="k-row k-static">
      {icon && <Icon name={icon} />}
      <span className="k-main"><span className="k-t">{title}</span>{sub && <span className="k-s" style={{ display: 'block' }}>{sub}</span>}</span>
      <input type={type} inputMode={type === 'tel' ? 'tel' : undefined} aria-label={typeof title === 'string' ? title : undefined} value={value} placeholder={placeholder}
        maxLength={maxLength} disabled={disabled} onChange={e => onChange(e.target.value)} />
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange(v: T): void; label: string }) {
  return (
    <div className="k-seg" role="group" aria-label={label}>
      {options.map(o => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => { haptic(); onChange(o.value); }}>{o.label}</button>
      ))}
    </div>
  );
}

/** Sticky bar with Annuleren/Opslaan, shown while there are unsaved changes. */
export function SaveBar({ dirty, busy, onSave, onReset, msg }: { dirty: boolean; busy?: boolean; onSave(): void; onReset(): void; msg?: string }) {
  const t = useT();
  if (!dirty) return null;
  return (<>
    <div className="k-pad-savebar" />
    <div className="k-savebar" role="region" aria-label={t('kit.saveChanges')}>
      <span className="k-msg">{msg ?? t('kit.unsaved')}</span>
      <button className="btn" type="button" disabled={busy} onClick={onReset}>{t('common.cancel')}</button>
      <button className="btn filled" type="button" disabled={busy} onClick={() => { haptic(20); onSave(); }}>{busy ? t('common.saving') : t('common.save')}</button>
    </div>
  </>);
}

export function Avatar({ name }: { name: string }) {
  const initials = name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?';
  return <span className="k-avatar" aria-hidden="true">{initials}</span>;
}

export function ProfileChips({ ids, profiles }: { ids: string[]; profiles: Profile[] }) {
  const byId = new Map(profiles.map(p => [p.id, p]));
  const shown = ids.filter(id => id !== 'iedereen');
  if (!shown.length) return null;
  return (
    <span className="k-pchips">
      {shown.map(id => { const p = byId.get(id); return (
        <span key={id} className="k-pchip"><span className="k-dot" style={{ background: p?.color ?? 'var(--c-outline)' }} />{p ? profileName(p) : id}</span>
      ); })}
    </span>
  );
}

/** Snackbar: `[node, show]`. */
export function useSnack(): [ReactNode, (msg: string) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  const t = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(t.current), []);
  const show = useCallback((m: string) => {
    window.clearTimeout(t.current);
    setMsg(m);
    t.current = window.setTimeout(() => setMsg(null), 3500);
  }, []);
  return [msg ? <div className="k-snack" role="status">{msg}</div> : null, show];
}

/**
 * Message after a settle()d save (lib/sync): offline the change is kept on this device and synced later,
 * so say that instead of a plain "Opgeslagen".
 */
export function savedMsg(r: 'synced' | 'queued', ok: string): string {
  return r === 'queued' && !isOnline() ? tr('offline.savedLocal') : ok;
}

/** Firestore error code → message in the app language. */
export function errText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'permission-denied') return tr('err.permission');
  if (code === 'unavailable' || code === 'offline') return tr('err.offline');
  return tr('err.generic');
}
