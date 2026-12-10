/**
 * "Documenten bij de hand": list, add/edit and view travel documents (adults only, DESIGN §"Documenten").
 * Files are opened from the offline copy when there is one, else fetched with the signed-in SDK; images show
 * inline, PDFs open in a new tab (web) or the Android system viewer (own plugin). Never log document data.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useSession } from '../../app/session';
import { AppBar, Empty, Icon, Note, Page, SectionHeader, Sheet, haptic } from '../../ui';
import { List, Row, SwitchRow, errText, savedMsg, useSnack } from '../group/kit';
import { useT } from '../../i18n';
import { fmtIsoDate } from '../../i18n/format';
import { isNative, openNativeDocument } from '../../native';
import { isNetworkError, isOnline, needsNetwork, settle, OfflineError } from '../../lib/sync';
import { useTrips, useVehicles } from '../trips/data';
import {
  COUNTRY_DOC_TYPES, DOC_LIMITS, DOC_TYPES, VEHICLE_DOC_TYPES, checkFile, docsForTrip, isHttpsUrl, type DocMime, type DocType, type TravelDoc,
} from '../../model/documents';
import { createFileDocument, createNoteDocument, deleteDocument, fetchDocumentBytes, newDocId, updateDocument, type DocDraft } from './data';
import { useDocuments, useOfflineDocs } from './hooks';
import { readOffline, removeOffline, storeOffline } from './offline';
import { ExpiryBadge, OfflineBadge, docSub, fmtBytes, typeLabel } from './parts';
import './documents.css';
import { countryOptions } from '../trips/countries';

function useAdult() {
  const { me } = useSession();
  return !!me && me.role !== 'kind';
}

function AdultsOnly({ title }: { title: string }) {
  const t = useT();
  return <><AppBar title={title} back /><Page><Empty>{t('docs.adultsOnly')}</Empty></Page></>;
}

/* ---------------- list ---------------- */

export function DocumentsScreen() {
  const t = useT();
  const { groupId: g } = useSession();
  const adult = useAdult();
  const [params] = useSearchParams();
  const tripId = params.get('trip');
  const vehicleId = params.get('vehicle');
  const docs = useDocuments(g, adult);
  const trips = useTrips(adult ? g : null).data;
  const vehicles = useVehicles(adult ? g : null).data;
  const offline = useOfflineDocs(g, docs.data, trips, docs.loading || !!docs.error);
  if (!adult) return <AdultsOnly title={t('docs.title')} />;

  const trip = tripId ? trips.find(x => x.id === tripId) : undefined;
  const vehicle = vehicleId ? vehicles.find(x => x.id === vehicleId) : undefined;
  let shown = docs.data;
  if (tripId) shown = trip ? docsForTrip(shown, trip) : shown.filter(d => d.tripId === tripId);
  else if (vehicleId) shown = shown.filter(d => d.vehicleId === vehicleId || (!d.vehicleId && !d.tripId && VEHICLE_DOC_TYPES.includes(d.type)));
  shown = [...shown].sort((a, b) => DOC_TYPES.indexOf(a.type) - DOC_TYPES.indexOf(b.type) || a.title.localeCompare(b.title));
  const filterName = tripId ? trip?.name : vehicleId ? vehicle?.name : undefined;
  const addQuery = tripId ? `?trip=${encodeURIComponent(tripId)}` : vehicleId ? `?vehicle=${encodeURIComponent(vehicleId)}` : '';
  const nameOf = (d: TravelDoc) => (d.tripId ? trips.find(x => x.id === d.tripId)?.name : d.vehicleId ? vehicles.find(x => x.id === d.vehicleId)?.name : undefined);

  return (<>
    <AppBar title={t('docs.title')} back actions={
      <Link to={`/documenten/nieuw${addQuery}`} className="icon-btn" aria-label={t('docs.add')} style={{ color: 'inherit' }}><Icon name="plus" /></Link>
    } />
    <Page>
      <Note>{t('docs.privacy')}</Note>
      {(tripId || vehicleId) && (
        <SectionHeader aside={<Link to="/documenten">{t('docs.all')}</Link>}>
          {filterName ? t(tripId ? 'docs.forTrip' : 'docs.forVehicle', { name: filterName }) : t('docs.title')}
        </SectionHeader>
      )}
      {docs.loading ? <Empty>{t('common.loading')}</Empty>
        : docs.error ? <Empty>{errText({ code: docs.error })}</Empty>
          : shown.length === 0 ? <Empty>{t('docs.empty')}</Empty>
            : (
              <div role="list" aria-label={t('docs.listAria')}>
                <List>
                  {shown.map(d => (
                    <div role="listitem" key={d.id}>
                      <Row icon="doc" to={`/documenten/${d.id}`}
                        title={d.title}
                        sub={[docSub(d), nameOf(d)].filter(Boolean).join(' · ')}
                        trail={<><ExpiryBadge expires={d.expires} /><OfflineBadge on={offline.stored(d)} /><span aria-hidden="true">›</span></>} />
                    </div>
                  ))}
                </List>
              </div>
            )}
      <Link to={`/documenten/nieuw${addQuery}`} className="btn filled" style={{ textDecoration: 'none', marginTop: 8 }}>
        <Icon name="plus" size={18} />{t('docs.add')}
      </Link>
    </Page>
  </>);
}

