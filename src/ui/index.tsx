import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import './theme.css';
import './ui.css';
export { Icon } from './Icon';
import { Icon } from './Icon';
import { useT } from '../i18n';

/** Top app bar. `back` shows a back arrow (history back, or to the given path). */
export function AppBar({ title, back, actions }: { title: string; back?: boolean | string; actions?: ReactNode }) {
  const nav = useNavigate();
  const t = useT();
  return (
    <header className="appbar">
      {back && <button className="icon-btn" aria-label={t('common.back')} onClick={() => (typeof back === 'string' ? nav(back) : nav(-1))}><Icon name="back" /></button>}
      <h1>{title}</h1>
      {actions}
    </header>
  );
}

export function Page({ children }: { children: ReactNode }) { return <main className="page">{children}</main>; }

export function SectionHeader({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return <h2 className="section-h"><span>{children}</span>{aside && <small className="muted">{aside}</small>}</h2>;
}

export function Note({ kind = 'warn', children }: { kind?: 'warn' | 'bad'; children: ReactNode }) {
  return <div className={`note ${kind === 'bad' ? 'bad' : ''}`} role="note"><Icon name={kind === 'bad' ? 'shield' : 'alert'} /><div>{children}</div></div>;
}

export function Empty({ children }: { children: ReactNode }) { return <p className="empty">{children}</p>; }

export function Sheet({ open, onClose, children }: { open: boolean; onClose(): void; children: ReactNode }) {
  if (!open) return null;
  return (<><div className="sheet-backdrop" onClick={onClose} /><div className="sheet" role="dialog" aria-modal="true">{children}</div></>);
}

/** Light haptic feedback where supported (Android Chrome; Capacitor Haptics in phase 2). */
export function haptic(ms = 10) { try { navigator.vibrate?.(ms); } catch { /* ignore */ } }
