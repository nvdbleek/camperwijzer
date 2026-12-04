import type { RouteObject } from 'react-router-dom';
import { AppBar, Page, Empty } from '../../ui';

/** Shown when the signed-in user is not in a group yet: create one or accept an invite. */
export function Onboarding() { return <Page><Empty>Nog geen gezin. (Aanmaken of uitnodiging accepteren volgt.)</Empty></Page>; }

/** Routes owned by the group feature. Paths are relative to "/". */
export const groupRoutes: RouteObject[] = [
  { path: 'gezin', element: <><AppBar title="Gezin" /><Page><Empty>Nog in aanbouw.</Empty></Page></> },
];
