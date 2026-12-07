import { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useSession } from '../../app/session';
import { AppBar, Empty, Icon, Page, SectionHeader, Sheet, haptic } from '../../ui';
import {
  fmtQty, groupOpen, parseQuickAdd, SHOP_CATEGORIES, SHOP_CATEGORY_MAX, SHOP_QTY_MAX, SHOP_TEXT_MAX,
  type ShoppingItem,
} from '../../model/shopping';
import type { Stop } from '../../model/types';
import { useTrip } from './data';
import { addShopping, clearShopping, deleteShopping, editShopping, setShoppingClaim, setShoppingDone, useShopping } from './shoppingData';
import { Field } from './components';
import { t as tr, useT } from '../../i18n';
import { shopCategoryLabel as categoryLabel } from '../../i18n/domain';
import { background } from '../../lib/sync';

const fail = (e: Error) => alert(tr('common.saveFailed', { msg: e.message }));

/** Shared shopping list of a trip: quick add, grouped per category, tick, "Ik koop het". */
export function ShoppingScreen() {
  const { id } = useParams();
  const { groupId: g, user, me } = useSession();
  const t = useT();
  const trip = useTrip(g, id);
  const live = useShopping(g, id);
  const [category, setCategory] = useState<string>('boodschappen');
  const [text, setText] = useState('');
  const [menu, setMenu] = useState<ShoppingItem | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  if (!g || !id) return null;
  const back = `/trips/${id}`;
  if (live.loading && !live.data.length) return <><AppBar title={t('shop.title')} back={back} /><Page><Empty>{t('common.loading')}</Empty></Page></>;

  const uid = user?.uid ?? '';
  const who = { uid, name: me?.name || user?.displayName || t('common.someone') };
  const adult = me?.role !== 'kind';
  const canEdit = (i: ShoppingItem) => adult || i.createdBy === uid;
  const stops = trip.data?.stops ?? [];
  const open = live.data.filter(i => !i.done);
  const done = live.data.filter(i => i.done).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));

  const add = () => {
    const p = parseQuickAdd(text);
    if (!p.text) return;
    haptic();
    background(addShopping(g, id, { ...p, category }, who).written, fail);
    setText('');
    input.current?.focus();
  };
  const tick = (i: ShoppingItem) => {
    haptic(i.done ? 8 : 15);
    background(setShoppingDone(g, id, i.id, !i.done, who), fail);
  };
  const claim = (i: ShoppingItem, on: boolean) => {
    haptic();
    background(setShoppingClaim(g, id, i.id, on ? who : null), fail);
  };

  const row = (i: ShoppingItem) => {
    const mine = i.claimedBy === uid;
    const stop = i.stopId ? stops.find(s => s.id === i.stopId) : undefined;
    return (
      <div role="listitem" key={i.id} className={`item ${i.done ? 'done' : ''}`}
        onContextMenu={canEdit(i) ? e => { e.preventDefault(); setMenu(i); } : undefined}>
        <button className="tick" role="checkbox" aria-checked={i.done} aria-label={i.text} onClick={() => tick(i)}>
          <span className="box">{i.done && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>}</span>
        </button>
        <div className="main">
          <div className="txt" onClick={() => tick(i)}>{i.qty && <b className="qty">{fmtQty(i.qty)} </b>}{i.text}</div>
          {i.done && i.byName && <div className="byline">{t('shop.boughtBy', { name: i.byName })}</div>}
          {(!i.done || stop) && (
            <div className="meta">
              {stop && <span className="badge"><Icon name="pin" size={14} />{stop.name}</span>}
              {!i.done && (i.claimedBy && !mine
                ? <span className="byline"><Icon name="hand" size={14} /> {t('shop.someoneBuys', { name: i.claimedName ?? t('common.someone') })}</span>
                : <button className={`s-chip ${mine ? 'on' : ''}`} onClick={() => claim(i, !mine)}>
                    <Icon name="hand" size={16} />{mine ? t('shop.youBuy') : t('shop.iBuy')}
                  </button>)}
            </div>
          )}
        </div>
        {canEdit(i) && <button className="icon-btn" aria-label={t('shop.options', { text: i.text })} onClick={() => setMenu(i)}><Icon name="more" /></button>}
      </div>
    );
  };

  return (
    <>
      <AppBar title={t('shop.title')} back={back} />
      <Page>
        <form className="shop-add" onSubmit={e => { e.preventDefault(); add(); }}>
          <input ref={input} value={text} onChange={e => setText(e.target.value)} maxLength={SHOP_TEXT_MAX + SHOP_QTY_MAX}
            aria-label={t('shop.addAria')} placeholder={t('shop.addPh')} enterKeyHint="done" autoComplete="off" />
          <button type="submit" className="btn filled" aria-label={t('common.add')} disabled={!text.trim()}><Icon name="plus" /></button>
        </form>
        <div className="chips filter-chips" role="group" aria-label={t('shop.catAria')}>
          {SHOP_CATEGORIES.map(c => <button key={c.id} type="button" className="chip" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{categoryLabel(c.id)}</button>)}
        </div>

        {live.data.length === 0 && <Empty>{t('shop.empty')}</Empty>}
        {live.data.length > 0 && open.length === 0 && <Empty>{t('shop.allDone')}</Empty>}

        {groupOpen(open).map(grp => (
          <section key={grp.category}>
            <SectionHeader aside={`${grp.items.length}`}>{categoryLabel(grp.category)}</SectionHeader>
            <div role="list" aria-label={categoryLabel(grp.category)}>{grp.items.map(row)}</div>
          </section>
        ))}

        {done.length > 0 && (
          <details className="sub">
            <summary>{t('shop.ticked', { n: done.length })}</summary>
            <div role="list" aria-label={t('shop.tickedAria')}>{done.map(row)}</div>
            {adult && <button type="button" className="btn" style={{ marginTop: 12 }} onClick={() => setConfirmClear(true)}><Icon name="close" />{t('shop.clear')}</button>}
          </details>
        )}
      </Page>

      <Sheet open={!!menu} onClose={() => setMenu(null)}>
        {menu && <EditSheet item={menu} stops={stops} onCancel={() => setMenu(null)}
          onSave={v => { setMenu(null); background(editShopping(g, id, menu.id, v), fail); }}
          onDelete={() => { haptic(); setMenu(null); background(deleteShopping(g, id, menu.id), fail); }} />}
      </Sheet>

      <Sheet open={confirmClear} onClose={() => setConfirmClear(false)}>
        <h3>{t('shop.clearQ')}</h3>
        <p className="muted">{t('shop.clearText', { count: done.length })}</p>
        <div className="sheet-actions">
          <button className="btn" onClick={() => setConfirmClear(false)}>{t('common.cancel')}</button>
          <button className="btn filled" style={{ background: 'var(--c-bad)' }} onClick={() => {
            setConfirmClear(false);
            background(clearShopping(g, id, done.map(i => i.id)), fail);
          }}>{t('shop.clearBtn')}</button>
        </div>
      </Sheet>
    </>
  );
}

