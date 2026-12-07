/** Welcome screen for visitors that are not signed in: what the app does, Google sign-in, and the public guide. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../ui';
import { useSession } from './session';
import { useT, type Key } from '../i18n';
import { LanguageSelect } from '../i18n/LanguagePicker';
import './landing.css';
import { isNetworkError, isOnline } from '../lib/sync';

const FEATURES: { icon: string; title: Key; text: Key }[] = [
  { icon: 'check', title: 'landing.f1.title', text: 'landing.f1.text' },
  { icon: 'people', title: 'landing.f2.title', text: 'landing.f2.text' },
  { icon: 'snow', title: 'landing.f3.title', text: 'landing.f3.text' },
  { icon: 'globe', title: 'landing.f4.title', text: 'landing.f4.text' },
];

/** Same scene as the Android splash screen: snowy mountains, a road and the camper. */
function Scene() {
  return (
    <svg className="landing-scene" viewBox="0 0 1080 200" aria-hidden="true" preserveAspectRatio="xMidYMax slice">
      {/* Wide scene; narrow screens see the middle (camper), wide screens the whole range. */}
      <path fill="#4F8FBD" d="M-20 160L110 60L240 160ZM490 160L592 40L720 160ZM760 160L880 55L1010 160Z" />
      <path fill="#fff" d="M110 60l15 18-7-4-8 6-8-6-6 4zM592 40l17 20-8-4-9 7-9-7-6 4zM880 55l16 19-7-4-9 6-8-6-6 4z" />
      <path fill="#6BA6CF" d="M170 160L270 90L370 160ZM350 160L452 70L550 160ZM700 160L800 95L900 160Z" />
      <path fill="#fff" d="M270 90l12 11-6-3-6 4-6-4-6 3zM452 70l13 12-6-3-7 5-6-5-7 3zM800 95l11 10-5-3-6 4-6-4-5 3z" />
      <path fill="#3d7fae" d="M610 160l60-56 60 56zM960 160l90-75 90 75zM-60 160l80-60 80 60z" />
      <path fill="#174A6C" d="M0 158h1080v42H0z" />
      <path fill="rgb(255 255 255 / .4)" d="M20 176h26v4h-26zM76 176h26v4h-26zM132 176h26v4h-26zM188 176h26v4h-26zM244 176h26v4h-26zM300 176h26v4h-26zM356 176h26v4h-26zM412 176h26v4h-26zM468 176h26v4h-26zM524 176h26v4h-26zM580 176h26v4h-26zM636 176h26v4h-26zM692 176h26v4h-26zM748 176h26v4h-26zM804 176h26v4h-26zM860 176h26v4h-26zM916 176h26v4h-26zM972 176h26v4h-26zM1028 176h26v4h-26z" />
      <g className="landing-camper" transform="translate(511 120) scale(2.4)">
        <path fill="#fff" fillRule="evenodd" d="M3 4.5H16L20 8.5H21A1 1 0 0 1 22 9.5V14A1 1 0 0 1 21 15H3A1 1 0 0 1 2 14V5.5A1 1 0 0 1 3 4.5ZM4.5 6.5H10V9.5H4.5ZM11.5 6.5H14V13H11.5ZM15.5 6.5L17.5 8.5H15.5Z" />
        <path fill="#fff" d="M4.5 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0ZM14.5 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0Z" />
      </g>
    </svg>
  );
}

/** Google's multicolour "G" (sign-in button branding). */
function GoogleG() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.4 5.7c4.3-4 6.9-9.9 6.9-17.2z" />
      <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.8-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

export function Landing() {
  const s = useSession();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function login() {
    setError('');
    // Google sign-in needs the network: say so instead of a Firebase "network-request-failed".
    if (!isOnline()) { setError(t('offline.signIn')); return; }
    setBusy(true);
    try { await s.login(); }
    catch (e) { setError(isNetworkError(e) ? t('offline.signIn') : (e as Error).message || t('landing.signInFailed')); }
    setBusy(false);
  }
  return (
    <main className="landing">
      <header className="landing-hero">
        <LanguageSelect className="landing-lang" />
        <div className="landing-brand">
          <h1>Camperwijzer</h1>
          <p>{t('landing.tagline')}</p>
        </div>
        <Scene />
      </header>

      <section className="landing-body">
        <button type="button" className="landing-google" onClick={() => void login()} disabled={busy}>
          <GoogleG />{busy ? t('landing.signingIn') : t('landing.signIn')}
        </button>
        {error && <p className="landing-error" role="alert">{error}</p>}
        <p className="landing-invite">
          <Icon name="info" size={18} />
          <span>{t('landing.invite')}</span>
        </p>

        <ul className="landing-features">
          {FEATURES.map(f => (
            <li key={f.title}>
              <span className="landing-ic"><Icon name={f.icon} size={22} /></span>
              <span><b>{t(f.title)}</b><span>{t(f.text)}</span></span>
            </li>
          ))}
        </ul>

        <div className="landing-links">
          <Link to="/gids" className="btn tonal"><Icon name="book" size={18} />{t('landing.guide')}</Link>
          <Link to="/landen" className="btn"><Icon name="globe" size={18} />{t('nav.countries')}</Link>
        </div>
      </section>
    </main>
  );
}
