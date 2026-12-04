import { AppBar, Empty, Icon, Note, Page, haptic } from '../../ui';
import { useNavigate } from 'react-router-dom';
import { useIsAdmin, useVehicles } from '../../lib/groupOps';
import { List, Row } from '../group/kit';
import { isoDate, worstDue } from './helpers';
import { DueBadge } from './DueBadge';

export function VehicleList() {
  const vehicles = useVehicles();
  const admin = useIsAdmin();
  const nav = useNavigate();
  const today = isoDate(new Date());
  const list = [...vehicles.data].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nl'));

  return (<>
    <AppBar title="Camper" back="/meer" />
    <Page>
      {vehicles.error && <Note kind="bad">Voertuigen konden niet geladen worden.</Note>}
      {vehicles.loading ? <Empty>Laden…</Empty> : list.length === 0 ? (
        <Empty>
          Nog geen voertuig. Voeg jullie camper toe: de checklists passen zich dan aan de uitrusting aan.
        </Empty>
      ) : (
        <List>
          {list.map(v => {
            const w = worstDue(v.maintenance ?? [], today);
            return (
              <Row key={v.id} icon="van" to={`/camper/${v.id}`}
                title={v.name || `${v.make} ${v.model}`.trim() || 'Naamloos voertuig'}
                sub={[v.year, v.gearbox === 'automaat' ? 'automaat' : v.gearbox ? 'handgeschakeld' : '', v.massKg ? `${v.massKg} kg` : ''].filter(Boolean).join(' · ')}
                trail={w ? <DueBadge info={w} /> : '›'} />
            );
          })}
        </List>
      )}
    </Page>
    {admin && (
      <button className="fab" onClick={() => { haptic(); nav('/camper/nieuw'); }}><Icon name="plus" />Voertuig</button>
    )}
  </>);
}