function EditSheet({ item, stops, onSave, onDelete, onCancel }: {
  item: ShoppingItem; stops: Stop[]; onCancel(): void; onDelete(): void;
  onSave(v: { text: string; qty?: string; category?: string; stopId?: string }): void;
}) {
  const t = useT();
  const [text, setText] = useState(item.text);
  const [qty, setQty] = useState(item.qty ?? '');
  const [category, setCategory] = useState(item.category ?? '');
  const [stopId, setStopId] = useState(item.stopId ?? '');
  const ok = !!text.trim();
  return (
    <form onSubmit={e => {
      e.preventDefault();
      if (ok) onSave({ text: text.trim(), qty: qty.trim() || undefined, category: category.trim().toLowerCase() || undefined, stopId: stopId || undefined });
    }}>
      <h3>{t('shop.editTitle')}</h3>
      <Field label={t('shop.what')}><input value={text} onChange={e => setText(e.target.value)} maxLength={SHOP_TEXT_MAX} /></Field>
      <Field label={t('shop.qty')}><input value={qty} onChange={e => setQty(e.target.value)} maxLength={SHOP_QTY_MAX} placeholder={t('shop.qtyPh')} /></Field>
      <Field label={t('shop.category')}>
        <input value={category} onChange={e => setCategory(e.target.value)} maxLength={SHOP_CATEGORY_MAX} list="shop-categories" placeholder={categoryLabel('overig')} />
        <datalist id="shop-categories">{SHOP_CATEGORIES.map(c => <option key={c.id} value={c.id}>{categoryLabel(c.id)}</option>)}</datalist>
      </Field>
      {stops.length > 0 && (
        <Field label={t('shop.stop')}>
          <select value={stopId} onChange={e => setStopId(e.target.value)}>
            <option value="">{t('shop.noStop')}</option>
            {stops.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
      )}
      <div className="sheet-actions">
        <button type="button" className="btn" style={{ color: 'var(--c-bad)', marginRight: 'auto' }} onClick={onDelete}>{t('common.delete')}</button>
        <button type="button" className="btn" onClick={onCancel}>{t('common.cancel')}</button>
        <button type="submit" className="btn filled" disabled={!ok}>{t('common.save')}</button>
      </div>
    </form>
  );
}
