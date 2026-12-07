/**
 * Keeps members/{uid}.lang in step with the app language, so the Cloud Functions send pushes in it.
 * - This device has an explicit choice (Meer → Taal) → write it to the member doc when it differs.
 * - No choice on this device yet, but the member doc has one (chosen on another device) → use that here.
 * - Neither → write the detected language once.
 */
import { useEffect } from 'react';
// Same write as groupOps.saveMyLang; imported directly so groupOps stays out of the start bundle.
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { P } from '../model/paths';
import { isLang, savedLang, setLang, useLang } from '../i18n';
import { useSession } from './session';
import { background } from '../lib/sync';

export function LangSync() {
  const { user, groupId, me } = useSession();
  const lang = useLang();
  const stored = me?.lang;
  const hasMe = !!me;
  useEffect(() => {
    if (!user || !groupId || !hasMe || stored === lang) return;
    if (!savedLang() && isLang(stored)) { void setLang(stored, { save: false }); return; }
    // Not awaited (offline it is queued); a failure only means the pushes stay in the old language.
    background(updateDoc(doc(db, P.member(groupId, user.uid)), { lang }), () => undefined);
  }, [user, groupId, hasMe, stored, lang]);
  return null;
}
