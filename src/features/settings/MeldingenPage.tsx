import { useEffect, useMemo, useState } from 'react';
import { AppBar, Empty, Page, SectionHeader } from '../../ui';
import { useSession } from '../../app/session';
import { saveMyNotifications } from '../../lib/groupOps';
import type { NotificationPrefs } from '../../model/types';
import { List, SaveBar, SwitchRow, errText, useSnack } from '../group/kit';
import { MOMENT_LABELS, isClock, normalizePrefs, quietSummary } from './helpers';
import { PushSettingsSlot } from './PushSettingsSlot';

/** My notification preferences, stored in my Member doc (DESIGN §7.2). */
export function MeldingenPage() {
  const s = useSession();
  const [snack, show] = useSnack();
  const stored = useMemo(() => normalizePrefs(s.me?.notifications), [s.me?.notifications]);
  const [draft, setDraft] = useState<NotificationPrefs>(stored);
  const [busy, setBusy] = useState(false);
  const storedKey = JSON.stringify(stored);
  useEffect(() => { setDraft(JSON.parse(storedKey) as NotificationPrefs); }, [storedKey]);

  if (!s.me) return (<><AppBar title="Meldingen" back="/meer" /><Page><Empty>Laden…</Empty></Page></>);

  const dirty = JSON.stringify(draft) !== storedKey;
  const q = draft.quietHours;
  const valid = !q || (isClock(q.start) && isClock(q.end) && q.start !== q.end);

  async function save() {
    if (!valid) { show('Kies een begin- en eindtijd voor de stille uren.'); return; }
    setBusy(true);
    try { await saveMyNotifications(s.groupId!, s.user!.uid, draft); show('Opgeslagen'); } catch (e) { show(errText(e)); }
    setBusy(false);
  }

  return (<>
    <AppBar title="Meldingen" back="/meer" />
    <Page>
      <PushSettingsSlot />
      <List>
        <SwitchRow icon="bell" title="Meldingen" sub="Taken op het juiste moment, alleen als er voor jou iets openstaat"
          checked={draft.enabled} onChange={enabled => setDraft({ ...draft, enabled })} />
      </List>

      <SectionHeader>Stille uren</SectionHeader>
      <List>
        <SwitchRow title="Stille uren" sub={q ? quietSummary(q) + ' · dringende vertrekmeldingen komen wel door' : 'Uit'} disabled={!draft.enabled}
          checked={!!q} onChange={on => setDraft({ ...draft, quietHours: on ? { start: '22:00', end: '07:00' } : null })} />
        {q && (
          <div className="k-row k-static">
            <span className="k-main k-t">Van</span>
            <input type="time" aria-label="Stille uren vanaf" value={q.start} disabled={!draft.enabled} onChange={e => setDraft({ ...draft, quietHours: { ...q, start: e.target.value } })} />
            <span className="k-t">tot</span>
            <input type="time" aria-label="Stille uren tot" value={q.end} disabled={!draft.enabled} onChange={e => setDraft({ ...draft, quietHours: { ...q, end: e.target.value } })} />
          </div>
        )}
      </List>

      <SectionHeader>Welke momenten</SectionHeader>
      <List>
        {MOMENT_LABELS.map(m => (
          <SwitchRow key={m.kind} title={m.label} sub={m.hint} disabled={!draft.enabled}
            checked={!draft.mutedMoments.includes(m.kind)}
            onChange={on => setDraft({ ...draft, mutedMoments: on ? draft.mutedMoments.filter(k => k !== m.kind) : [...draft.mutedMoments, m.kind] })} />
        ))}
      </List>
      <p className="muted" style={{ fontSize: 13, margin: '0 4px' }}>Je krijgt alleen meldingen over taken in jouw profielen of op jouw naam.</p>
    </Page>
    <SaveBar dirty={dirty} busy={busy} onSave={save} onReset={() => setDraft(stored)} />
    {snack}
  </>);
}
