import type { Restriction } from '../engine/restrictions';
import restrictions from './restrictions.json';

/** Route restrictions: tunnels, passes and low-emission zones (Dutch source; overlays in i18n/<lang>/restrictions.json). */
export const RESTRICTIONS = restrictions as Restriction[];
