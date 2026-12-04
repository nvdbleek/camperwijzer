import { useEffect, useState } from 'react';
import { AppBar, Empty, Icon, Note, Page, SectionHeader, haptic } from '../../ui';
import { useSession } from '../../app/session';
import { saveHome, useHome, useIsAdmin } from '../../lib/groupOps';
import { DEFAULT_HOME_RADIUS_M, mapsUrl, parseCoordinates } from './helpers';
import { List, NumberRow, Row, SaveBar, errText, useSnack } from './kit';

interface Draft { lat?: number; lng?: number; radiusM?: number }

export function HomePage() {
  const g = useSession().groupId!;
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
    if (c) { haptic(); setDraft(d => ({ ...d, ...c })); setPasteMsg(`Gevonden: ${c.lat}, ${c.lng}`); }
    else if (/goo\.gl|maps\.app/i.test(v)) setPasteMsg('Een korte link bevat geen coördinaten. Open de link, tik lang op de plek en kopieer de coördinaten.');
    else setPasteMsg('Geen coördinaten gevonden in deze tekst.');
  }

  function here() {
    if (!navigator.geolocation) { show('Locatie is niet beschikbaar op dit toestel.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      p => { setLocating(false); haptic(); setDraft(d => ({ ...d, lat: round(p.coords.latitude), lng: round(p.coords.longitude) })); },
      () => { setLocating(false); show('Locatie ophalen lukte niet.'); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  async function save() {
    if (!valid) { show('Vul geldige coördinaten en een straal tussen 50 en 5000 m in.'); return; }
    setBusy(true);
    try { await saveHome(g, { lat: draft.lat!, lng: draft.lng!, radiusM: draft.radiusM }); show('Thuislocatie opgeslagen'); }
    catch (e) { show(errText(e)); }
    setBusy(false);
  }

  return (<>
    <AppBar title="Thuislocatie" back="/gezin" />
    <Page>
      <p className="muted" style={{ margin: '0 4px 16px', fontSize: 14 }}>
        Thuis gebruikt de app om te merken dat jullie vertrekken of terug zijn (vanaf de Android-app). Alleen de plek en de straal worden bewaard, geen adres.
      </p>
      {home.loading ? <Empty>Laden…</Empty> : (<>
        {admin && (<>
          <div className="field">
            <label htmlFor="h-paste">Plak een Google Maps-link of coördinaten</label>
            <input id="h-paste" value={paste} onChange={e => onPaste(e.target.value)} placeholder="https://www.google.com/maps/@… of 52.1, 5.1" autoComplete="off" />
          </div>
          {pasteMsg && <p className="muted" style={{ fontSize: 13, marginTop: -8 }}>{pasteMsg}</p>}
          <div className="row" style={{ marginBottom: 8 }}>
            <button className="btn tonal" style={{ minHeight: 48 }} disabled={locating} onClick={here}>
              <Icon name="pin" size={18} />{locating ? 'Locatie zoeken…' : 'Mijn huidige locatie'}
            </button>
          </div>
        </>)}
        <SectionHeader>Plek</SectionHeader>
        <List>
          <NumberRow title="Breedtegraad" sub="lat" value={draft.lat} min={-90} max={90} disabled={!admin} onChange={v => setDraft(d => ({ ...d, lat: v }))} />
          <NumberRow title="Lengtegraad" sub="lng" value={draft.lng} min={-180} max={180} disabled={!admin} onChange={v => setDraft(d => ({ ...d, lng: v }))} />
          <NumberRow title="Straal" sub="Hoe ver van huis telt als weg" unit="m" value={draft.radiusM} min={50} max={5000} step={50} disabled={!admin} onChange={v => setDraft(d => ({ ...d, radiusM: v }))} />
          {draft.lat !== undefined && draft.lng !== undefined && (
            <Row icon="map" title="Bekijk op Google Maps" trail="↗" onClick={() => window.open(mapsUrl({ lat: draft.lat!, lng: draft.lng! }), '_blank', 'noopener')} />
          )}
        </List>
        {!admin && <Note>Alleen een beheerder kan de thuislocatie wijzigen.</Note>}
      </>)}
    </Page>
    {admin && <SaveBar dirty={dirty} busy={busy} onSave={save} onReset={() => { setDraft(saved); setPaste(''); setPasteMsg(null); }} msg={valid ? undefined : 'Nog niet compleet'} />}
    {snack}
  </>);
}

function round(n: number): number { return Math.round(n * 1e6) / 1e6; }
