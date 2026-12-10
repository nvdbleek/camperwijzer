/**
 * Writes and file access for travel documents (rules: firestore.rules match /documents/{id}, storage.rules).
 * Order for a document with a file: metadata first (storage.rules checks the upload against it), then the
 * upload; a failed upload removes the metadata again. Reading uses getBytes with the signed-in SDK: no
 * download URLs. Never log titles, notes or bytes.
 */
import { collection, deleteDoc, deleteField, doc, setDoc, updateDoc } from 'firebase/firestore';
import { deleteObject, getBytes, ref, uploadBytes } from 'firebase/storage';
import { db } from '../../lib/firebase';
import { storage } from '../../lib/storage';
import { P } from '../../model/paths';
import { COUNTRY_DOC_TYPES, DOC_MAX_BYTES, docFileFor, docFilePath, type DocType, type TravelDoc, type TravelDocDoc } from '../../model/documents';

export interface DocDraft {
  title: string;
  type: DocType;
  vehicleId?: string;
  tripId?: string;
  expires?: string;
  /** Only for COUNTRY_DOC_TYPES; dropped for other types. */
  country?: string;
  note?: string;
  url?: string;
}

const OPTIONAL = ['vehicleId', 'tripId', 'expires', 'country', 'note', 'url'] as const;

export const newDocId = (g: string) => doc(collection(db, P.documents(g))).id;
const docRef = (g: string, id: string) => doc(db, P.document(g, id));

/** Trimmed draft without empty optional fields. */
export function cleanDraft(d: DocDraft): DocDraft {
  const out: DocDraft = { title: d.title.trim(), type: d.type };
  for (const k of OPTIONAL) {
    const v = d[k]?.trim();
    if (v) out[k] = v;
  }
  if (out.country && !COUNTRY_DOC_TYPES.includes(out.type)) delete out.country;
  return out;
}

/**
 * Note-only document (no file). Returns the Firestore write: offline it is queued, so callers settle() it
 * instead of awaiting the server.
 */
export function createNoteDocument(g: string, id: string, draft: DocDraft, uid: string, now = Date.now()): Promise<void> {
  const data: TravelDocDoc = { ...cleanDraft(draft), createdBy: uid, created: now, by: uid, at: now };
  return setDoc(docRef(g, id), data);
}

/**
 * Document with a file (needs the network): metadata on the server first, then the upload. A failed upload
 * deletes the metadata again so no document points at a missing file.
 */
export async function createFileDocument(g: string, id: string, draft: DocDraft, uid: string, file: Blob, now = Date.now()): Promise<void> {
  const meta = docFileFor(file);
  const data: TravelDocDoc = { ...cleanDraft(draft), file: meta, createdBy: uid, created: now, by: uid, at: now };
  await setDoc(docRef(g, id), data);
  try {
    await uploadBytes(ref(storage(), docFilePath(g, id, meta.name)), file, { contentType: meta.type });
  } catch (e) {
    await deleteDoc(docRef(g, id)).catch(() => undefined);
    throw e;
  }
}

/** Edits the metadata (the file stays; rules keep it immutable). Cleared optional fields are removed. */
export function updateDocument(g: string, id: string, draft: DocDraft, uid: string, now = Date.now()): Promise<void> {
  const c = cleanDraft(draft);
  const patch: Record<string, unknown> = { title: c.title, type: c.type, by: uid, at: now };
  for (const k of OPTIONAL) patch[k] = c[k] ?? deleteField();
  return updateDoc(docRef(g, id), patch);
}

/** Deletes the file (if any, needs the network) and then the metadata. */
export async function deleteDocument(g: string, d: Pick<TravelDoc, 'id' | 'file'>): Promise<void> {
  if (d.file) {
    try {
      await deleteObject(ref(storage(), docFilePath(g, d.id, d.file.name)));
    } catch (e) {
      if ((e as { code?: string })?.code !== 'storage/object-not-found') throw e;
    }
  }
  await deleteDoc(docRef(g, d.id));
}

/** The file of a document from Cloud Storage (authenticated SDK, no URL). */
export async function fetchDocumentBytes(g: string, d: Pick<TravelDoc, 'id' | 'file'>): Promise<Blob> {
  if (!d.file) throw new Error('no file');
  const buf = await getBytes(ref(storage(), docFilePath(g, d.id, d.file.name)), DOC_MAX_BYTES);
  return new Blob([buf], { type: d.file.type });
}
