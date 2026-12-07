import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App';
import { detectLang, setLang } from './i18n';

// Start language (saved choice, else device language, else Dutch). A non-Dutch catalog is a small chunk:
// load it before the first render so the app does not flash in Dutch.
const render = () => createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
setLang(detectLang(), { save: false }).finally(render);
