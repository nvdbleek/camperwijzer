import { useEffect, useState } from 'react';
import { AppBar, Empty, Icon, Note, Page, SectionHeader, haptic } from '../../ui';
import { useSession } from '../../app/session';
import { saveHome, useHome, useIsAdmin } from '../../lib/groupOps';
import { DEFAULT_HOME_RADIUS_M, mapsUrl, parseCoordinates } from './helpers';
import { List, NumberRow, Row, SaveBar, errText, savedMsg, useSnack } from './kit';
import { useT } from '../../i18n';
import { PlaceSearch } from '../places/PlaceSearch';
import { settle } from '../../lib/sync';

interface Draft { lat?: number; lng?: number; radiusM?: number }

export function HomePage() {
  const g = useSession().groupId!;
  const t = useT();
  const admin = useIsAdmin();
  const home = useHome();
  const [snack, show] = useSnack();
  const [draft, setDraft] = useState<Draft>({});
  const [paste, setPaste] = useState('');
  const [pasteMsg, setPasteMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);

  const saved: Draft = home.data ? { lat: home.data.lat, lng: home.data.lng, radiusM: home.data.radiusM ?? DEFAULT_HOME_RADIUS_M } : { radiusM: DEFAULT_HOME_RADIUS_M };
  useEffect(() => { setDraft(saved); }, [home.data?.lat, home.data?.lng, home.data?.radiusM]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = draft.lat !== saved.lat || draft.lng !== saved.lng || draft.radiusM !== saved.radiusM;
  const valid = draft.lat !== undefined && draft.lng !== undefined && Math.abs(draft.lat) <= 90 && Math.abs(draft.lng) <= 180
    && (draft.radiusM ?? 0) >= 50 && (draft.radiusM ?? 0) <= 5000;

  function onPaste(v: string) {
    setPaste(v);
    if (!v.trim()) { setPasteMsg(null); return; }
    const c = parseCoordinates(v);
    if (c) { haptic(); setDraft(d => ({ ...d, ...c })); setPasteMsg(t('home.found', { lat: c.lat, lng: c.lng })); }
    else if (/goo\.gl|maps\.app/i.test(v)) setPasteMsg(t('home.shortLink'));
    else setPasteMsg(t('home.noCoords'));
  }

  function here() {
    if (!navigator.geolocation) { show(t('home.noGeo')); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      p => { setLocating(false); haptic(); setDraft(d => ({ ...d, lat: round(p.coords.latitude), lng: round(p.coords.longitude) })); },
      () => { setLocating(false); show(t('home.geoFailed')); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  async function save() {
    if (!valid) { show(t('home.invalid')); return; }
    setBusy(true);
    try { show(savedMsg(await settle(saveHome(g, { lat: draft.lat!, lng: draft.lng!, radiusM: draft.radiusM }), e => show(errText(e))), t('home.saved'))); }
    catch (e) { show(errText(e)); }
    setBusy(false);
  }

  return (<>
    <AppBar title={t('meer.home')} back="/gezin" />
    <Page>
      <p className="muted" style={{ margin: '0 4px 16px', fontSize: 14 }}>
        {t('home.intro')}
      </p>
      {home.loading ? <Empty>{t('common.loading')}</Empty> : (<>
        {admin && (<>
          {/* No bias, no ranking: only the typed text leaves the device. Only lat/lng are kept, no address. */}
          <PlaceSearch label={t('place.homeSearch')} hint={t('place.homeHint')}
            onPick={p => { setDraft(d => ({ ...d, lat: p.lat, lng: p.lng })); setPaste(''); setPasteMsg(t('home.found', { lat: p.lat, lng: p.lng })); }} />
          <div className="field">
            <label htmlFor="h-paste">{t('home.paste')}</label>
            <input id="h-paste" value={paste} onChange={e => onPaste(e.target.value)} placeholder={t('home.pastePh')} autoComplete="off" />
          </div>
          {pasteMsg && <p className="muted" style={{ fontSize: 13, marginTop: -8 }}>{pasteMsg}</p>}
          <div className="row" style={{ marginBottom: 8 }}>
            <button className="btn tonal" style={{ minHeight: 48 }} disabled={locating} onClick={here}>
              <Icon name="pin" size={18} />{locating ? t('home.locating') : t('home.here')}
            </button>
          </div>
        </>)}
        <SectionHeader>{t('home.place')}</SectionHeader>
        <List>
          <NumberRow title={t('home.lat')} sub="lat" value={draft.lat} min={-90} max={90} disabled={!admin} onChange={v => setDraft(d => ({ ...d, lat: v }))} />
          <NumberRow title={t('home.lng')} sub="lng" value={draft.lng} min={-180} max={180} disabled={!admin} onChange={v => setDraft(d => ({ ...d, lng: v }))} />
          <NumberRow title={t('home.radius')} sub={t('home.radiusSub')} unit="m" value={draft.radiusM} min={50} max={5000} step={50} disabled={!admin} onChange={v => setDraft(d => ({ ...d, radiusM: v }))} />
          {draft.lat !== undefined && draft.lng !== undefined && (
            <Row icon="map" title={t('home.maps')} trail="↗" onClick={() => window.open(mapsUrl({ lat: draft.lat!, lng: draft.lng! }), '_blank', 'noopener')} />
          )}
        </List>
        {!admin && <Note>{t('home.adminOnly')}</Note>}
      </>)}
    </Page>
    {admin && <SaveBar dirty={dirty} busy={busy} onSave={save} onReset={() => { setDraft(saved); setPaste(''); setPasteMsg(null); }} msg={valid ? undefined : t('home.incomplete')} />}
    {snack}
  </>);
}

function round(n: number): number { return Math.round(n * 1e6) / 1e6; }
