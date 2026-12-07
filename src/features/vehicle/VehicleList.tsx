import { AppBar, Empty, Icon, Note, Page, haptic } from '../../ui';
import { useNavigate } from 'react-router-dom';
import { useIsAdmin, useVehicles } from '../../lib/groupOps';
import { List, Row } from '../group/kit';
import { isoDate, worstDue } from './helpers';
import { DueBadge } from './DueBadge';
import { useI18n } from '../../i18n';

export function VehicleList() {
  const vehicles = useVehicles();
  const { t, locale } = useI18n();
  const admin = useIsAdmin();
  const nav = useNavigate();
  const today = isoDate(new Date());
  const list = [...vehicles.data].sort((a, b) => (a.name || '').localeCompare(b.name || '', locale));

  return (<>
    <AppBar title={t('ve.camper')} back="/meer" />
    <Page>
      {vehicles.error && <Note kind="bad">{t('ve.loadFailed')}</Note>}
      {vehicles.loading ? <Empty>{t('common.loading')}</Empty> : list.length === 0 ? (
        <Empty>
          {t('ve.none')}
        </Empty>
      ) : (
        <List>
          {list.map(v => {
            const w = worstDue(v.maintenance ?? [], today);
            return (
              <Row key={v.id} icon="van" to={`/camper/${v.id}`}
                title={v.name || `${v.make} ${v.model}`.trim() || t('ve.unnamed')}
                sub={[v.year, v.gearbox === 'automaat' ? t('ve.automaticLower') : v.gearbox ? t('ve.manualLower') : '', v.massKg ? `${v.massKg} kg` : ''].filter(Boolean).join(' · ')}
                trail={w ? <DueBadge info={w} /> : '›'} />
            );
          })}
        </List>
      )}
    </Page>
    {admin && (
      <button className="fab" onClick={() => { haptic(); nav('/camper/nieuw'); }}><Icon name="plus" />{t('ve.fab')}</button>
    )}
  </>);
}