/* ---------------- add / edit ---------------- */

const emptyDraft = (type: DocType = 'overig'): DocDraft => ({ title: '', type, vehicleId: '', tripId: '', expires: '', country: '', note: '', url: '' });

export function DocumentEditor() {
  const t = useT();
  const nav = useNavigate();
  const { id } = useParams();
  const [params] = useSearchParams();
  const { groupId: g, user } = useSession();
  const adult = useAdult();
  const docs = useDocuments(g, adult);
  const trips = useTrips(adult ? g : null).data;
  const vehicles = useVehicles(adult ? g : null).data;
  const existing = id ? docs.data.find(d => d.id === id) : undefined;
  const [draft, setDraft] = useState<DocDraft | null>(id ? null : {
    ...emptyDraft(), tripId: params.get('trip') ?? '', vehicleId: params.get('vehicle') ?? '',
  });
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [snack, show] = useSnack();
  const photoRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Editing: start from the stored document once it is loaded.
  useEffect(() => {
    if (id && !draft && existing) {
      setDraft({ ...emptyDraft(existing.type), ...Object.fromEntries(Object.entries(existing).filter(([k]) => ['title', 'type', 'vehicleId', 'tripId', 'expires', 'country', 'note', 'url'].includes(k))) } as DocDraft);
    }
  }, [id, draft, existing]);

  const title = id ? t('docs.edit') : t('docs.new');
  if (!adult) return <AdultsOnly title={title} />;
  if (!g || !user) return null;
  if (id && docs.loading) return <><AppBar title={title} back /><Page><Empty>{t('common.loading')}</Empty></Page></>;
  if (id && !existing) return <><AppBar title={title} back /><Page><Empty>{t('docs.notFound')}</Empty></Page></>;
  if (!draft) return null;

  const set = (patch: Partial<DocDraft>) => setDraft({ ...draft, ...patch });

  function pick(f: File | undefined) {
    if (!f) return;
    const why = checkFile(f);
    if (why) { setErr(t(why === 'type' ? 'docs.errType' : why === 'size' ? 'docs.errSize' : 'docs.errEmpty')); setFile(null); return; }
    setErr(null);
    setFile(f);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft || !g || !user) return;
    if (!draft.title.trim()) { setErr(t('docs.errTitle')); return; }
    if (draft.url?.trim() && !isHttpsUrl(draft.url.trim())) { setErr(t('docs.errUrl')); return; }
    setErr(null);
    setBusy(true);
    try {
      if (existing) {
        const r = await settle(updateDocument(g, existing.id, draft, user.uid), e2 => show(errText(e2)));
        show(savedMsg(r, t('docs.saved')));
        nav(`/documenten/${existing.id}`, { replace: true });
      } else {
        const newId = newDocId(g);
        if (file) {
          needsNetwork(t('docs.needsNetwork'));
          await createFileDocument(g, newId, draft, user.uid, file);
        } else {
          await settle(createNoteDocument(g, newId, draft, user.uid), e2 => show(errText(e2)));
        }
        nav(`/documenten/${newId}`, { replace: true });
      }
    } catch (e2) {
      setErr(e2 instanceof OfflineError ? e2.message : isNetworkError(e2) ? t('docs.needsNetwork') : errText(e2));
      setBusy(false);
    }
  }

  return (<>
    <AppBar title={title} back />
    <Page>
      <form onSubmit={submit} className="doc-form" noValidate>
        <div className="field">
          <label htmlFor="doc-title">{t('docs.fieldTitle')}</label>
          <input id="doc-title" value={draft.title} maxLength={DOC_LIMITS.title} onChange={e => set({ title: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="doc-type">{t('docs.fieldType')}</label>
          <select id="doc-type" value={draft.type} onChange={e => set({ type: e.target.value as DocType })}>
            {DOC_TYPES.map(x => <option key={x} value={x}>{typeLabel(x)}</option>)}
          </select>
        </div>
        {draft.type === 'aanrijding' && <p className="muted doc-hint">{t('docs.accidentHint')}</p>}
        {COUNTRY_DOC_TYPES.includes(draft.type) && (
          <div className="field">
            <label htmlFor="doc-country">{t('docs.fieldCountry')}</label>
            <select id="doc-country" value={draft.country ?? ''} onChange={e => set({ country: e.target.value })}>
              <option value="">{t('docs.none')}</option>
              {countryOptions().map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
            <span className="hint">{t('docs.countryHint')}</span>
          </div>
        )}
        <div className="field">
          <label htmlFor="doc-vehicle">{t('docs.fieldVehicle')}</label>
          <select id="doc-vehicle" value={draft.vehicleId ?? ''} onChange={e => set({ vehicleId: e.target.value })}>
            <option value="">{t('docs.none')}</option>
            {vehicles.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="doc-trip">{t('docs.fieldTrip')}</label>
          <select id="doc-trip" value={draft.tripId ?? ''} onChange={e => set({ tripId: e.target.value })}>
            <option value="">{t('docs.none')}</option>
            {trips.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="doc-expires">{t('docs.fieldExpires')}</label>
          <input id="doc-expires" type="date" value={draft.expires ?? ''} onChange={e => set({ expires: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="doc-url">{t('docs.fieldUrl')}</label>
          <input id="doc-url" type="url" inputMode="url" placeholder="https://" value={draft.url ?? ''} maxLength={DOC_LIMITS.url} onChange={e => set({ url: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="doc-note">{t('docs.fieldNote')}</label>
          <textarea id="doc-note" rows={3} value={draft.note ?? ''} maxLength={DOC_LIMITS.note} onChange={e => set({ note: e.target.value })} />
        </div>

        <div className="field">
          <span className="l">{t('docs.file')}</span>
          {existing ? (
            <p className="muted doc-hint">{existing.file ? t('docs.fileFixed') : t('docs.noFile')}</p>
          ) : (<>
            <p className="muted doc-hint">{t('docs.fileHint')}</p>
            {file ? (
              <div className="doc-file">
                <Icon name="doc" size={18} /><span className="grow">{t('docs.fileChosen', { name: file.name, size: fmtBytes(file.size) })}</span>
                <button type="button" className="btn text" onClick={() => setFile(null)}>{t('docs.removeFile')}</button>
              </div>
            ) : (
              <div className="doc-pick">
                <button type="button" className="btn tonal" onClick={() => photoRef.current?.click()}><Icon name="plus" size={18} />{t('docs.takePhoto')}</button>
                <button type="button" className="btn" onClick={() => fileRef.current?.click()}>{t('docs.pickFile')}</button>
              </div>
            )}
            {/* Camera straight away on Android; the second input also offers PDFs from the phone. */}
            <input ref={photoRef} type="file" accept="image/*" capture="environment" hidden aria-label={t('docs.takePhoto')}
              onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
            <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden aria-label={t('docs.pickFile')} data-testid="doc-file"
              onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
          </>)}
        </div>

        {err && <p className="doc-err" role="alert">{err}</p>}
        <div className="doc-actions">
          <button type="button" className="btn" disabled={busy} onClick={() => nav(-1)}>{t('common.cancel')}</button>
          <button type="submit" className="btn filled" disabled={busy}>{busy ? (file ? t('docs.uploading') : t('common.saving')) : t('common.save')}</button>
        </div>
      </form>
    </Page>
    {snack}
  </>);
}

/* ---------------- view ---------------- */

export function DocumentView() {
  const t = useT();
  const nav = useNavigate();
  const { id } = useParams();
  const { groupId: g } = useSession();
  const adult = useAdult();
  const docs = useDocuments(g, adult);
  const trips = useTrips(adult ? g : null).data;
  const vehicles = useVehicles(adult ? g : null).data;
  const offline = useOfflineDocs(g, docs.data, trips, docs.loading || !!docs.error);
  const d = docs.data.find(x => x.id === id);
  const [image, setImage] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [snack, show] = useSnack();
  const linked = useMemo(() => ({
    trip: d?.tripId ? trips.find(x => x.id === d.tripId) : undefined,
    vehicle: d?.vehicleId ? vehicles.find(x => x.id === d.vehicleId) : undefined,
  }), [d, trips, vehicles]);

  useEffect(() => () => { if (image) URL.revokeObjectURL(image); }, [image]);

  if (!adult) return <AdultsOnly title={t('docs.title')} />;
  if (!g) return null;
  if (docs.loading) return <><AppBar title={t('docs.title')} back /><Page><Empty>{t('common.loading')}</Empty></Page></>;
  if (!d) return <><AppBar title={t('docs.title')} back="/documenten" /><Page><Empty>{t('docs.notFound')}</Empty></Page></>;
  const doc = d;
  const file = doc.file;

  async function open() {
    if (!file || !g) return;
    haptic();
    setMsg(null);
    // A new tab must be opened inside the tap (popup blockers); it gets the PDF once loaded.
    const tab = !isNative() && file.type === 'application/pdf' ? window.open('', '_blank') : null;
    setOpening(true);
    try {
      let blob = await readOffline(g, doc.id, file.name);
      if (!blob) {
        needsNetwork(t('docs.needsNetwork'));
        blob = await fetchDocumentBytes(g, doc);
        if (offline.wanted(doc)) { await storeOffline(g, doc.id, file.name, blob); offline.refresh(); }
      }
      if (file.type !== 'application/pdf') {
        setImage(URL.createObjectURL(blob));
      } else if (isNative()) {
        await openNativeDocument(blob, file.type as DocMime);
      } else {
        const url = URL.createObjectURL(blob);
        if (tab) tab.location.href = url;
        else { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.click(); }
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch (e) {
      tab?.close();
      const code = (e as { code?: string })?.code;
      setMsg(e instanceof OfflineError ? e.message : code === 'NO_VIEWER' ? t('docs.noViewer') : isNetworkError(e) ? t('docs.needsNetwork') : t('docs.openFailed'));
    }
    setOpening(false);
  }

  async function remove() {
    if (!g) return;
    setBusy(true);
    try {
      if (file) needsNetwork(t('docs.needsNetwork'));
      await deleteDocument(g, doc);
      await removeOffline(g, doc.id);
      nav('/documenten', { replace: true });
    } catch (e) {
      show(e instanceof OfflineError ? e.message : errText(e));
      setBusy(false);
      setConfirm(false);
    }
  }

  const wanted = offline.wanted(doc);
  const stored = offline.stored(doc);

  return (<>
    <AppBar title={doc.title} back="/documenten" actions={
      <Link to={`/documenten/${doc.id}/bewerken`} className="icon-btn" aria-label={t('docs.edit')} style={{ color: 'inherit' }}><Icon name="edit" /></Link>
    } />
    <Page>
      <div className="doc-head">
        <span className="muted">{typeLabel(doc.type)}</span>
        <ExpiryBadge expires={doc.expires} />
        <OfflineBadge on={stored} />
      </div>
      {doc.expires && <p className="doc-line">{t('docs.validUntil', { date: fmtIsoDate(doc.expires) })}</p>}
      {(linked.trip || linked.vehicle) && (
        <p className="doc-line muted">
          {linked.trip && <Link to={`/trips/${linked.trip.id}`}>{t('docs.forTrip', { name: linked.trip.name })}</Link>}
          {linked.trip && linked.vehicle && ' · '}
          {linked.vehicle && <Link to={`/camper/${linked.vehicle.id}`}>{t('docs.forVehicle', { name: linked.vehicle.name })}</Link>}
        </p>
      )}
      {doc.note && <p className="doc-note">{doc.note}</p>}
      {doc.url && isHttpsUrl(doc.url) && (
        <p className="doc-line"><a href={doc.url} target="_blank" rel="noopener noreferrer"><Icon name="globe" size={16} /> {t('docs.openLink')}</a></p>
      )}

      {file ? (<>
        <button type="button" className="btn filled big doc-open" disabled={opening} onClick={open}>
          <Icon name="doc" size={18} />{opening ? t('docs.opening') : t('docs.open')}
        </button>
        {msg && <p className="doc-err" role="alert">{msg}</p>}
        {image && <img className="doc-image" src={image} alt={t('docs.imageAlt', { title: doc.title })} />}

        <SectionHeader>{t('docs.offline')}</SectionHeader>
        {offline.supported ? (<>
          <List>
            <SwitchRow icon="check" title={t('docs.offline')} checked={wanted}
              sub={!wanted ? t('docs.offlineOff') : stored ? t('docs.offlineStored') : t('docs.offlinePending')}
              onChange={on => {
                offline.setWanted(doc, on);
                if (!on) void removeOffline(g, doc.id).then(offline.refresh);
              }} />
          </List>
          <p className="muted doc-hint">{t('docs.offlineInfo')}</p>
        </>) : <p className="muted doc-hint">{t('docs.offlineUnsupported')}</p>}
      </>) : <p className="muted">{t('docs.noFile')}</p>}

      <div className="doc-actions">
        <button type="button" className="btn danger" onClick={() => setConfirm(true)}>{t('common.delete')}</button>
      </div>
    </Page>

    <Sheet open={confirm} onClose={() => !busy && setConfirm(false)}>
      <h2 className="k-sheet-h">{t('docs.deleteQ')}</h2>
      <p>{t('docs.deleteText')}</p>
      <div className="k-sheet-actions">
        <button className="btn" disabled={busy} onClick={() => setConfirm(false)}>{t('common.cancel')}</button>
        <button className="btn filled" disabled={busy || (!!file && !isOnline())} onClick={remove}>{busy ? t('common.busy') : t('common.delete')}</button>
      </div>
    </Sheet>
    {snack}
  </>);
}
