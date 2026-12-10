/**
 * "Documenten bij de hand": Firestore metadata rules (firestore.rules match /documents/{id}), Cloud Storage
 * rules (storage.rules, cross-service firestore.get) and the app's REAL write helpers
 * (src/features/documents/data.ts) against the emulators. Needs the Firestore AND Storage emulator
 * (npm run test:rules). No real documents: a few fake bytes only.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc, type Firestore } from 'firebase/firestore';
import { deleteObject, getBytes, listAll, ref, uploadBytes, type FirebaseStorage } from 'firebase/storage';
import { makeEnv, member } from './setup';

const cur = vi.hoisted(() => ({ db: null as unknown, storage: null as unknown }));
vi.mock('../../src/lib/firebase', () => ({
  get db() { return cur.db; }, app: {}, auth: {}, googleProvider: {},
}));
vi.mock('../../src/lib/storage', () => ({ storage: () => cur.storage }));

import { cleanDraft, createFileDocument, createNoteDocument, deleteDocument, fetchDocumentBytes, newDocId, updateDocument } from '../../src/features/documents/data';

const G = 'docfam';
const OTHER = 'andergezin';
const MB = 1024 * 1024;

let env: RulesTestEnvironment;
const ctx = (uid: string, verified = true) => env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: verified });
const fs = (uid: string) => ctx(uid).firestore() as unknown as Firestore;
const st = (uid: string, verified = true) => ctx(uid, verified).storage() as unknown as FirebaseStorage;
const anonSt = () => env.unauthenticatedContext().storage() as unknown as FirebaseStorage;

const pdf = (size = 64) => { const b = new Uint8Array(size); b.set([0x25, 0x50, 0x44, 0x46]); return b; };
const filePath = (g: string, id: string, name = 'document.pdf') => `groups/${g}/documents/${id}/${name}`;

const meta = (by: string, extra: Record<string, unknown> = {}) => ({
  title: 'Groene kaart', type: 'verzekering', createdBy: by, created: 1, by, at: 1, ...extra,
});
const withFile = (by: string, size = 64, type = 'application/pdf', name = 'document.pdf', extra = {}) =>
  meta(by, { file: { name, type, size }, ...extra });

async function seedDocs() {
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async c => {
    const f = c.firestore() as unknown as Firestore;
    await setDoc(doc(f, `groups/${G}`), { name: 'Gezin', createdBy: 'mama', created: 1, timezone: 'Europe/Amsterdam' });
    await setDoc(doc(f, `groups/${G}/members/mama`), member('mama', 'beheerder'));
    await setDoc(doc(f, `groups/${G}/members/papa`), member('papa', 'lid'));
    await setDoc(doc(f, `groups/${G}/members/kid`), member('kid', 'kind'));
    await setDoc(doc(f, `groups/${OTHER}`), { name: 'Ander', createdBy: 'buur', created: 1, timezone: 'Europe/Amsterdam' });
    await setDoc(doc(f, `groups/${OTHER}/members/buur`), member('buur', 'beheerder'));
    await setDoc(doc(f, `groups/${G}/documents/note`), meta('mama'));
    await setDoc(doc(f, `groups/${G}/documents/pdf`), withFile('mama'));
    await setDoc(doc(f, `groups/${OTHER}/documents/theirs`), withFile('buur'));
    const s = c.storage() as unknown as FirebaseStorage;
    await uploadBytes(ref(s, filePath(G, 'pdf')), pdf(), { contentType: 'application/pdf' });
    await uploadBytes(ref(s, filePath(OTHER, 'theirs')), pdf(), { contentType: 'application/pdf' });
  });
}

beforeAll(async () => { env = await makeEnv({ storage: true }); });
afterAll(async () => { await env?.cleanup(); });

describe('Firestore: documents metadata', () => {
  beforeEach(seedDocs);
  const path = (id: string, g = G) => `groups/${g}/documents/${id}`;

  it('adult members read; kids, outsiders and unverified users do not', async () => {
    await assertSucceeds(getDoc(doc(fs('papa'), path('note'))));
    await assertSucceeds(getDocs(collection(fs('mama'), `groups/${G}/documents`)));
    await assertFails(getDoc(doc(fs('kid'), path('note'))));
    await assertFails(getDocs(collection(fs('kid'), `groups/${G}/documents`)));
    await assertFails(getDoc(doc(fs('buur'), path('note'))));
    await assertFails(getDoc(doc(env.authenticatedContext('papa', { email: 'papa@example.com', email_verified: false }).firestore() as unknown as Firestore, path('note'))));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore() as unknown as Firestore, path('note'))));
  });

  it('adults create a valid document as themselves; kids and outsiders cannot', async () => {
    await assertSucceeds(setDoc(doc(fs('papa'), path('n1')), meta('papa', { note: 'Polisnummer staat op de kaart', expires: '2027-03-31', vehicleId: 'v1', tripId: 't1', url: 'https://example.com/form' })));
    await assertSucceeds(setDoc(doc(fs('papa'), path('n2')), withFile('papa', 10 * MB, 'image/jpeg', 'document.jpg')));
    await assertFails(setDoc(doc(fs('kid'), path('n3')), meta('kid')));
    await assertFails(setDoc(doc(fs('buur'), path('n4')), meta('buur')));
    // Another group's path, even as an adult of this one.
    await assertFails(setDoc(doc(fs('mama'), path('n5', OTHER)), meta('mama')));
  });

  it('shape: hasOnly, sizes, by/at, types, url and file limits', async () => {
    const papa = fs('papa');
    const bad: Record<string, unknown>[] = [
      meta('papa', { extra: 1 }),
      meta('papa', { title: '' }),
      meta('papa', { title: 'x'.repeat(81) }),
      meta('papa', { note: 'x'.repeat(1001) }),
      meta('papa', { type: 'paspoort' }),
      meta('papa', { by: 'mama' }),
      meta('papa', { createdBy: 'mama' }),
      meta('papa', { at: 'nu' }),
      meta('papa', { expires: '31-03-2027' }),
      meta('papa', { type: 'vignet', country: 'at' }),
      meta('papa', { type: 'vignet', country: 'AUT' }),
      meta('papa', { url: 'http://example.com' }),
      meta('papa', { url: 'javascript:alert(1)' }),
      withFile('papa', 10 * MB + 1),
      withFile('papa', 0),
      withFile('papa', 64, 'text/html', 'document.pdf'),
      withFile('papa', 64, 'image/png', 'document.pdf'),
      withFile('papa', 64, 'application/pdf', '../x.pdf'),
      meta('papa', { file: { name: 'document.pdf', type: 'application/pdf', size: 64, url: 'x' } }),
    ];
    for (const [i, d] of bad.entries()) await assertFails(setDoc(doc(papa, path(`bad${i}`)), d));
    const { title: _t, ...noTitle } = meta('papa');
    await assertFails(setDoc(doc(papa, path('bad-missing')), noTitle));
    await assertFails(setDoc(doc(papa, path('with space')), meta('papa')));
    // Travel insurance type and a country for vignettes.
    await assertSucceeds(setDoc(doc(papa, path('reis')), meta('papa', { type: 'reisverzekering', expires: '2027-12-31' })));
    await assertSucceeds(setDoc(doc(papa, path('vignet-at')), meta('papa', { type: 'vignet', country: 'AT' })));
  });

  it('update: adults edit, file/createdBy/created stay; kids cannot', async () => {
    await assertSucceeds(updateDoc(doc(fs('papa'), path('pdf')), { title: 'Nieuwe titel', by: 'papa', at: 2 }));
    await assertFails(updateDoc(doc(fs('papa'), path('pdf')), { title: 'x', by: 'mama', at: 2 }));
    await assertFails(updateDoc(doc(fs('papa'), path('pdf')), { 'file.size': 65, by: 'papa', at: 2 }));
    await assertFails(updateDoc(doc(fs('papa'), path('note')), { file: { name: 'document.pdf', type: 'application/pdf', size: 64 }, by: 'papa', at: 2 }));
    await assertFails(updateDoc(doc(fs('papa'), path('note')), { createdBy: 'papa', by: 'papa', at: 2 }));
    await assertFails(updateDoc(doc(fs('kid'), path('note')), { title: 'x', by: 'kid', at: 2 }));
  });

  it('delete: adults only', async () => {
    await assertFails(deleteDoc(doc(fs('kid'), path('note'))));
    await assertFails(deleteDoc(doc(fs('buur'), path('note'))));
    await assertSucceeds(deleteDoc(doc(fs('papa'), path('note'))));
  });
});

describe('Storage: document files', () => {
  beforeEach(seedDocs);

  it('adult members read the file; kids, outsiders, unverified and anonymous users do not', async () => {
    const bytes = await assertSucceeds(getBytes(ref(st('papa'), filePath(G, 'pdf'))));
    expect(new Uint8Array(bytes).slice(0, 4)).toEqual(new Uint8Array([0x25, 0x50, 0x44, 0x46]));
    await assertFails(getBytes(ref(st('kid'), filePath(G, 'pdf'))));
    await assertFails(getBytes(ref(st('buur'), filePath(G, 'pdf'))));
    await assertFails(getBytes(ref(st('papa', false), filePath(G, 'pdf'))));
    await assertFails(getBytes(ref(anonSt(), filePath(G, 'pdf'))));
    // Own group of the outsider: fine for them, not for us.
    await assertSucceeds(getBytes(ref(st('buur'), filePath(OTHER, 'theirs'))));
    await assertFails(getBytes(ref(st('mama'), filePath(OTHER, 'theirs'))));
  });

  it('no listing', async () => {
    await assertFails(listAll(ref(st('mama'), `groups/${G}/documents/pdf`)));
  });

  it('upload only after matching metadata by the same user (name, type, size)', async () => {
    const mama = fs('mama');
    await setDoc(doc(mama, `groups/${G}/documents/up`), withFile('mama', 64));
    await assertFails(uploadBytes(ref(st('mama'), filePath(G, 'nometa')), pdf(), { contentType: 'application/pdf' }));
    await assertFails(uploadBytes(ref(st('mama'), filePath(G, 'up')), pdf(65), { contentType: 'application/pdf' }));
    await assertFails(uploadBytes(ref(st('mama'), filePath(G, 'up')), pdf(), { contentType: 'image/png' }));
    await assertFails(uploadBytes(ref(st('mama'), filePath(G, 'up', 'other.pdf')), pdf(), { contentType: 'application/pdf' }));
    // Another adult cannot put a file under mama's document; kids and outsiders not at all.
    await assertFails(uploadBytes(ref(st('papa'), filePath(G, 'up')), pdf(), { contentType: 'application/pdf' }));
    await assertFails(uploadBytes(ref(st('kid'), filePath(G, 'up')), pdf(), { contentType: 'application/pdf' }));
    await assertFails(uploadBytes(ref(st('buur'), filePath(G, 'up')), pdf(), { contentType: 'application/pdf' }));
    await assertSucceeds(uploadBytes(ref(st('mama'), filePath(G, 'up')), pdf(), { contentType: 'application/pdf' }));
  });

  it('size and type limits hold even when the metadata claims otherwise', async () => {
    await env.withSecurityRulesDisabled(async c => {
      const f = c.firestore() as unknown as Firestore;
      await setDoc(doc(f, `groups/${G}/documents/big`), withFile('mama', 10 * MB + 1));
      await setDoc(doc(f, `groups/${G}/documents/html`), withFile('mama', 64, 'text/html'));
    });
    await assertFails(uploadBytes(ref(st('mama'), filePath(G, 'big')), pdf(10 * MB + 1), { contentType: 'application/pdf' }));
    await assertFails(uploadBytes(ref(st('mama'), filePath(G, 'html')), pdf(), { contentType: 'text/html' }));
  });

  it("can't write another group's path or outside documents", async () => {
    await env.withSecurityRulesDisabled(async c => {
      await setDoc(doc(c.firestore() as unknown as Firestore, `groups/${OTHER}/documents/mine`), withFile('mama'));
    });
    await assertFails(uploadBytes(ref(st('mama'), filePath(OTHER, 'mine')), pdf(), { contentType: 'application/pdf' }));
    await assertFails(uploadBytes(ref(st('mama'), `groups/${G}/elders.pdf`), pdf(), { contentType: 'application/pdf' }));
    await assertFails(uploadBytes(ref(st('mama'), `publiek/document.pdf`), pdf(), { contentType: 'application/pdf' }));
    await assertFails(getBytes(ref(st('mama'), `publiek/document.pdf`)));
  });

  it('delete: adult members only', async () => {
    await assertFails(deleteObject(ref(st('kid'), filePath(G, 'pdf'))));
    await assertFails(deleteObject(ref(st('buur'), filePath(G, 'pdf'))));
    await assertSucceeds(deleteObject(ref(st('papa'), filePath(G, 'pdf'))));
  });
});

describe('client writes: real document helpers pass the rules', () => {
  beforeAll(seedDocs);
  const as = (uid: string) => { cur.db = fs(uid); cur.storage = st(uid); };
  let noteId = '';
  let fileId = '';

  it('note-only document (createNoteDocument), edit and clear fields (updateDocument)', async () => {
    as('papa');
    noteId = newDocId(G);
    await createNoteDocument(G, noteId, { title: ' ACSI-kaart ', type: 'acsi', note: 'Ligt in het dashboardkastje', expires: '2027-12-31', vehicleId: '', tripId: '', url: '' }, 'papa');
    const d = (await getDoc(doc(cur.db as Firestore, `groups/${G}/documents/${noteId}`))).data();
    expect(d).toMatchObject({ title: 'ACSI-kaart', type: 'acsi', note: 'Ligt in het dashboardkastje', expires: '2027-12-31', createdBy: 'papa', by: 'papa' });
    expect(d).not.toHaveProperty('vehicleId');
    as('mama');
    await updateDocument(G, noteId, { title: 'ACSI CampingCard', type: 'acsi', note: '', expires: '', url: 'https://example.com/acsi' }, 'mama');
    const e = (await getDoc(doc(cur.db as Firestore, `groups/${G}/documents/${noteId}`))).data();
    expect(e).toMatchObject({ title: 'ACSI CampingCard', url: 'https://example.com/acsi', by: 'mama', createdBy: 'papa' });
    expect(e).not.toHaveProperty('note');
    expect(e).not.toHaveProperty('expires');
  });

  it('document with a file (createFileDocument): metadata, then upload; read back (fetchDocumentBytes)', async () => {
    as('mama');
    fileId = newDocId(G);
    const blob = new Blob([pdf(128)], { type: 'application/pdf' });
    await createFileDocument(G, fileId, { title: 'Kentekenbewijs', type: 'kenteken', vehicleId: 'v1' }, 'mama', blob);
    const d = (await getDoc(doc(cur.db as Firestore, `groups/${G}/documents/${fileId}`))).data();
    expect(d?.file).toEqual({ name: 'document.pdf', type: 'application/pdf', size: 128 });
    as('papa');
    const back = await fetchDocumentBytes(G, { id: fileId, file: d!.file });
    expect(back.size).toBe(128);
    expect(back.type).toBe('application/pdf');
  });

  it('a rejected upload removes the metadata again', async () => {
    // An empty or wrong file is refused before anything is written.
    as('mama');
    await expect(createFileDocument(G, newDocId(G), { title: 'Leeg', type: 'overig' }, 'mama', new Blob([], { type: 'image/jpeg' }))).rejects.toThrow();
    await expect(createFileDocument(G, newDocId(G), { title: 'Html', type: 'overig' }, 'mama', new Blob(['<p>'], { type: 'text/html' }))).rejects.toThrow();
    // Metadata written as mama, but the upload goes out as the kid (denied by storage.rules): rolled back.
    const id = newDocId(G);
    cur.storage = st('kid');
    await expect(createFileDocument(G, id, { title: 'Foto', type: 'overig' }, 'mama', new Blob([pdf(32)], { type: 'image/png' }))).rejects.toThrow();
    expect((await getDoc(doc(cur.db as Firestore, `groups/${G}/documents/${id}`))).exists()).toBe(false);
  });

  it('kids cannot add, read or delete documents', async () => {
    as('kid');
    await expect(createNoteDocument(G, newDocId(G), { title: 'Mijn kaart', type: 'overig' }, 'kid')).rejects.toThrow();
    await expect(fetchDocumentBytes(G, { id: fileId, file: { name: 'document.pdf', type: 'application/pdf', size: 128 } })).rejects.toThrow();
    await expect(deleteDocument(G, { id: noteId })).rejects.toThrow();
  });

  it('deleteDocument removes the file and the metadata', async () => {
    as('papa');
    await deleteDocument(G, { id: fileId, file: { name: 'document.pdf', type: 'application/pdf', size: 128 } });
    await deleteDocument(G, { id: noteId });
    expect((await getDocs(collection(cur.db as Firestore, `groups/${G}/documents`))).docs.map(x => x.id)).not.toContain(fileId);
    await expect(fetchDocumentBytes(G, { id: fileId, file: { name: 'document.pdf', type: 'application/pdf', size: 128 } })).rejects.toThrow();
  });

  it('cleanDraft drops empty optional fields', () => {
    expect(cleanDraft({ title: ' x ', type: 'overig', note: '  ', url: '' })).toEqual({ title: 'x', type: 'overig' });
  });
});
